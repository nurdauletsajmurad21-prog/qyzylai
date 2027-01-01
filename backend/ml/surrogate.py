"""QYZYL AI Surrogate-Assisted Optimization ML Module.

Trains and caches a multi-output scikit-learn HistGradientBoostingRegressor
surrogate model on stratified Mars habitat simulations labeled by the exact
QYZYL physics engine (`evaluate_base_physics`).

Targets predicted simultaneously:
  0. survivalScore        (0..100 %)
  1. netKW                (power surplus/deficit, kW)
  2. radiationDoseMilliSv (cumulative radiation dose, mSv)
"""
from __future__ import annotations

import math
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import KFold, cross_val_score, train_test_split
from sklearn.multioutput import MultiOutputRegressor

MODEL_SCHEMA_VERSION = "2.0.0"
MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "qyzyl_surrogate.joblib"
MODEL_NAME = "HistGradientBoostingRegressor (Multi-Output Surrogate)"

SCENARIO_IDS = ("dust", "radiation", "temperature", "power", "equipment")
MODULE_KEYS = (
    "living",
    "solar_field",
    "kilopower",
    "battery",
    "shelter",
    "sanitation",
    "greenhouse",
    "workshop",
    "drill",
)
TARGET_NAMES = ("survivalScore", "netKW", "radiationDoseMilliSv")

FEATURE_NAMES = [
    "crew",
    "living",
    "solar_field",
    "kilopower",
    "battery",
    "shelter",
    "sanitation",
    "greenhouse",
    "workshop",
    "drill",
    "k_dust",
    "k_radiation",
    "k_temperature",
    "k_power",
    "k_equipment",
    "duration_h",
    "site_elevation_m",
    "site_rad_msv_day",
]

SITE_CATALOG: dict[str, dict[str, Any]] = {
    "jezero": {"name": "Jezero Crater", "elevation_m": -2600.0, "radiation_msv_day": 0.62},
    "olympus": {"name": "Olympus Mons", "elevation_m": 21290.0, "radiation_msv_day": 0.85},
    "valles": {"name": "Valles Marineris", "elevation_m": -9000.0, "radiation_msv_day": 0.54},
    "gale": {"name": "Gale Crater", "elevation_m": -4500.0, "radiation_msv_day": 0.64},
}

MODULE_MASS_T = {
    "living": 14.0,
    "solar_field": 2.5,
    "kilopower": 4.8,
    "battery": 3.2,
    "shelter": 9.0,
    "sanitation": 4.5,
    "greenhouse": 7.5,
    "workshop": 5.0,
    "drill": 5.5,
}

_MODEL_LOCK = threading.Lock()
_CACHED_BUNDLE: Optional[dict[str, Any]] = None


def calc_mass_tonnes(modules: dict[str, int]) -> float:
    return round(
        sum(float(modules.get(k, 0)) * w for k, w in MODULE_MASS_T.items()),
        1,
    )


def scenario_intensities(
    scenario: str,
    intensity: float,
    second_scenario: str = "",
    second_intensity: Optional[float] = None,
) -> tuple[float, float, float, float, float]:
    sc2 = second_scenario if (second_scenario and second_scenario != scenario) else ""
    k1 = max(0.0, min(1.0, float(intensity)))
    k2 = max(0.0, min(1.0, float(second_intensity if second_intensity is not None else k1)))

    def k_for(name: str) -> float:
        if scenario == name:
            return k1
        if sc2 == name:
            return k2
        return 0.0

    return (
        k_for("dust"),
        k_for("radiation"),
        k_for("temperature"),
        k_for("power"),
        k_for("equipment"),
    )


def evaluate_base_physics(
    crew: int,
    modules: dict[str, int],
    scenario: str = "dust",
    second_scenario: str = "",
    intensity: float = 0.65,
    second_intensity: Optional[float] = None,
    duration_h: int = 24,
    power_save: bool = False,
    site_id: str = "jezero",
    site_rad_msv_day: Optional[float] = None,
) -> dict[str, Any]:
    """Exact QYZYL habitat physics model shared by FastAPI and ML dataset labeling."""
    site = SITE_CATALOG.get(site_id or "jezero", SITE_CATALOG["jezero"])
    base_rad_day = (
        float(site_rad_msv_day)
        if site_rad_msv_day is not None
        else float(site["radiation_msv_day"])
    )

    k_dust, k_rad, k_temp, k_power, k_equip = scenario_intensities(
        scenario, intensity, second_scenario, second_intensity
    )

    living = int(modules.get("living", 0))
    solar_field = int(modules.get("solar_field", 0))
    kilopower = int(modules.get("kilopower", 0))
    battery = int(modules.get("battery", 0))
    shelter = int(modules.get("shelter", 0))
    sanitation = int(modules.get("sanitation", 0))
    greenhouse = int(modules.get("greenhouse", 0))
    workshop = int(modules.get("workshop", 0))
    drill = int(modules.get("drill", 0))

    solar_factor = max(0.15, 1.0 - 0.8 * k_dust) if k_dust > 0 else 1.0
    power_factor = max(0.2, 1.0 - 0.65 * k_power) if k_power > 0 else 1.0
    equip_factor = max(0.45, 1.0 - 0.45 * k_equip) if k_equip > 0 else 1.0

    gen_kw = round(
        solar_field * 12.0 * solar_factor * power_factor + kilopower * 10.0 * equip_factor,
        1,
    )
    base_load = crew * 0.95 + living * 2.2
    crit_load = (
        greenhouse * 1.8
        + sanitation * 1.2
        + drill * 3.5
        + (4.5 * k_temp if k_temp > 0 else 0.0)
    )
    non_crit = workshop * 1.5
    load_kw = round(base_load + crit_load + (0.0 if power_save else non_crit), 1)
    net_kw = round(gen_kw - load_kw, 1)

    total_batt = 120 + battery * 100
    hours_to_loss = round(total_batt / abs(net_kw), 1) if net_kw < 0 else None

    rad_mult = round(1.0 + (2.5 / 0.7) * k_rad, 2) if k_rad > 0 else 1.0
    rad_msv = base_rad_day * (duration_h / 24.0) * rad_mult
    if shelter > 0:
        rad_msv *= math.pow(0.4, shelter)
    rad_msv = round(rad_msv, 3)

    living_cap = living * 6
    san_cap = sanitation * 10
    shelter_cap = shelter * 6

    score = 100
    issues: list[str] = []
    if crew > living_cap:
        need = math.ceil((crew - living_cap) / 6)
        issues.append(
            f"Нехватка жилых мест: {living_cap}/{crew} чел. (нужно ещё {need} × Жилой модуль)."
        )
        score -= min(20, need * 10)
    if net_kw < 0:
        issues.append(
            f"Дефицит мощности {abs(net_kw):.1f} кВт; автономность аккумулятора {hours_to_loss:.1f} ч."
        )
        score -= round(min(1.0, abs(net_kw) / max(1.0, load_kw)) * 45)
        if hours_to_loss is not None and hours_to_loss < duration_h:
            score -= 25
    if k_rad > 0 and shelter == 0:
        issues.append("Высокий риск радиации: отсутствует радиационное убежище.")
        score -= round(20 * min(1.0, k_rad / 0.5))
    if k_dust > 0 and kilopower == 0:
        issues.append(
            "Во время пылевой бури нет независимого источника энергии (ядерный реактор)."
        )
        score -= round(15 * min(1.0, k_dust / 0.5))
    if sanitation > 0 and crew > san_cap:
        issues.append(f"Перегрузка санитарного блока: {san_cap}/{crew} чел.")
        score -= 8
    if greenhouse == 0 and sanitation == 0 and drill == 0:
        score -= 10
    if k_rad > 0 and shelter > 0 and crew > shelter_cap:
        issues.append(f"Нехватка мест в радиац. убежище: {shelter_cap}/{crew} чел.")
        score -= round(10 * min(1.0, k_rad / 0.5))

    score = max(0, min(100, int(score)))
    mass_t = calc_mass_tonnes(modules)

    return {
        "generationKW": gen_kw,
        "loadKW": load_kw,
        "netKW": net_kw,
        "totalBattKWh": total_batt,
        "hoursToPowerLoss": hours_to_loss,
        "radiationDoseMilliSv": rad_msv,
        "survivalScore": score,
        "massTonnes": mass_t,
        "issues": issues,
        "site": site["name"],
        "engine": "fastapi-backend",
    }


def build_feature_matrix(
    candidates: list[dict[str, int]],
    crew: int,
    scenario: str,
    second_scenario: str,
    intensity: float,
    second_intensity: Optional[float],
    duration_h: int,
    site_id: str = "jezero",
    site_elevation_m: Optional[float] = None,
    site_rad_msv_day: Optional[float] = None,
) -> np.ndarray:
    """Vectorize candidate habitat configs into an (N, 18) float32 feature matrix."""
    site = SITE_CATALOG.get(site_id or "jezero", SITE_CATALOG["jezero"])
    elev = float(site_elevation_m) if site_elevation_m is not None else float(site["elevation_m"])
    rad_day = (
        float(site_rad_msv_day)
        if site_rad_msv_day is not None
        else float(site["radiation_msv_day"])
    )
    k_dust, k_rad, k_temp, k_power, k_equip = scenario_intensities(
        scenario, intensity, second_scenario, second_intensity
    )

    n = len(candidates)
    X = np.empty((n, len(FEATURE_NAMES)), dtype=np.float32)
    X[:, 0] = float(crew)
    for i, c in enumerate(candidates):
        X[i, 1] = c["living"]
        X[i, 2] = c["solar_field"]
        X[i, 3] = c["kilopower"]
        X[i, 4] = c["battery"]
        X[i, 5] = c["shelter"]
        X[i, 6] = c["sanitation"]
        X[i, 7] = c["greenhouse"]
        X[i, 8] = c["workshop"]
        X[i, 9] = c["drill"]
    X[:, 10] = k_dust
    X[:, 11] = k_rad
    X[:, 12] = k_temp
    X[:, 13] = k_power
    X[:, 14] = k_equip
    X[:, 15] = float(duration_h)
    X[:, 16] = elev
    X[:, 17] = rad_day
    return X


def generate_stratified_dataset(
    samples: int = 8000,
    seed: int = 42,
    evaluator: Optional[Callable[..., dict[str, Any]]] = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Generate a stratified training dataset across crew 2-30, all 9 modules,
    single & dual emergencies, intensities, durations, and MOLA elevations."""
    eval_fn = evaluator or evaluate_base_physics
    rng = np.random.default_rng(seed)

    crew_strata = [(2, 6), (7, 14), (15, 22), (23, 30)]
    durations = np.array([12, 18, 24, 36, 48, 72], dtype=np.int32)
    site_ids = list(SITE_CATALOG.keys())

    X = np.empty((samples, len(FEATURE_NAMES)), dtype=np.float32)
    y = np.empty((samples, len(TARGET_NAMES)), dtype=np.float32)

    for i in range(samples):
        # Stratified across crew size bands & primary scenarios
        lo_c, hi_c = crew_strata[i % len(crew_strata)]
        crew = int(rng.integers(lo_c, hi_c + 1))
        min_living = max(1, math.ceil(crew / 6))
        min_san = max(1, math.ceil(crew / 10))

        sc1 = SCENARIO_IDS[(i // len(crew_strata)) % len(SCENARIO_IDS)]
        use_second = rng.random() < 0.55
        if use_second:
            other = [s for s in SCENARIO_IDS if s != sc1]
            sc2 = other[int(rng.integers(0, len(other)))]
            k2 = round(float(rng.uniform(0.1, 1.0)), 2)
        else:
            sc2 = ""
            k2 = 0.0
        k1 = round(float(rng.uniform(0.1, 1.0)), 2)
        dur = int(durations[int(rng.integers(0, len(durations)))])

        # 80% NASA MOLA reference sites, 20% arbitrary continuous MOLA heights
        if rng.random() < 0.8:
            sid = site_ids[i % len(site_ids)]
            elev = float(SITE_CATALOG[sid]["elevation_m"])
            rad_day = float(SITE_CATALOG[sid]["radiation_msv_day"])
        else:
            sid = "jezero"
            elev = float(rng.uniform(-9000.0, 21290.0))
            rad_day = round(max(0.45, min(1.05, 0.64 + (elev / 1000.0) * 0.012)), 3)

        # 55% near-feasible regime around Pareto frontier, 45% wide exploratory/stressed regime
        if rng.random() < 0.55:
            living = int(rng.integers(min_living, min_living + 3))
            est_load = crew * 0.95 + living * 2.2 + 5.0
            kilo_hi = max(5, math.ceil(est_load / 7.5) + 3)
            solar_hi = max(6, math.ceil(est_load / 5.0) + 4)
            kilopower = int(rng.integers(max(0, math.ceil(est_load / 14.0) - 1), min(16, kilo_hi + 1)))
            solar_field = int(rng.integers(0, min(18, solar_hi + 1)))
            battery = int(rng.integers(0, min(14, max(5, math.ceil(crew / 3) + 3))))
            shelter = int(rng.integers(0, min(10, min_living + 3)))
            sanitation = int(rng.integers(0, min(6, min_san + 2)))
            greenhouse = int(rng.integers(0, min(5, min_san + 2)))
            workshop = int(rng.integers(0, 3))
            drill = int(rng.integers(0, 3))
        else:
            living = int(rng.integers(max(1, min_living - 1), min(10, min_living + 4)))
            solar_field = int(rng.integers(0, min(18, max(8, crew))))
            kilopower = int(rng.integers(0, min(14, max(6, math.ceil(crew / 2) + 2))))
            battery = int(rng.integers(0, min(14, max(6, math.ceil(crew / 2)))))
            shelter = int(rng.integers(0, min(10, min_living + 4)))
            sanitation = int(rng.integers(0, min(6, min_san + 3)))
            greenhouse = int(rng.integers(0, 5))
            workshop = int(rng.integers(0, 3))
            drill = int(rng.integers(0, 3))

        mods = {
            "living": living,
            "solar_field": solar_field,
            "kilopower": kilopower,
            "battery": battery,
            "shelter": shelter,
            "sanitation": sanitation,
            "greenhouse": greenhouse,
            "workshop": workshop,
            "drill": drill,
        }
        sim = eval_fn(
            crew=crew,
            modules=mods,
            scenario=sc1,
            second_scenario=sc2,
            intensity=k1,
            second_intensity=k2 if sc2 else None,
            duration_h=dur,
            power_save=False,
            site_id=sid,
            site_rad_msv_day=rad_day,
        )

        k_dust, k_rad, k_temp, k_power, k_equip = scenario_intensities(
            sc1, k1, sc2, k2 if sc2 else None
        )
        X[i] = (
            float(crew),
            float(living),
            float(solar_field),
            float(kilopower),
            float(battery),
            float(shelter),
            float(sanitation),
            float(greenhouse),
            float(workshop),
            float(drill),
            k_dust,
            k_rad,
            k_temp,
            k_power,
            k_equip,
            float(dur),
            elev,
            rad_day,
        )
        y[i] = (
            float(sim["survivalScore"]),
            float(sim["netKW"]),
            float(sim["radiationDoseMilliSv"]),
        )

    return X, y


def _make_base_estimator() -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        max_iter=360,
        learning_rate=0.065,
        max_leaf_nodes=63,
        min_samples_leaf=6,
        l2_regularization=0.05,
        random_state=42,
    )


def train_surrogate_model(
    samples: int = 8000,
    seed: int = 42,
    evaluator: Optional[Callable[..., dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Generate stratified dataset, train multi-output HGB surrogate, compute
    hold-out 80/20 + 5-fold CV metrics + permutation feature importance, and persist to disk."""
    global _CACHED_BUNDLE
    samples = max(1000, min(30000, int(samples)))
    t0 = time.perf_counter()

    X, y = generate_stratified_dataset(samples=samples, seed=seed, evaluator=evaluator)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=seed
    )

    model = MultiOutputRegressor(_make_base_estimator())
    model.fit(X_train, y_train)
    pred = model.predict(X_test)

    # Hold-out metrics per target + primary survivalScore metrics
    per_target: dict[str, dict[str, float]] = {}
    for idx, name in enumerate(TARGET_NAMES):
        yt = y_test[:, idx]
        yp = pred[:, idx]
        per_target[name] = {
            "r2": round(float(r2_score(yt, yp)), 4),
            "mae": round(float(mean_absolute_error(yt, yp)), 4),
            "rmse": round(float(root_mean_squared_error(yt, yp)), 4),
        }

    # Honest 5-fold cross-validation on training split for primary target (survivalScore)
    cv_est = HistGradientBoostingRegressor(
        max_iter=180,
        learning_rate=0.08,
        max_leaf_nodes=47,
        min_samples_leaf=10,
        l2_regularization=0.1,
        random_state=seed,
    )
    kf = KFold(n_splits=5, shuffle=True, random_state=seed)
    cv_scores = cross_val_score(
        cv_est,
        X_train,
        y_train[:, 0],
        cv=kf,
        scoring="neg_mean_absolute_error",
    )
    cv_mae = round(float(-cv_scores.mean()), 4)
    cv_mae_std = round(float(cv_scores.std()), 4)

    # Permutation importance on hold-out test set for survivalScore (top-6 factors)
    perm = permutation_importance(
        model.estimators_[0],
        X_test,
        y_test[:, 0],
        n_repeats=5,
        random_state=seed,
        scoring="neg_mean_absolute_error",
    )
    raw_imp = np.maximum(0.0, perm.importances_mean)
    total_imp = float(raw_imp.sum()) or 1.0
    order = np.argsort(raw_imp)[::-1][:6]
    feature_importance = [
        {
            "feature": FEATURE_NAMES[int(idx)],
            "importance": round(float(raw_imp[int(idx)] / total_imp), 4),
            "importance_pct": round(float(raw_imp[int(idx)] / total_imp * 100.0), 1),
        }
        for idx in order
    ]

    train_time_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    primary = per_target["survivalScore"]

    metrics = {
        "schema_version": MODEL_SCHEMA_VERSION,
        "ready": True,
        "model_name": MODEL_NAME,
        "targets": list(TARGET_NAMES),
        "r2": primary["r2"],
        "r2_score": primary["r2"],
        "mae": primary["mae"],
        "rmse": primary["rmse"],
        "cv_mae": cv_mae,
        "cv_mae_std": cv_mae_std,
        "samples": samples,
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "train_time_ms": train_time_ms,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "per_target": per_target,
        "feature_importance": feature_importance,
    }

    bundle = {
        "schema_version": MODEL_SCHEMA_VERSION,
        "model": model,
        "features": list(FEATURE_NAMES),
        "targets": list(TARGET_NAMES),
        "metrics": metrics,
    }

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, MODEL_PATH, compress=3)

    with _MODEL_LOCK:
        _CACHED_BUNDLE = bundle

    return dict(metrics)


def ensure_surrogate_loaded(
    auto_train: bool = True,
    samples: int = 8000,
    evaluator: Optional[Callable[..., dict[str, Any]]] = None,
) -> Optional[dict[str, Any]]:
    """Return cached surrogate bundle; load from disk or auto-train if missing."""
    global _CACHED_BUNDLE
    with _MODEL_LOCK:
        if _CACHED_BUNDLE is not None:
            return _CACHED_BUNDLE

        if MODEL_PATH.exists():
            try:
                loaded = joblib.load(MODEL_PATH)
                if (
                    isinstance(loaded, dict)
                    and loaded.get("schema_version") == MODEL_SCHEMA_VERSION
                    and loaded.get("model") is not None
                    and loaded.get("features") == FEATURE_NAMES
                ):
                    _CACHED_BUNDLE = loaded
                    return _CACHED_BUNDLE
            except Exception as exc:
                print(f"[QYZYL ML] Could not load {MODEL_PATH}: {exc}", flush=True)

    if not auto_train:
        return None

    train_surrogate_model(samples=samples, evaluator=evaluator)
    with _MODEL_LOCK:
        return _CACHED_BUNDLE


def get_surrogate_status(auto_train: bool = True) -> dict[str, Any]:
    bundle = ensure_surrogate_loaded(auto_train=auto_train)
    if not bundle:
        return {
            "ready": False,
            "model_name": MODEL_NAME,
            "r2": None,
            "mae": None,
            "rmse": None,
            "cv_mae": None,
            "samples": 0,
            "train_time_ms": 0,
            "feature_importance": [],
        }
    return dict(bundle["metrics"])


def predict_candidates_batch(
    candidates: list[dict[str, int]],
    crew: int,
    scenario: str,
    second_scenario: str,
    intensity: float,
    second_intensity: Optional[float],
    duration_h: int,
    site_id: str = "jezero",
    site_elevation_m: Optional[float] = None,
    site_rad_msv_day: Optional[float] = None,
) -> tuple[np.ndarray, float, dict[str, Any]]:
    """Run one vectorized batch prediction across all candidates and return
    (predictions [N, 3], inference_ms, model_metrics)."""
    bundle = ensure_surrogate_loaded(auto_train=True)
    assert bundle is not None

    X = build_feature_matrix(
        candidates=candidates,
        crew=crew,
        scenario=scenario,
        second_scenario=second_scenario,
        intensity=intensity,
        second_intensity=second_intensity,
        duration_h=duration_h,
        site_id=site_id,
        site_elevation_m=site_elevation_m,
        site_rad_msv_day=site_rad_msv_day,
    )
    t0 = time.perf_counter()
    preds = bundle["model"].predict(X)
    inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    # Clamp survival predictions into physical [0, 100] and rad >= 0
    preds[:, 0] = np.clip(preds[:, 0], 0.0, 100.0)
    preds[:, 2] = np.maximum(0.0, preds[:, 2])
    return preds, inference_ms, dict(bundle["metrics"])
