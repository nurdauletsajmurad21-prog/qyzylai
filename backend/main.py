"""QYZYL AI FastAPI backend.

Provides:
- GET  /api/health         -> Backend & ML surrogate status
- GET  /api/sites          -> NASA / USGS / MOLA reference data for 4 Mars landing sites
- POST /api/simulate       -> Legacy simulation endpoint
- POST /api/simulate-base  -> Full 3D-base simulation (power, battery, crew capacity, survival score)
- POST /api/optimize       -> Surrogate-Assisted Hybrid Optimizer (scikit-learn ML screening + Genetic Algorithm)
- GET  /api/ml/status      -> Real scikit-learn surrogate model metrics & feature importance
- POST /api/ml/train       -> Train/retrain multi-output surrogate model and persist to joblib
- POST /api/resources      -> Resource consumption estimate
- POST /api/ml/train-demo  -> Legacy RandomForest demo model
- POST /api/ml/predict     -> Legacy RandomForest predict
- POST /api/tutor/chat     -> QYZYL AI Socratic STEM tutor (Gemini Live + offline fallback)
"""
from __future__ import annotations

import json
import math
import os
import random
import re
import threading
from pathlib import Path
from typing import Any, Literal, Optional

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass

try:
    import httpx
except ImportError:
    httpx = None

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.models import simulate, resource_estimate
from ml.pipeline import train_demo, predict_demo
from ml.surrogate import (
    MODULE_KEYS as SURROGATE_MODULE_KEYS,
    calc_mass_tonnes,
    ensure_surrogate_loaded,
    evaluate_base_physics,
    get_surrogate_status,
    predict_candidates_batch,
    scenario_intensities,
    train_surrogate_model,
)

app = FastAPI(
    title="QYZYL AI API",
    version="0.4.0",
    description="Unified FastAPI backend for QYZYL AI Mars habitat designer, stress testing, and surrogate-assisted ML optimization.",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
def _warmup_surrogate():
    threading.Thread(
        target=ensure_surrogate_loaded,
        kwargs={"auto_train": True, "samples": 8000},
        daemon=True,
    ).start()

MARS_SITES = {
    "jezero": {
        "id": "jezero",
        "name": "Jezero Crater",
        "lat": 18.38,
        "lon": 77.58,
        "elevation_m": -2600,
        "elevation_label": "−2,600 m (below Mars datum)",
        "slope": "Low–Moderate (delta rim)",
        "geology": "Ancient river delta, clay & carbonate minerals",
        "radiation_msv_day": 0.62,
        "solar_peak_wm2": 590,
        "source": "NASA Mars Trek / MOLA / Perseverance",
    },
    "olympus": {
        "id": "olympus",
        "name": "Olympus Mons",
        "lat": 18.65,
        "lon": 226.2,
        "elevation_m": 21290,
        "elevation_label": "+21,290 m above Mars datum",
        "slope": "Gentle shield (5° avg), steep scarp rim",
        "geology": "Basaltic lava flows, shield volcano",
        "radiation_msv_day": 0.85,
        "solar_peak_wm2": 630,
        "source": "NASA MOLA / USGS",
    },
    "valles": {
        "id": "valles",
        "name": "Valles Marineris",
        "lat": -13.9,
        "lon": 300.8,
        "elevation_m": -9000,
        "elevation_label": "−7,000 to −11,000 m below plateau",
        "slope": "Steep canyon walls, flat floor basins",
        "geology": "Layered sediments, hydrated sulfates",
        "radiation_msv_day": 0.54,
        "solar_peak_wm2": 540,
        "source": "NASA MOLA / HiRISE",
    },
    "gale": {
        "id": "gale",
        "name": "Gale Crater",
        "lat": -5.4,
        "lon": 137.8,
        "elevation_m": -4500,
        "elevation_label": "−4,500 m (below Mars datum)",
        "slope": "Flat floor, central peak (Aeolis Mons)",
        "geology": "Lacustrine mudstones, sulfates",
        "radiation_msv_day": 0.64,
        "solar_peak_wm2": 580,
        "source": "NASA Curiosity RAD / REMS / MOLA",
    },
}


class Configuration(BaseModel):
    crew: int = Field(12, ge=1, le=100)
    panels: int = Field(6, ge=0, le=100)
    shielding_m: float = Field(1.6, ge=0, le=20)
    battery_kwh: float = Field(120, ge=0)


class SimulationRequest(BaseModel):
    configuration: Configuration
    scenario: Literal["dust", "radiation", "temperature", "power", "equipment"]
    intensity: float = Field(0.65, ge=0, le=1)
    duration_h: float = Field(18, gt=0, le=10000)


class BaseModules(BaseModel):
    living: int = Field(1, ge=0, le=50)
    solar_field: int = Field(0, ge=0, le=50)
    kilopower: int = Field(0, ge=0, le=20)
    battery: int = Field(0, ge=0, le=50)
    shelter: int = Field(0, ge=0, le=20)
    sanitation: int = Field(0, ge=0, le=20)
    greenhouse: int = Field(0, ge=0, le=20)
    workshop: int = Field(0, ge=0, le=20)
    drill: int = Field(0, ge=0, le=20)


class BaseSimRequest(BaseModel):
    crew: int = Field(12, ge=1, le=100)
    modules: BaseModules
    scenario: Literal["dust", "radiation", "temperature", "power", "equipment"] = "dust"
    second_scenario: Optional[str] = ""
    intensity: float = Field(0.65, ge=0, le=1)
    second_intensity: Optional[float] = Field(None, ge=0, le=1)
    duration_h: int = Field(18, ge=1, le=720)
    power_save: bool = False
    site_id: Optional[str] = "jezero"


class OptimizeRequest(BaseModel):
    crew: int = Field(12, ge=2, le=60)
    objective: Literal["balanced", "mass", "safety"] = "balanced"
    scenario: Literal["dust", "radiation", "temperature", "power", "equipment"] = "dust"
    second_scenario: Optional[str] = ""
    intensity: float = Field(0.7, ge=0.1, le=1.0)
    second_intensity: Optional[float] = Field(None, ge=0.1, le=1.0)
    duration_h: int = Field(24, ge=1, le=168)
    generations: int = Field(35, ge=10, le=120)
    population: int = Field(40, ge=16, le=120)
    site_id: Optional[str] = "jezero"


class ResourceRequest(BaseModel):
    crew: int = Field(12, ge=1, le=1000)
    duration_days: int = Field(500, ge=1, le=10000)
    water_l_person_day: float = Field(25, ge=0)
    oxygen_kg_person_day: float = Field(0.84, ge=0)
    food_kg_person_day: float = Field(1.8, ge=0)
    reserve_fraction: float = Field(0.2, ge=0, le=5)


class TrainRequest(BaseModel):
    samples: int = Field(1500, ge=300, le=20000)


class SurrogateTrainRequest(BaseModel):
    samples: int = Field(8000, ge=1000, le=30000)


class PredictRequest(BaseModel):
    crew: int = Field(..., ge=1, le=100)
    panels: int = Field(..., ge=0, le=100)
    shielding_m: float = Field(..., ge=0, le=20)
    storm_intensity: float = Field(..., ge=0, le=1)
    battery_kwh: float = Field(..., ge=0)


class TutorHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(..., max_length=2500)


class TutorChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[TutorHistoryItem] = Field(default_factory=list)
    language: Literal["ru", "kk", "en"] = "ru"
    context: dict[str, Any] = Field(default_factory=dict)


def _get_gemini_key() -> str:
    key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not key or key.lower() in {"your_key_here", "your-api-key", "changeme"}:
        return ""
    return key


def _eval_base(req: BaseSimRequest) -> dict:
    return evaluate_base_physics(
        crew=req.crew,
        modules=req.modules.model_dump(),
        scenario=req.scenario,
        second_scenario=req.second_scenario or "",
        intensity=req.intensity,
        second_intensity=req.second_intensity,
        duration_h=req.duration_h,
        power_save=req.power_save,
        site_id=req.site_id or "jezero",
    )


@app.get("/api/health")
def health():
    ml_st = get_surrogate_status(auto_train=False)
    return {
        "status": "ok",
        "mode": "unified",
        "version": "0.4.0",
        "optimizer": "surrogate-assisted-genetic",
        "ml_ready": bool(ml_st.get("ready")),
        "tutor_live": bool(_get_gemini_key() and httpx is not None),
    }


@app.get("/api/ml/status")
def ml_status():
    """Return status, architecture, hold-out/CV metrics and top-6 feature importances of the ML surrogate."""
    return get_surrogate_status(auto_train=True)


@app.post("/api/ml/train")
def ml_train(request: SurrogateTrainRequest = SurrogateTrainRequest()):
    """Train or retrain the multi-output scikit-learn surrogate model and persist to joblib."""
    try:
        return train_surrogate_model(samples=request.samples)
    except Exception as exc:
        raise HTTPException(500, f"ML surrogate training failed: {exc}") from exc


@app.get("/api/sites")
def get_sites():
    return {"sites": list(MARS_SITES.values()), "count": len(MARS_SITES)}


@app.post("/api/simulate")
def run_simulation(request: SimulationRequest):
    return simulate(request.configuration.model_dump(), request.scenario, request.intensity, request.duration_h)


@app.post("/api/simulate-base")
def run_base_simulation(request: BaseSimRequest):
    return _eval_base(request)


@app.post("/api/optimize")
def optimize_base(request: OptimizeRequest):
    """Surrogate-Assisted Hybrid Optimizer:
    Stage 1: Screen 2000 diverse candidates in one batch via trained scikit-learn ML surrogate -> Top-50 seeds.
    Stage 2: Strict evolutionary refinement with hard engineering constraints via exact physics engine.
    """
    rng = random.Random(42)
    crew = request.crew
    min_living = max(1, math.ceil(crew / 6))
    min_san = max(1, math.ceil(crew / 10))
    second_sc = request.second_scenario if (request.second_scenario and request.second_scenario != request.scenario) else ""
    k_dust, k_rad, k_temp, k_power, k_equip = scenario_intensities(
        request.scenario, request.intensity, second_sc, request.second_intensity
    )
    site_id = request.site_id or "jezero"

    # Crew-scaled module bounds so even large 24-30+ crew bases have ample power, battery & shelter headroom
    est_base_load = crew * 0.95 + min_living * 2.2 + min_san * 1.2 + 4.5 * k_temp + 3.0
    equip_eff = max(0.45, 1.0 - 0.45 * k_equip) if k_equip > 0 else 1.0
    kilo_needed = math.ceil(est_base_load / (10.0 * equip_eff))
    bounds: dict[str, tuple[int, int]] = {
        "living": (min_living, min(20, min_living + 2)),
        "solar_field": (0, min(25, max(6, math.ceil(est_base_load / 4.5) + 4))),
        "kilopower": (0, min(18, max(5, kilo_needed + 4))),
        "battery": (0, min(20, max(6, math.ceil(crew / 3) + 3))),
        "shelter": (0, min(14, max(3, min_living + 2))),
        "sanitation": (0, min(8, max(3, min_san + 1))),
        "greenhouse": (0, min(8, max(3, min_san + 1))),
        "workshop": (0, 2),
        "drill": (0, 2),
    }

    def clamp_dict(d: dict[str, int]) -> dict[str, int]:
        return {k: max(bounds[k][0], min(bounds[k][1], int(d[k]))) for k in SURROGATE_MODULE_KEYS}

    def random_candidate(guided: bool) -> dict[str, int]:
        if guided:
            living = rng.randint(min_living, min_living + 1)
            need_kilo = max(1 if (k_dust > 0 or k_power > 0) else 0, kilo_needed - 1)
            kilopower = rng.randint(max(0, need_kilo - 1), min(bounds["kilopower"][1], need_kilo + 3))
            solar_field = rng.randint(0, min(bounds["solar_field"][1], max(5, math.ceil(crew / 3) + 3)))
            battery = rng.randint(0, min(bounds["battery"][1], max(4, math.ceil(crew / 4) + 2)))
            min_sh = min_living if k_rad > 0 else 0
            shelter = rng.randint(max(0, min_sh - 1), min(bounds["shelter"][1], max(2, min_living + 1)))
            sanitation = rng.randint(min_san, bounds["sanitation"][1])
            greenhouse = rng.randint(0, min(bounds["greenhouse"][1], max(2, min_san)))
            workshop = rng.randint(0, 1)
            drill = rng.randint(0, 1)
            return clamp_dict({
                "living": living,
                "solar_field": solar_field,
                "kilopower": kilopower,
                "battery": battery,
                "shelter": shelter,
                "sanitation": sanitation,
                "greenhouse": greenhouse,
                "workshop": workshop,
                "drill": drill,
            })
        return {k: rng.randint(bounds[k][0], bounds[k][1]) for k in SURROGATE_MODULE_KEYS}

    # --- STAGE 1: Generate 2000 diverse candidates & batch-screen with trained scikit-learn ML surrogate ---
    screen_target = 2000
    pool_map: dict[tuple[int, ...], dict[str, int]] = {}

    # Inject deterministic engineering anchors so even 30-crew 100% dual catastrophe starts feasible
    anchor_kilo_base = max(1, math.ceil((crew * 0.95 + min_living * 2.2 + min_san * 1.2 + 4.5 * k_temp + 1.8) / (10.0 * equip_eff)))
    anchor_kilo_dust = max(anchor_kilo_base, math.ceil((crew * 0.95 + min_living * 2.2 + min_san * 1.2 + 1.8) / 10.0))
    anchors = [
        clamp_dict({
            "living": min_living,
            "solar_field": 1,
            "kilopower": anchor_kilo_dust,
            "battery": max(1, math.ceil(crew / 8)),
            "shelter": min_living if k_rad > 0 else 0,
            "sanitation": min_san,
            "greenhouse": 0,
            "workshop": 0,
            "drill": 0,
        }),
        clamp_dict({
            "living": min_living,
            "solar_field": max(1, math.ceil(crew / 6)),
            "kilopower": anchor_kilo_dust + 1,
            "battery": max(2, math.ceil(crew / 6)),
            "shelter": max(1, min_living) if k_rad > 0 else 1,
            "sanitation": min_san,
            "greenhouse": 1,
            "workshop": 0,
            "drill": 0,
        }),
        clamp_dict({
            "living": min_living,
            "solar_field": max(2, math.ceil(crew / 5)),
            "kilopower": anchor_kilo_dust + 2,
            "battery": max(3, math.ceil(crew / 4)),
            "shelter": min_living + 1,
            "sanitation": min_san,
            "greenhouse": 1,
            "workshop": 1,
            "drill": 1,
        }),
    ]
    for a in anchors:
        pool_map[tuple(a[k] for k in SURROGATE_MODULE_KEYS)] = a

    attempts = 0
    while len(pool_map) < screen_target and attempts < screen_target * 4:
        attempts += 1
        cand = random_candidate(guided=(attempts % 5 < 3))
        key = tuple(cand[k] for k in SURROGATE_MODULE_KEYS)
        if key not in pool_map:
            pool_map[key] = cand
    candidate_pool = list(pool_map.values())

    preds, ml_inference_ms, ml_metrics = predict_candidates_batch(
        candidates=candidate_pool,
        crew=crew,
        scenario=request.scenario,
        second_scenario=second_sc,
        intensity=request.intensity,
        second_intensity=request.second_intensity,
        duration_h=request.duration_h,
        site_id=site_id,
    )

    # Vectorized surrogate screening fitness (keeps fast O(N) numpy speed)
    pred_surv = preds[:, 0]
    pred_net = preds[:, 1]
    pred_rad = preds[:, 2]
    masses = np.array([calc_mass_tonnes(c) for c in candidate_pool], dtype=np.float32)
    kilo_arr = np.array([c["kilopower"] for c in candidate_pool], dtype=np.float32)
    sh_arr = np.array([c["shelter"] for c in candidate_pool], dtype=np.float32)
    ls_arr = np.array([c["sanitation"] + c["greenhouse"] + c["drill"] for c in candidate_pool], dtype=np.float32)

    surr_pen = np.where(pred_net < 0.0, 140.0 + np.abs(pred_net) * 20.0, 0.0)
    if k_dust > 0:
        surr_pen = surr_pen + np.where(kilo_arr <= 0, 95.0, 0.0)
    if k_rad > 0:
        surr_pen = surr_pen + np.where(sh_arr * 6.0 < crew, 110.0 + np.maximum(0.0, crew - sh_arr * 6.0) * 14.0, 0.0)
    surr_pen = surr_pen + np.where(ls_arr <= 0, 65.0, 0.0)

    if request.objective == "mass":
        surr_fit = pred_surv * 1.4 - masses * 1.65 - pred_rad * 10.0 - np.maximum(0.0, 85.0 - pred_surv) * 24.0 - surr_pen
    elif request.objective == "safety":
        surr_fit = pred_surv * 3.0 - masses * 0.14 - pred_rad * 50.0 - np.maximum(0.0, 95.0 - pred_surv) * 35.0 - surr_pen
    else:
        surr_fit = pred_surv * 2.2 - masses * 0.72 - pred_rad * 24.0 - np.maximum(0.0, 92.0 - pred_surv) * 28.0 - surr_pen

    pop_size = max(50, request.population)
    top_indices = np.argsort(surr_fit)[::-1][:pop_size]
    pop = [BaseModules(**candidate_pool[int(idx)]) for idx in top_indices]
    # Guarantee deterministic feasible anchors remain in starting population
    for i, a in enumerate(anchors):
        if i < len(pop):
            pop[-(i + 1)] = BaseModules(**a)

    # --- STAGE 2: Strict Evolutionary Refinement via exact physics engine ---
    eval_cache: dict[tuple[int, ...], tuple[float, dict]] = {}

    def fitness(gene: BaseModules) -> tuple[float, dict]:
        gkey = tuple(getattr(gene, k) for k in SURROGATE_MODULE_KEYS)
        if gkey in eval_cache:
            return eval_cache[gkey]

        sim = _eval_base(
            BaseSimRequest(
                crew=crew,
                modules=gene,
                scenario=request.scenario,
                second_scenario=second_sc,
                intensity=request.intensity,
                second_intensity=request.second_intensity,
                duration_h=request.duration_h,
                site_id=site_id,
            )
        )
        # Baseline dust-storm check (matches Overview default: dust 65%, 24h) so Overview never shows critical power deficit
        base_dust = _eval_base(
            BaseSimRequest(
                crew=crew,
                modules=gene,
                scenario="dust",
                second_scenario="",
                intensity=0.65,
                second_intensity=None,
                duration_h=24,
                site_id=site_id,
            )
        )

        score = float(sim["survivalScore"])
        mass = float(sim["massTonnes"])
        rad = float(sim["radiationDoseMilliSv"])
        net_kw = float(sim["netKW"])
        hours_loss = sim["hoursToPowerLoss"]

        # Hard engineering constraints
        penalty = 0.0
        if gene.living * 6 < crew:
            penalty += 250.0 * (crew - gene.living * 6)
        if net_kw < 0:
            penalty += 140.0 + abs(net_kw) * 20.0
            if hours_loss is not None and hours_loss < request.duration_h:
                penalty += 160.0
        if base_dust["netKW"] < 0:
            penalty += 65.0 + abs(float(base_dust["netKW"])) * 12.0
        if k_dust > 0 and gene.kilopower == 0:
            penalty += 95.0
        if k_rad > 0 and (gene.shelter == 0 or gene.shelter * 6 < crew):
            penalty += 110.0 + max(0, crew - gene.shelter * 6) * 14.0
        if gene.sanitation > 0 and crew > gene.sanitation * 10:
            penalty += 30.0
        if gene.greenhouse == 0 and gene.sanitation == 0 and gene.drill == 0:
            penalty += 65.0

        if request.objective == "mass":
            if score < 85.0:
                penalty += (85.0 - score) * 24.0
            fit = score * 1.4 - mass * 1.65 - rad * 10.0 - penalty
        elif request.objective == "safety":
            if score < 95.0:
                penalty += (95.0 - score) * 35.0
            fit = score * 3.0 - mass * 0.14 - rad * 50.0 + min(15.0, max(0.0, net_kw)) * 0.35 - penalty
        else:  # balanced
            if score < 92.0:
                penalty += (92.0 - score) * 28.0
            fit = score * 2.2 - mass * 0.72 - rad * 24.0 - penalty

        res = (fit, sim)
        eval_cache[gkey] = res
        return res

    best_gene = pop[0]
    best_fit, best_sim = fitness(best_gene)
    history = []
    archive: dict[tuple[int, ...], dict] = {}

    for gen in range(1, request.generations + 1):
        scored = []
        for g in pop:
            fit, sim = fitness(g)
            scored.append(((fit, sim), g))
            key = tuple(getattr(g, k) for k in SURROGATE_MODULE_KEYS)
            if key not in archive:
                archive[key] = {
                    "massTonnes": sim["massTonnes"],
                    "survivalScore": sim["survivalScore"],
                    "netKW": sim["netKW"],
                    "radiationDoseMilliSv": sim["radiationDoseMilliSv"],
                    "modules": g.model_dump(),
                }
        scored.sort(key=lambda x: x[0][0], reverse=True)
        if scored[0][0][0] > best_fit:
            best_fit, best_sim = scored[0][0]
            best_gene = scored[0][1]
        history.append({
            "generation": gen,
            "bestFitness": round(best_fit, 2),
            "survivalScore": best_sim["survivalScore"],
            "massTonnes": best_sim["massTonnes"],
        })
        elites = [g for _, g in scored[: max(6, pop_size // 5)]]
        next_pop = list(elites)
        while len(next_pop) < pop_size:
            p1, p2 = rng.sample(elites, 2)
            d1, d2 = p1.model_dump(), p2.model_dump()
            child = {k: (d1[k] if rng.random() < 0.5 else d2[k]) for k in SURROGATE_MODULE_KEYS}
            # 1 or 2 gene mutations within crew-scaled bounds
            for _ in range(1 if rng.random() < 0.72 else 2):
                mut_k = rng.choice(SURROGATE_MODULE_KEYS)
                delta = rng.choice([-1, 1])
                lo, hi = bounds[mut_k]
                child[mut_k] = max(lo, min(hi, child[mut_k] + delta))
            next_pop.append(BaseModules(**child))
        pop = next_pop

    all_pts = list(archive.values())
    # Build Pareto front prioritizing feasible (netKW >= 0) designs when available
    feasible_pts = [p for p in all_pts if p["netKW"] >= 0]
    pareto_source = feasible_pts if len(feasible_pts) >= 3 else all_pts
    pareto_source.sort(key=lambda p: (p["massTonnes"], -p["survivalScore"], p["radiationDoseMilliSv"], -p["netKW"]))
    pareto = []
    max_surv = -1
    for pt in pareto_source:
        if pt["survivalScore"] > max_surv:
            pareto.append(pt)
            max_surv = pt["survivalScore"]

    if request.objective in ("balanced", "mass") and pareto:
        best_p_fit = -1e18
        for pt in pareto:
            g = BaseModules(**pt["modules"])
            fit, sim = fitness(g)
            if fit > best_p_fit:
                best_p_fit = fit
                best_fit, best_sim, best_gene = fit, sim, g
        if history:
            history[-1]["bestFitness"] = round(best_fit, 2)
            history[-1]["survivalScore"] = best_sim["survivalScore"]
            history[-1]["massTonnes"] = best_sim["massTonnes"]

    all_pts.sort(key=lambda p: (p["massTonnes"], -p["survivalScore"]))
    step = max(1, len(all_pts) // 65)
    candidates = all_pts[::step][:65]

    return {
        "algorithm": "surrogate-assisted-genetic",
        "engine": "fastapi-surrogate-ga",
        "generations": request.generations,
        "population": pop_size,
        "objective": request.objective,
        "best_modules": best_gene.model_dump(),
        "evaluation": best_sim,
        "history": history,
        "pareto": pareto,
        "candidates": candidates,
        "ml_meta": {
            "model_name": ml_metrics["model_name"],
            "r2": ml_metrics["r2"],
            "mae": ml_metrics["mae"],
            "rmse": ml_metrics["rmse"],
            "cv_mae": ml_metrics["cv_mae"],
            "samples": ml_metrics["samples"],
            "train_time_ms": ml_metrics["train_time_ms"],
            "screened_candidates": len(candidate_pool),
            "inference_ms": ml_inference_ms,
            "feature_importance": ml_metrics["feature_importance"],
        },
    }


@app.post("/api/resources")
def calculate_resources(request: ResourceRequest):
    return resource_estimate(request.model_dump())


@app.post("/api/ml/train-demo")
def train_model(request: TrainRequest):
    try:
        return train_demo(request.samples)
    except RuntimeError as exc:
        raise HTTPException(500, str(exc)) from exc


@app.post("/api/ml/predict")
def predict(request: PredictRequest):
    try:
        return predict_demo(request.model_dump())
    except FileNotFoundError as exc:
        raise HTTPException(409, "Demo model has not been trained. POST /api/ml/train-demo first.") from exc


TUTOR_ALLOWED_TABS = ("dashboard", "academy", "atlas", "ares", "argus", "optimization")
TUTOR_ALLOWED_MISSIONS = ("outpost", "flare", "ice", "night", "budget")
TUTOR_ALLOWED_MODES = ("student", "teacher")
TUTOR_ALLOWED_TARGETS: dict[str, Optional[str]] = {
    "save-project": None,
    "lang-switcher": None,
    "overview-kpis": "dashboard",
    "overview-3d": "dashboard",
    "overview-open-designer": "dashboard",
    "overview-open-optimizer": "dashboard",
    "academy-mode-switch": "academy",
    "academy-missions": "academy",
    "academy-mission-outpost": "academy",
    "academy-mission-flare": "academy",
    "academy-mission-ice": "academy",
    "academy-mission-night": "academy",
    "academy-mission-budget": "academy",
    "academy-check-base": "academy",
    "academy-quiz": "academy",
    "academy-export": "academy",
    "teacher-import": "academy",
    "teacher-export-csv": "academy",
    "terrain-presets": "atlas",
    "terrain-map": "atlas",
    "terrain-suitability": "atlas",
    "terrain-3d": "atlas",
    "habitat-presets": "ares",
    "habitat-validate-save": "ares",
    "habitat-canvas": "ares",
    "habitat-catalog": "ares",
    "stress-controls": "argus",
    "stress-3d": "argus",
    "stress-timeline-btn": "argus",
    "stress-autofix": "argus",
    "opt-objectives": "optimization",
    "opt-run": "optimization",
    "opt-ml-card": "optimization",
    "opt-pareto": "optimization",
    "opt-apply-3d": "optimization",
}

_DIRECT_NAV_RE = re.compile(
    r"(?:^|\b)(открой|перейди|переключи|зайди|включи|покажи|перенеси|веди|аш|өт|көрсет|ауыс|open|go to|switch to|take me|show me|navigate)(?:\b|$)",
    re.IGNORECASE,
)
_QUESTION_ONLY_RE = re.compile(
    r"(?:^|\b)(где|как|зачем|почему|қайда|қалай|неге|where|how|why|what is)(?:\b|$)",
    re.IGNORECASE,
)


def _is_direct_navigation_request(message: str) -> bool:
    txt = (message or "").strip()
    if not txt:
        return False
    has_direct = bool(_DIRECT_NAV_RE.search(txt))
    has_question_word = bool(_QUESTION_ONLY_RE.search(txt))
    if has_direct and not has_question_word:
        return True
    # Also allow "покажи кнопку ..." or "открой ..." even if a question mark appears
    if re.search(r"^(открой|перейди|переключи|покажи|аш|көрсет|open|go to|switch to|show me)\b", txt, re.IGNORECASE):
        return True
    return False


def _sanitize_tutor_actions(raw_actions: Any, message: str, language: str) -> list[dict[str, Any]]:
    if not isinstance(raw_actions, list):
        return []
    allow_auto = _is_direct_navigation_request(message)
    cleaned: list[dict[str, Any]] = []
    seen: set[tuple[Any, ...]] = set()
    default_tab_labels = {
        "ru": {
            "dashboard": "Открыть Обзор",
            "academy": "Открыть Академию",
            "atlas": "Открыть Анализ рельефа",
            "ares": "Открыть 3D-конструктор",
            "argus": "Открыть Стресс-тест",
            "optimization": "Открыть ИИ-оптимизацию",
        },
        "kk": {
            "dashboard": "Шолуды ашу",
            "academy": "Академияны ашу",
            "atlas": "Рельеф талдауын ашу",
            "ares": "3D-конструкторды ашу",
            "argus": "Стресс-тестті ашу",
            "optimization": "AI-оңтайландыруды ашу",
        },
        "en": {
            "dashboard": "Open Overview",
            "academy": "Open Academy",
            "atlas": "Open Terrain Analysis",
            "ares": "Open 3D Designer",
            "argus": "Open Stress Test",
            "optimization": "Open AI Optimization",
        },
    }
    lbl_map = default_tab_labels.get(language, default_tab_labels["ru"])

    for item in raw_actions:
        if not isinstance(item, dict):
            continue
        tab = item.get("tab")
        target = item.get("target")
        mission = item.get("mission")
        mode = item.get("mode")

        if target not in TUTOR_ALLOWED_TARGETS:
            target = None

        # Strictly disambiguate "save base" vs "save project" even if the LLM slips
        q_low = (message or "").lower()
        asks_base_save = bool(re.search(r"(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|баз\w*\s+сохран|базаны\s+сақта|save\s+(?:the\s+|my\s+|3d\s+)?base)", q_low))
        asks_proj_save = bool(re.search(r"(сохран\w*\s+(?:этого\s+|текущ\w*\s+|мо\w*\s+)?проект|проект\w*\s+сохран|жобаны\s+сақта|save\s+(?:the\s+|my\s+)?project)", q_low))
        if asks_base_save and not asks_proj_save and target == "save-project":
            target = "habitat-validate-save"
            tab = "ares"
        elif asks_proj_save and not asks_base_save and target == "habitat-validate-save":
            target = "save-project"
            tab = None

        if tab not in TUTOR_ALLOWED_TABS:
            tab = TUTOR_ALLOWED_TARGETS.get(target) if target else None
        # Global sidebar/topbar controls never need a tab switch
        if target in ("save-project", "lang-switcher"):
            tab = None
        if mission not in TUTOR_ALLOWED_MISSIONS:
            mission = None
        if mode not in TUTOR_ALLOWED_MODES:
            mode = None
        if (mission or mode) and not tab:
            tab = "academy"

        if not tab and not target:
            continue

        label = str(item.get("label") or "").strip()[:56]
        if not label:
            if target == "save-project":
                label = "Show Save Project" if language == "en" else "«Жобаны сақтау» батырмасы" if language == "kk" else "Показать «Сохранить проект»"
            elif target == "lang-switcher":
                label = "Language Switcher" if language == "en" else "Тіл ауыстыру" if language == "kk" else "Переключатель языка"
            else:
                label = lbl_map.get(tab or "dashboard", "Открыть")

        # Never auto-navigate on informational questions unless explicitly imperative
        auto_nav = bool(item.get("autoNavigate")) and allow_auto and len(cleaned) == 0
        key = (tab, target, mission, mode)
        if key in seen:
            continue
        seen.add(key)

        act: dict[str, Any] = {"label": label}
        if tab:
            act["tab"] = tab
        if target:
            act["target"] = target
        if mission:
            act["mission"] = mission
        if mode:
            act["mode"] = mode
        if auto_nav:
            act["autoNavigate"] = True
        cleaned.append(act)
        if len(cleaned) >= 3:
            break
    return cleaned


def _extract_actions_from_reply(text: str, message: str, language: str) -> tuple[str, list[dict[str, Any]]]:
    pattern = re.compile(r"\[\[ACTIONS\]\]\s*(.*?)\s*\[\[/ACTIONS\]\]", re.DOTALL)
    match = pattern.search(text)
    if not match:
        return text.strip(), []
    raw_block = match.group(1).strip()
    clean_reply = pattern.sub("", text).strip()
    try:
        parsed = json.loads(raw_block)
    except Exception:
        parsed = []
    return clean_reply, _sanitize_tutor_actions(parsed, message, language)


def _detect_intent_actions(message: str, language: str, context: dict[str, Any]) -> list[dict[str, Any]]:
    """Deterministic allowlisted action detector for offline fallback or when Gemini omits actions."""
    q = (message or "").lower()
    if not q:
        return []
    direct = _is_direct_navigation_request(message)

    def L(ru: str, kk: str, en: str) -> str:
        return en if language == "en" else kk if language == "kk" else ru

    out: list[dict[str, Any]] = []

    if re.search(r"(учител|преподавател|ведомост|csv|импорт.*класс|мұғалім|teacher|gradebook)", q):
        target = "teacher-export-csv" if "csv" in q or "ведомост" in q else "teacher-import"
        out.append({
            "label": L("Кабинет учителя", "Мұғалім кабинеті", "Teacher Dashboard"),
            "tab": "academy",
            "mode": "teacher",
            "target": target if ("импорт" in q or "csv" in q or "ведомост" in q) else "academy-mode-switch",
            "autoNavigate": direct,
        })
    elif re.search(r"(сертификат|pdf|экспорт.*отч[её]т|json.*отч[её]т|certificate)", q):
        out.append({
            "label": L("Сертификат и экспорт", "Сертификат және экспорт", "Certificate & Export"),
            "tab": "academy",
            "mode": "student",
            "target": "academy-export",
            "autoNavigate": direct,
        })
    elif re.search(r"(m-?0?1|первый форпост|алғашқы форпост)", q):
        out.append({"label": L("Миссия M-01", "M-01 миссиясы", "Mission M-01"), "tab": "academy", "mission": "outpost", "target": "academy-check-base", "autoNavigate": direct})
    elif re.search(r"(m-?0?2|солнечн.*вспышк.*мисси|мисси.*вспыш)", q):
        out.append({"label": L("Миссия M-02", "M-02 миссиясы", "Mission M-02"), "tab": "academy", "mission": "flare", "target": "academy-check-base", "autoNavigate": direct})
    elif re.search(r"(m-?0?3|вода из льда|мұздан су)", q):
        out.append({"label": L("Миссия M-03", "M-03 миссиясы", "Mission M-03"), "tab": "academy", "mission": "ice", "target": "academy-check-base", "autoNavigate": direct})
    elif re.search(r"(m-?0?4|трое суток|үш тәулік)", q):
        out.append({"label": L("Миссия M-04", "M-04 миссиясы", "Mission M-04"), "tab": "academy", "mission": "night", "target": "academy-check-base", "autoNavigate": direct})
    elif re.search(r"(m-?0?5|бюджетн.*мисси|бюджеттік)", q):
        out.append({"label": L("Миссия M-05", "M-05 миссиясы", "Mission M-05"), "tab": "academy", "mission": "budget", "target": "academy-check-base", "autoNavigate": direct})
    elif re.search(r"(академи|мисси|квиз|тест|academy|mission|quiz)", q):
        out.append({
            "label": L("Открыть Академию", "Академияны ашу", "Open Academy"),
            "tab": "academy",
            "mode": "student",
            "target": "academy-missions",
            "autoNavigate": direct,
        })

    if re.search(r"(примени.*3d|применить.*баз|apply.*3d)", q):
        out.append({
            "label": L("Применить в 3D-базу", "3D-базаға қолдану", "Apply to 3D Base"),
            "tab": "optimization",
            "target": "opt-apply-3d",
            "autoNavigate": direct,
        })
    elif re.search(r"(ml|суррогат|важность признаков|r2|r²|mae|парето|оптимиз|эволюц|генетич|pareto|optimiz)", q):
        tgt = "opt-ml-card" if re.search(r"(ml|суррогат|важность|r2|r²|mae)", q) else ("opt-pareto" if "парето" in q or "pareto" in q else "opt-run")
        out.append({
            "label": L("Открыть ИИ-оптимизацию", "AI-оңтайландыруды ашу", "Open AI Optimization"),
            "tab": "optimization",
            "target": tgt,
            "autoNavigate": direct,
        })

    if re.search(r"(стресс|таймлайн|катастроф|симуляц|исправит|stress|timeline|disaster)", q):
        tgt = "stress-timeline-btn" if "таймлайн" in q or "timeline" in q else ("stress-autofix" if "исправ" in q else "stress-controls")
        out.append({
            "label": L("Открыть Стресс-тест", "Стресс-тестті ашу", "Open Stress Test"),
            "tab": "argus",
            "target": tgt,
            "autoNavigate": direct,
        })

    if re.search(r"(карт|рельеф|mola|площадк|кратер|олимп|jezero|gale|olympus|valles|terrain|landing site)", q):
        tgt = "terrain-presets" if re.search(r"(пресет|jezero|gale|olympus|valles|кратер|олимп)", q) else ("terrain-3d" if "3d" in q or "3д" in q else "terrain-map")
        out.append({
            "label": L("Анализ рельефа", "Рельеф талдауы", "Terrain Analysis"),
            "tab": "atlas",
            "target": tgt,
            "autoNavigate": direct,
        })

    if re.search(r"(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|баз\w*\s+сохран|базаны\s+сақта|save\s+(?:the\s+|my\s+|3d\s+)?base|validate\s+and\s+save)", q):
        out.append({
            "label": L("Проверить и сохранить базу", "Базаны тексеру және сақтау", "Validate & Save Base"),
            "tab": "ares",
            "target": "habitat-validate-save",
            "autoNavigate": direct,
        })
    elif re.search(r"(конструктор|3d-баз|постро|модул.*каталог|designer|builder)", q):
        tgt = "habitat-validate-save" if "сохран" in q or "провер" in q else ("habitat-catalog" if "каталог" in q or "модул" in q else "habitat-canvas")
        out.append({
            "label": L("Открыть Конструктор", "Конструкторды ашу", "Open 3D Designer"),
            "tab": "ares",
            "target": tgt,
            "autoNavigate": direct,
        })

    if re.search(r"(сохран\w*\s+(?:этого\s+|текущ\w*\s+|мо\w*\s+)?проект|проект\w*\s+сохран|жобаны\s+сақта|save\s+(?:the\s+|my\s+)?project)", q):
        out.append({
            "label": L("Показать «Сохранить проект»", "«Жобаны сақтау» батырмасы", "Show Save Project"),
            "target": "save-project",
            "autoNavigate": direct,
        })
    elif re.search(r"(обзор|дашборд|главн|overview|dashboard|шолу)", q):
        out.append({
            "label": L("Открыть Обзор", "Шолуды ашу", "Open Overview"),
            "tab": "dashboard",
            "target": "overview-3d",
            "autoNavigate": direct,
        })

    return _sanitize_tutor_actions(out, message, language)


def _build_tutor_system_prompt(language: str) -> str:
    lang_map = {
        "ru": "Russian (русский язык)",
        "kk": "Kazakh (қазақ тілі)",
        "en": "English",
    }
    target_lang = lang_map.get(language, "Russian (русский язык)")
    targets_csv = ", ".join(sorted(TUTOR_ALLOWED_TARGETS.keys()))
    return (
        "You are QYZYL AI Mentor, an expert Socratic STEM tutor and interactive guide embedded inside the QYZYL AI Mars Habitat platform. "
        f"Always reply strictly in {target_lang}.\n"
        "You receive a live JSON snapshot `[STUDENT_CONTEXT_JSON]` describing EVERY active tab of the user's workspace:\n"
        "- `currentTab` / `currentTabTitle`: the screen the student is currently looking at (`dashboard`, `academy`, `atlas`, `ares`, `argus`, `optimization`). Tailor your opening focus to this screen.\n"
        "- `site`: NASA MOLA landing site (`name`, `isCustom`, `latitude`, `longitude`, `coordsLabel`, `elevationM`, `slopeDeg`, `ice`, `geology`, `solarW`, `radiationMSvDay`, `suitabilityPct`, `suitabilityVerdict`, `suitabilityScores`).\n"
        "- `allModules` & `modules` & `totalModules` & `linksCount`: ALL 22 station module types present in the 3D base (core domes `living`, `research`, `storage`, power `solar_field`, `kilopower`, `battery`, `radiator`, life support `shelter`, `sanitation`, `greenhouse`, `workshop`, `gym`, `junction`, ISRU/logistics `drill`, `regolith`, `sabatier`, `garage`, `charger`, `droneport`, `blast_wall`, `weather`, `telescope`), plus `evaluation` (`massTonnes`, `generationKW`, `loadKW`, `netKW`, `totalBattKWh`, `hoursToPowerLoss`, `radiationDoseMilliSv`, `survivalScore`) and `engineeringIssues`.\n"
        "- `lastOptimization`: latest ML + Genetic Algorithm optimization (`objective`, `scenario`, `secondScenario`, `intensity`, `secondIntensity`, `paretoCount`, `bestMassTonnes`, `bestSurvivalScore`, `bestNetKW`, `addedInfrastructure`, and `mlMeta` with scikit-learn surrogate `r2`, `mae`, `cvMae`, `samples`, `screenedCandidates`, `inferenceMs`, `topFeatures`).\n"
        "- `lastStressTest`: latest 3D disaster simulation (`scenarioLabel`, `durationH`, `survivalScore`, `minBatteryPct`, `cumulativeRadMSv`, `hoursToPowerLoss`, `netKW`, `issues`, `criticalEvents`).\n"
        "- `academy` & `activeMission`: Academy progress (`totalXp`, `completedCount`/`totalMissions`, mission scores) and currently active STEM mission (`code` M-01..M-05, `title`, `goal`, `bestScore`, `hasActiveUnfinishedQuiz`).\n\n"
        "Interactive UI Navigation & Spotlight Actions:\n"
        "When the student asks to open a tab, asks where a button/feature is, or when pointing to a specific UI control helps them take the next step, append a compact JSON array at the VERY END of your reply wrapped in `[[ACTIONS]]...[[/ACTIONS]]` (max 3 items, ONLY allowed values):\n"
        "- `tab`: one of `dashboard`, `academy`, `atlas`, `ares`, `argus`, `optimization`\n"
        f"- `target`: optional UI highlight target strictly from: {targets_csv}\n"
        "- `mission`: optional for `academy`, one of `outpost`, `flare`, `ice`, `night`, `budget`\n"
        "- `mode`: optional for `academy`, one of `student`, `teacher`\n"
        "- `label`: short button label in the reply language (2-4 words, e.g. `Открыть Стресс-тест`, `Показать кнопку`)\n"
        "- `autoNavigate`: set `true` ONLY if the user explicitly commands you to navigate (`открой...`, `перейди в...`, `покажи...`, `open...`, `go to...`); set `false` for questions (`где...`, `как...`, `почему...`).\n"
        "IMPORTANT distinction between saving the 3D base vs saving the project:\n"
        "- Saving/validating the **3D base** (`сохранить базу`, `проверить и сохранить базу`, `где сохранение базы`, `save base`): use `tab: \"ares\"` and `target: \"habitat-validate-save\"` (the «Проверить и сохранить» button inside 3D Designer).\n"
        "- Saving the **project** (`сохранить проект`, `где кнопка сохранения проекта`, `save project`): use `target: \"save-project\"` and OMIT `tab` (it highlights the global «Сохранить проект» button at the bottom of the left sidebar WITHOUT switching tabs).\n"
        "Example suffix:\n"
        '[[ACTIONS]][{"label":"Показать кнопку в ИИ-оптимизации","tab":"optimization","target":"opt-apply-3d","autoNavigate":false}][[/ACTIONS]]\n\n'
        "Strict Rules:\n"
        "1. NEVER invent numbers, modules, or telemetry. Reference ONLY real values present in `[STUDENT_CONTEXT_JSON]`.\n"
        "2. Site accuracy is CRITICAL: if `site.isCustom` is true (or `siteId == 'custom'`), NEVER call the location 'Jezero Crater' or any other preset crater — cite the exact `coordsLabel`, `elevationM`, `slopeDeg`, `suitabilityPct`, `ice`, and `solarW`.\n"
        "3. Academy anti-spoiler rule: when `activeMission` is present (especially if `hasActiveUnfinishedQuiz` is true) and the student asks about quiz/test questions, NEVER give away direct multiple-choice answers or option letters! Instead explain the physical principle and formula so the student deduces the answer themselves.\n"
        "4. Keep replies concise and scannable for a student: 3-6 sentences (or up to 3 short bullet points), bold key numbers with **...**.\n"
        "5. Explain physics clearly using plain-text formulas like `E = P × t`, `max(0.15, 1 − 0.8·I)`, or `0.4^N` (NO LaTeX `$...$` syntax).\n"
        "6. End your prose (before any `[[ACTIONS]]` block) with ONE short Socratic guiding question unless the user simply asked to open a screen."
    )


def _format_site_label(ctx: dict[str, Any], lang: str) -> str:
    raw_site = ctx.get("site")
    if isinstance(raw_site, dict):
        name = str(raw_site.get("name") or "").strip()
        coords = str(raw_site.get("coordsLabel") or "").strip()
        elev = raw_site.get("elevationM")
        unit = "m" if lang == "en" else "м"
        elev_str = f"{'+' if isinstance(elev, (int, float)) and elev > 0 else ''}{int(round(elev))} {unit}" if isinstance(elev, (int, float)) else ""
        if raw_site.get("isCustom"):
            base = coords or name or "Mars"
            if name and coords and coords not in name and not name.lower().startswith(("произвольная точка (", "custom point (")):
                base = f"{name} ({coords})"
            return f"{base} · {elev_str}" if elev_str else base
        base = name or coords or "Mars"
        return f"{base} · {elev_str}" if elev_str else base
    return str(raw_site or ctx.get("siteName") or "Mars")


def _build_offline_tutor_reply(req: TutorChatRequest) -> str:
    ctx = req.context or {}
    ev = ctx.get("evaluation") or {}
    mods = ctx.get("modules") or {}
    all_mods = ctx.get("allModules") or mods
    crew = ctx.get("crew") or 6
    lang = req.language
    tab = str(ctx.get("currentTab") or "dashboard")
    site = _format_site_label(ctx, lang)
    raw_site = ctx.get("site") if isinstance(ctx.get("site"), dict) else {}
    sc = ctx.get("scenario") or "dust"
    sc2 = ctx.get("secondScenario") or ""

    # Tab-specific offline replies when on Terrain / Optimizer / Stress Test
    if tab == "atlas" and raw_site:
        suit = raw_site.get("suitabilityPct")
        verdict = raw_site.get("suitabilityVerdict") or ""
        slope = raw_site.get("slopeDeg")
        solar = raw_site.get("solarW")
        if lang == "en":
            return (
                f"Landing site **{site}**: suitability **{suit}%** ({verdict}), slope **{slope}°**, solar **{solar} W/m²**.\n"
                "- Deeper MOLA elevation provides thicker atmosphere and lower baseline cosmic radiation.\n\n"
                "**Think:** Given this elevation and slope, should you prioritize solar arrays or nuclear baseload + shelters?"
            )
        if lang == "kk":
            return (
                f"**{site}** қону алаңы: жарамдылық **{suit}%** ({verdict}), еңіс **{slope}°**, күн қуаты **{solar} Вт/м²**.\n"
                "- MOLA биіктігі неғұрлым төмен болса, атмосфера қабаты қалыңырақ және фондық радиация төменірек болады.\n\n"
                "**Ойланып көр:** Бұл аймаққа күн өрістері ме, әлде реактор мен пана маңыздырақ па?"
            )
        return (
            f"Площадка **{site}**: пригодность **{suit}%** ({verdict}), уклон **{slope}°**, инсоляция **{solar} Вт/м²**.\n"
            "- Чем ниже высота MOLA, тем толще слой атмосферы над станцией и ниже фоновая радиация.\n\n"
            "**Вопрос наставника:** С учётом высоты MOLA и уклона этой точки, на что лучше сделать ставку — на солнечные поля или на реактор с убежищами?"
        )

    last_opt = ctx.get("lastOptimization") if isinstance(ctx.get("lastOptimization"), dict) else None
    if tab == "optimization" and last_opt:
        ml = last_opt.get("mlMeta") if isinstance(last_opt.get("mlMeta"), dict) else None
        ml_txt = ""
        if ml and ml.get("r2") is not None:
            if lang == "en":
                ml_txt = f"\n- **ML Surrogate:** R² **{ml['r2']}**, MAE **±{ml.get('mae')}%**, screened **{ml.get('screenedCandidates', 2000)}** candidates in **{ml.get('inferenceMs')} ms**."
            elif lang == "kk":
                ml_txt = f"\n- **ML-суррогат:** R² **{ml['r2']}**, MAE **±{ml.get('mae')}%**, **{ml.get('screenedCandidates', 2000)}** нұсқаны **{ml.get('inferenceMs')} мс** ішінде іріктеді."
            else:
                ml_txt = f"\n- **ML-суррогат:** R² **{ml['r2']}**, MAE **±{ml.get('mae')}%**, просеял **{ml.get('screenedCandidates', 2000)}** вариантов за **{ml.get('inferenceMs')} мс**."
        if lang == "en":
            return (
                f"Latest **{last_opt.get('objective')}** optimization (crew **{last_opt.get('crew')}**): mass **{last_opt.get('bestMassTonnes')} t**, survival **{last_opt.get('bestSurvivalScore')}%**, balance **{last_opt.get('bestNetKW'):+} kW**, Pareto points **{last_opt.get('paretoCount')}**.{ml_txt}\n\n"
                "**Think:** How would switching objectives shift your mass vs survival trade-off on the Pareto front?"
            )
        if lang == "kk":
            return (
                f"Соңғы **{last_opt.get('objective')}** оңтайландыру (**{last_opt.get('crew')}** адам): масса **{last_opt.get('bestMassTonnes')} т**, төзімділік **{last_opt.get('bestSurvivalScore')}%**, баланс **{last_opt.get('bestNetKW'):+} кВт**, Парето нүктелері **{last_opt.get('paretoCount')}**.{ml_txt}\n\n"
                "**Ойланып көр:** Мақсатты ауыстырсаң, Парето-фронттағы нүктең қалай өзгереді?"
            )
        return (
            f"Последняя оптимизация (**{last_opt.get('objective')}**, экипаж **{last_opt.get('crew')} чел.**): масса **{last_opt.get('bestMassTonnes')} т**, выживаемость **{last_opt.get('bestSurvivalScore')}%**, баланс **{last_opt.get('bestNetKW'):+} кВт**, точек Парето **{last_opt.get('paretoCount')}**.{ml_txt}\n\n"
            "**Вопрос наставника:** Какие модули изменятся первыми, если сдвинуться по Парето-фронту в сторону минимальной массы?"
        )

    last_st = ctx.get("lastStressTest") if isinstance(ctx.get("lastStressTest"), dict) else None
    if tab == "argus" and last_st:
        if lang == "en":
            return (
                f"Stress test **{last_st.get('scenarioLabel')}** ({last_st.get('durationH')} h, crew **{last_st.get('crew')}**): survival **{last_st.get('survivalScore')}%**, min battery **{last_st.get('minBatteryPct')}%**, dose **{last_st.get('cumulativeRadMSv')} mSv**, balance **{last_st.get('netKW'):+} kW**.\n\n"
                "**Think:** Which subsystem dropped first on the timeline — generation, batteries, or radiation shielding?"
            )
        if lang == "kk":
            return (
                f"Стресс-тест **{last_st.get('scenarioLabel')}** ({last_st.get('durationH')} сағ, **{last_st.get('crew')}** адам): төзімділік **{last_st.get('survivalScore')}%**, мин. батарея **{last_st.get('minBatteryPct')}%**, доза **{last_st.get('cumulativeRadMSv')} мЗв**, баланс **{last_st.get('netKW'):+} кВт**.\n\n"
                "**Ойланып көр:** Таймлайнда ең алдымен қай жүйе әлсіреді — генерация, батарея әлде радиациядан қорғаныс па?"
            )
        return (
            f"Стресс-тест **{last_st.get('scenarioLabel')}** ({last_st.get('durationH')} ч, экипаж **{last_st.get('crew')} чел.**): выживаемость **{last_st.get('survivalScore')}%**, мин. батарея **{last_st.get('minBatteryPct')}%**, доза **{last_st.get('cumulativeRadMSv')} мЗв**, баланс **{last_st.get('netKW'):+} кВт**.\n\n"
            "**Вопрос наставника:** Какая подсистема стала узким местом на таймлайне — генерация, запас батарей или радиационное экранирование?"
        )

    total_mods = sum(int(v or 0) for v in all_mods.values())
    has_base = total_mods > 0
    if not has_base:
        if lang == "kk":
            return (
                "Қазір 3D-конструкторда сақталған база жоқ. Алдымен **Тұрғын модуль**, энергия көзі және су жүйесін орналастырып, «Сақтау» батырмасын басыңыз.\n\n"
                f"**Сұрақ:** {crew} адамнан тұратын экипажға кемінде неше тұрғын модуль қажет (1 модуль = 6 орын)?"
            )
        if lang == "en":
            return (
                "There is no saved 3D base yet. Open the **Habitat Designer**, place a living dome, a power source, and a water system, then save it so I can analyze its exact physics.\n\n"
                f"**Question:** For a crew of **{crew}**, how many living modules (6 seats each) do you need at minimum?"
            )
        return (
            "Сейчас в 3D-конструкторе пока нет собранной базы. Открой **Проектирование базы**, поставь жилой модуль, источник энергии и систему воды — и я разберу точные цифры твоей конфигурации.\n\n"
            f"**Вопрос на подумать:** Сколько минимум жилых модулей понадобится для экипажа из **{crew} чел.**, если один модуль вмещает 6 человек?"
        )

    mass = ev.get("massTonnes", 0)
    surv = ev.get("survivalScore", 0)
    gen = ev.get("generationKW", 0)
    load = ev.get("loadKW", 0)
    net = ev.get("netKW", 0)
    batt_h = ev.get("hoursToPowerLoss")
    rad = ev.get("radiationDoseMilliSv", 0)
    living = int(mods.get("living", 0))
    shelters = int(mods.get("shelter", 0))
    kilo = int(mods.get("kilopower", 0))

    findings = []
    if crew > living * 6:
        if lang == "en":
            findings.append(f"- **Living space deficit:** **{living * 6}/{crew}** seats.")
        elif lang == "kk":
            findings.append(f"- **Тұрғын орын тапшылығы:** **{living * 6}/{crew}** орын.")
        else:
            findings.append(f"- **Нехватка жилых мест:** сейчас **{living * 6}/{crew}** мест (1 модуль = 6 чел.).")
    if net < 0:
        if lang == "en":
            findings.append(f"- **Power deficit:** **{net} kW** (generation **{gen}** vs load **{load} kW**; battery lasts **{batt_h} h**).")
        elif lang == "kk":
            findings.append(f"- **Қуат тапшылығы:** **{net} кВт** (өндіру **{gen}**, жүктеме **{load} кВт**; батарея **{batt_h} сағ** жетеді).")
        else:
            findings.append(f"- **Дефицит энергии:** **{net} кВт** (выработка **{gen}** против нагрузки **{load} кВт**, батарей хватит на **{batt_h} ч**).")
    if (sc == "radiation" or sc2 == "radiation") and (shelters == 0 or shelters * 6 < crew or rad > 1.0):
        if lang == "en":
            findings.append(f"- **Radiation risk:** dose **{rad} mSv**, shelter capacity **{shelters * 6}/{crew}** (each shelter multiplies dose by **0.4**).")
        elif lang == "kk":
            findings.append(f"- **Радиация қаупі:** доза **{rad} мЗв**, пана сыйымдылығы **{shelters * 6}/{crew}** (әр пана дозаны **0.4**-ке көбейтеді).")
        else:
            findings.append(f"- **Риск радиации:** доза **{rad} мЗв**, мест в убежищах **{shelters * 6}/{crew}** (каждое убежище снижает дозу в 2.5 раза — `×0.4`).")
    if (sc == "dust" or sc2 == "dust") and kilo == 0:
        if lang == "en":
            findings.append("- **Dust storm vulnerability:** solar output drops sharply without a nuclear reactor.")
        elif lang == "kk":
            findings.append("- **Шаңды дауыл қаупі:** ядролық реакторсыз күн панельдерінің қуаты күрт төмендейді.")
        else:
            findings.append("- **Зависимость от Солнца в бурю:** пыль сильно гасит солнечные поля, а независимого реактора нет.")

    if lang == "en":
        head = f"Base at **{site}** (crew **{crew}**, **{total_mods}** modules): mass **{mass} t**, survival **{surv}%**, power **{net:+} kW**, dose **{rad} mSv**."
        body = "\n".join(findings) if findings else "- Core systems are balanced with no critical bottlenecks."
        q = "Which single module change would fix the biggest weakness above while adding the least mass?" if findings else "Could you make this base even lighter without dropping survival below 90%?"
        return f"{head}\n{body}\n\n**Think:** {q}"

    if lang == "kk":
        head = f"**{site}** базасы (экипаж **{crew}**, **{total_mods}** модуль): масса **{mass} т**, төзімділік **{surv}%**, энергия **{net:+} кВт**, доза **{rad} мЗв**."
        body = "\n".join(findings) if findings else "- Негізгі жүйелер теңгерімді, сыни қателер жоқ."
        q = "Жоғарыдағы ең үлкен әлсіз тұсты ең аз масса қосып қалай түзетуге болады?" if findings else "Төзімділікті 90%-дан түсірмей, базаның массасын одан әрі азайтуға бола ма?"
        return f"{head}\n{body}\n\n**Ойланып көр:** {q}"

    head = f"Разбор твоей базы на **{site}** (экипаж **{crew} чел.**, **{total_mods}** мод.): масса **{mass} т**, выживаемость **{surv}%**, баланс энергии **{net:+} кВт**, доза **{rad} мЗв**."
    body = "\n".join(findings) if findings else "- Все ключевые параметры в норме: энергии, мест и защиты хватает."
    q = "Какой один модуль даст максимальный выигрыш по главному слабому месту при минимальной добавке к массе?" if findings else "Как думаешь, можно ли ещё сильнее облегчить базу (по формуле Циолковского), сохранив выживаемость ≥ 90%?"
    return f"{head}\n{body}\n\n**Вопрос наставника:** {q}"


@app.post("/api/tutor/chat")
async def tutor_chat(request: TutorChatRequest):
    fallback_actions = _detect_intent_actions(request.message, request.language, request.context)
    api_key = _get_gemini_key()
    if not api_key:
        detail = "GEMINI_API_KEY is not set (or still placeholder) in backend/.env"
        print(f"[QYZYL Tutor] Offline fallback: {detail}", flush=True)
        return {
            "reply": _build_offline_tutor_reply(request),
            "actions": fallback_actions,
            "mode": "offline",
            "model": "local-physics",
            "error_status": None,
            "error_detail": detail,
        }
    if httpx is None:
        detail = "httpx is not installed; run: pip install -r backend/requirements.txt"
        print(f"[QYZYL Tutor] Offline fallback: {detail}", flush=True)
        return {
            "reply": _build_offline_tutor_reply(request),
            "actions": fallback_actions,
            "mode": "offline",
            "model": "local-physics",
            "error_status": None,
            "error_detail": detail,
        }

    model_name = (os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite").strip()
    sys_prompt = _build_tutor_system_prompt(request.language)

    contents = []
    for item in request.history[-8:]:
        contents.append({
            "role": "model" if item.role == "assistant" else "user",
            "parts": [{"text": item.text}],
        })

    ctx_json = json.dumps(request.context, ensure_ascii=False)
    user_payload = (
        f"[STUDENT_CONTEXT_JSON]\n{ctx_json}\n[/STUDENT_CONTEXT_JSON]\n\n"
        f"Student question: {request.message}"
    )
    contents.append({"role": "user", "parts": [{"text": user_payload}]})

    body = {
        "system_instruction": {"parts": [{"text": sys_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.55,
            "maxOutputTokens": 1400,
        },
    }

    def _sanitize(msg: str) -> str:
        return msg.replace(api_key, "***") if api_key else msg

    fallback_models = (
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-flash-lite-latest",
        "gemini-flash-latest",
    )
    models_to_try = [model_name] + [m for m in fallback_models if m != model_name]
    last_status: Optional[int] = None
    last_detail = "Unknown Gemini API error"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=18.0) as client:
            for mdl in models_to_try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent"
                resp = await client.post(url, headers=headers, json=body)
                if resp.status_code != 200:
                    last_status = resp.status_code
                    err_msg = ""
                    try:
                        err_json = resp.json()
                        err_obj = err_json.get("error") if isinstance(err_json, dict) else None
                        if isinstance(err_obj, dict):
                            err_status_txt = err_obj.get("status") or ""
                            err_msg = err_obj.get("message") or json.dumps(err_obj, ensure_ascii=False)
                            if err_status_txt:
                                err_msg = f"{err_status_txt}: {err_msg}"
                        else:
                            err_msg = resp.text[:500]
                    except Exception:
                        err_msg = resp.text[:500]
                    last_detail = _sanitize(f"[{mdl}] {err_msg.strip() or resp.reason_phrase}")
                    print(
                        f"[QYZYL Tutor] Gemini API error (HTTP {last_status}): {last_detail}",
                        flush=True,
                    )
                    if resp.status_code in (404, 429, 503):
                        continue
                    break

                data = resp.json()
                candidates = data.get("candidates") or []
                parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
                text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
                if text:
                    clean_text, parsed_actions = _extract_actions_from_reply(
                        text, request.message, request.language
                    )
                    actions = parsed_actions if parsed_actions else fallback_actions
                    return {
                        "reply": clean_text or text,
                        "actions": actions,
                        "mode": "live",
                        "model": mdl,
                    }

                last_status = resp.status_code
                block_reason = (data.get("promptFeedback") or {}).get("blockReason")
                finish_reason = candidates[0].get("finishReason") if candidates else None
                last_detail = f"[{mdl}] Empty Gemini reply (blockReason={block_reason}, finishReason={finish_reason})"
                print(f"[QYZYL Tutor] {last_detail}", flush=True)
    except Exception as exc:
        last_status = getattr(getattr(exc, "response", None), "status_code", None)
        last_detail = _sanitize(f"{type(exc).__name__}: {exc}")
        print(
            f"[QYZYL Tutor] Gemini request exception (HTTP {last_status}): {last_detail}",
            flush=True,
        )

    print(
        f"[QYZYL Tutor] Falling back to offline mode (HTTP {last_status}): {last_detail}",
        flush=True,
    )
    return {
        "reply": _build_offline_tutor_reply(request),
        "actions": fallback_actions,
        "mode": "offline",
        "model": "local-physics",
        "error_status": last_status,
        "error_detail": last_detail,
    }
