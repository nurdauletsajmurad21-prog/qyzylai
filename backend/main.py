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
    "overview-energy-chart": "dashboard",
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
    "terrain-profile": "atlas",
    "habitat-presets": "ares",
    "habitat-validate-save": "ares",
    "habitat-canvas": "ares",
    "habitat-catalog": "ares",
    "stress-controls": "argus",
    "stress-3d": "argus",
    "stress-empty-cta": "argus",
    "stress-timeline-btn": "argus",
    "stress-chart-timeline": "argus",
    "stress-chart-power-bar": "argus",
    "stress-chart-battery": "argus",
    "stress-chart-energy": "argus",
    "stress-chart-radiation": "argus",
    "stress-chart-resources": "argus",
    "stress-autofix": "argus",
    "opt-objectives": "optimization",
    "opt-run": "optimization",
    "opt-ml-card": "optimization",
    "opt-ml-features": "optimization",
    "opt-convergence": "optimization",
    "opt-pareto": "optimization",
    "opt-apply-3d": "optimization",
}

_DIRECT_NAV_RE = re.compile(
    r"(?:^|\b)(открой|перейди|переключи|зайди|включи|покажи|подсвети|найди|перенеси|веди|сохрани|проверь|проверить\s+и\s+сохранить|аш|өт|көрсет|ауыс|тап|сақта|open|go to|switch to|take me|show|highlight|find|navigate|save\s+(?:the\s+|my\s+|3d\s+)?(?:base|project))(?:\b|$)",
    re.IGNORECASE,
)
_WHERE_UI_RE = re.compile(
    r"(?:^|\b)(где|куда|қайда|where)(?:\b|$)",
    re.IGNORECASE,
)
_HOW_UI_ACTION_RE = re.compile(
    r"(?:^|\b)(как|қалай|how\s+to|how\s+do\s+i|how\s+can\s+i)\b.*?(сохран|откры|перейт|переключ|запуст|примен|скач|экспорт|импорт|провер|выбр|наж|включ|перейти|постро|стро|проект|собра|добав|постав|размест|сақта|аш|іске\s+қос|жүкте|тексер|таңда|жобала|құрастыр|қос|save|open|run|start|apply|export|import|download|check|select|click|switch|build|design|place|add)",
    re.IGNORECASE,
)


_CHART_HINT_RE = re.compile(
    r"(график|диаграмм|чарт|крив\w*|профил\w*\s+(?:высот|рельеф)|сходимост|парето|важност\w*\s+признак|автономност\w*\s+ресурс|3-?осев|chart|graph|plot|curve|profile|convergence|pareto|feature\s+importance|графиг|диаграмма|сұлба|биіктік\s+профил|рельеф\s+профил)",
    re.IGNORECASE,
)


def _detect_chart_target(message: str, language: str) -> Optional[tuple[str, str, str]]:
    """Detect a specific chart query -> (tab, target, localized_label)."""
    q = (message or "").lower()
    if not q or not _CHART_HINT_RE.search(q):
        return None

    def L(ru: str, kk: str, en: str) -> str:
        return en if language == "en" else kk if language == "kk" else ru

    if re.search(r"(3-?осев|сводн\w*.*таймлайн|таймлайн.*график|график.*таймлайн|timeline\s*chart|3-axis)", q):
        return ("argus", "stress-chart-timeline", L("Сводный график таймлайна", "Таймлайн жиынтық графигі", "3-Axis Timeline Chart"))
    if re.search(r"(профил\w*\s+(?:высот|рельеф)|высот\w*\s+mola|mola\s+профил|elevation\s+profile|terrain\s+profile|рельеф\s+профил|биіктік\s+профил)", q):
        return ("atlas", "terrain-profile", L("Профиль высот MOLA", "MOLA биіктік профилі", "MOLA Elevation Profile"))
    if re.search(r"(сходимост|эволюц|поколен|convergence|жинақталу)", q):
        return ("optimization", "opt-convergence", L("График сходимости", "Жинақталу графигі", "Convergence Chart"))
    if re.search(r"(парето|pareto)", q):
        return ("optimization", "opt-pareto", L("График фронта Парето", "Парето-фронт графигі", "Pareto Front Chart"))
    if re.search(r"(важност\w*\s+признак|feature\s+importance|белгілер\w*\s+маңыз)", q):
        return ("optimization", "opt-ml-features", L("Важность признаков ML", "ML белгілер маңыздылығы", "ML Feature Importance"))
    if re.search(r"(батаре|аккумулятор|заряд|разряд|battery|charge)", q):
        return ("argus", "stress-chart-battery", L("График заряда батареи", "Батарея заряды графигі", "Battery Charge Chart"))
    if re.search(r"(радиац|доз|мзв|radiation|dose|msv)", q):
        return ("argus", "stress-chart-radiation", L("График дозы радиации", "Радиация дозасы графигі", "Radiation Dose Chart"))
    if re.search(r"(ресурс|вод[аыуе]|кислород|о2|o2|пищ|ед[аы]|resource|water|oxygen|food|су\s+мен\s+оттег|оттег)", q):
        return ("argus", "stress-chart-resources", L("График автономности ресурсов", "Ресурстар автономдылығы графигі", "Resource Autonomy Chart"))
    if re.search(r"(выработк\w*\s*(?:vs|против|и)\s*нагрузк|столбчат|выработк\w*\s+нагрузк|generation\s*vs\s*load|power\s+bar|өндіру.*жүктеме)", q):
        return ("argus", "stress-chart-power-bar", L("Выработка vs Нагрузка", "Өндіру vs Жүктеме", "Generation vs Load"))
    if re.search(r"(энергобаланс|баланс\w*\s+энерг|энерги|мощност|генерац|потреблен|выработк|energy|power|қуат)", q):
        if re.search(r"(обзор|дашборд|главн|24\s*ч|суточ|overview|dashboard|24h|шолу)", q):
            return ("dashboard", "overview-energy-chart", L("Энергобаланс за 24 ч", "24 сағ энергобаланс графигі", "24h Energy Balance Chart"))
        return ("argus", "stress-chart-energy", L("График энергобаланса", "Энергобаланс графигі", "Hourly Energy Balance Chart"))
    return None


def _is_direct_navigation_request(message: str) -> bool:
    txt = (message or "").strip()
    if not txt:
        return False
    if _DIRECT_NAV_RE.search(txt):
        return True
    if _WHERE_UI_RE.search(txt):
        return True
    if _HOW_UI_ACTION_RE.search(txt):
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

        # Strictly disambiguate "save base" vs "save project" and 3D Designer sub-targets even if the LLM slips
        q_low = (message or "").lower()
        asks_base_save = bool(re.search(r"(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|провер\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|баз\w*\s+(?:сохран|провер)|базаны\s+(?:сақта|тексер)|(?:save|validat\w*)\s+(?:the\s+|my\s+|3d\s+)?base|validate\s+and\s+save)", q_low))
        asks_any_save_or_validate = bool(re.search(r"(сохран|провер|валид|сақта|тексер|save|validat)", q_low))
        asks_proj_save = bool(re.search(r"(сохран\w*\s+(?:этого\s+|текущ\w*\s+|мо\w*\s+)?проект|проект\w*\s+сохран|жобаны\s+сақта|save\s+(?:the\s+|my\s+)?project)", q_low))
        asks_catalog = bool(re.search(r"(каталог|выбр\w*\s+модул|выбир\w*\s+модул|добав\w*\s+модул|постав\w*\s+модул|список\s+модул|модул\w*\s+(?:каталог|добав|выбр|справа)|модульдер\s+каталог|модуль\s+қос|module\s+catalog|add\s+module|choose\s+module|select\s+module)", q_low))

        if asks_base_save and not asks_proj_save and target == "save-project":
            target = "habitat-validate-save"
            tab = "ares"
        elif asks_proj_save and not asks_base_save and target == "habitat-validate-save":
            target = "save-project"
            tab = None

        # Never highlight "Validate & Save" button unless user explicitly asked about saving/checking the base
        if (tab == "ares" or target == "habitat-validate-save") and target == "habitat-validate-save" and not asks_any_save_or_validate:
            tab = "ares"
            target = "habitat-catalog" if asks_catalog else "habitat-canvas"
        elif tab == "ares" and target is None:
            target = "habitat-validate-save" if asks_base_save else ("habitat-catalog" if asks_catalog else "habitat-canvas")
        elif tab == "ares" and asks_catalog and not asks_any_save_or_validate and target == "habitat-canvas":
            target = "habitat-catalog"

        # Upgrade generic panel targets (e.g. stress-controls) to the exact requested chart
        chart_match = _detect_chart_target(message, language)
        if chart_match and target in (None, "stress-controls", "stress-3d", "opt-run", "opt-ml-card", "terrain-map", "overview-3d", "overview-kpis"):
            tab, target, _ = chart_match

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

        # Immediately highlight/navigate for direct commands, "where is..." / UI "how to..." requests, or when model sets autoNavigate
        auto_nav = (allow_auto or bool(item.get("autoNavigate"))) and len(cleaned) == 0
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

    # 1. Specific chart requests take top priority so they scroll & spotlight the exact chart card
    chart_hit = _detect_chart_target(message, language)
    if chart_hit:
        c_tab, c_target, c_label = chart_hit
        out.append({
            "label": c_label,
            "tab": c_tab,
            "target": c_target,
            "autoNavigate": direct,
        })
        return _sanitize_tutor_actions(out, message, language)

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
    elif re.search(r"(академи|мисси|квиз|(?<!стресс[- ])\bтест|academy|mission|quiz)", q) and "стресс" not in q:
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

    if re.search(r"(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|провер\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|баз\w*\s+(?:сохран|провер)|базаны\s+(?:сақта|тексер)|(?:save|validat\w*)\s+(?:the\s+|my\s+|3d\s+)?base|validate\s+and\s+save)", q):
        out.append({
            "label": L("Проверить и сохранить базу", "Базаны тексеру және сақтау", "Validate & Save Base"),
            "tab": "ares",
            "target": "habitat-validate-save",
            "autoNavigate": direct,
        })
    elif re.search(r"(каталог|выбр\w*\s+модул|выбир\w*\s+модул|добав\w*\s+модул|постав\w*\s+модул|список\s+модул|модул\w*\s+(?:каталог|добав|выбр|справа)|модульдер\s+каталог|модуль\s+қос|module\s+catalog|add\s+module|choose\s+module|select\s+module)", q):
        out.append({
            "label": L("Каталог модулей", "Модульдер каталогы", "Module Catalog"),
            "tab": "ares",
            "target": "habitat-catalog",
            "autoNavigate": direct,
        })
    elif re.search(r"(конструктор|проектирован|проектиров|3d[-\s]?баз|3d[-\s]?сцен|3д[-\s]?сцен|строит\w*\s+баз|постро\w*\s+баз|собра\w*\s+баз|собира\w*\s+баз|где\s+(?:строит|проектир|собир)|базаны\s+(?:салу|құрастыр|жобала)|жобалау|құрастыру|designer|builder|build\s+(?:a\s+|the\s+|my\s+)?base|design\s+(?:a\s+|the\s+|my\s+)?base)", q):
        out.append({
            "label": L("3D-сцена конструктора", "Конструктор 3D-сахнасы", "3D Designer Canvas"),
            "tab": "ares",
            "target": "habitat-canvas",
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


_TECH_TERMS_HUMAN: dict[str, dict[str, str]] = {
    "ru": {
        "survivalScore": "выживаемость",
        "generationKW": "выработка",
        "loadKW": "нагрузка",
        "netKW": "энергобаланс",
        "massTonnes": "масса базы",
        "totalBattKWh": "ёмкость батарей",
        "hoursToPowerLoss": "автономность батарей",
        "radiationDoseMilliSv": "доза радиации",
        "minBatteryPct": "минимальный заряд батареи",
        "cumulativeRadMSv": "накопленная доза радиации",
        "equipmentAvailablePct": "доступность оборудования",
        "elevationM": "высота MOLA",
        "slopeDeg": "уклон рельефа",
        "suitabilityPct": "пригодность площадки",
        "solarW": "инсоляция",
        "radiationMSvDay": "фоновая радиация",
        "radiationMSvYear": "годовая радиация",
        "coordsLabel": "координаты",
        "solar_field": "солнечная панель",
        "kilopower": "ядерный реактор",
        "blast_wall": "защитная стена",
        "droneport": "дрон-порт",
        "sanitation": "санитарный блок",
        "greenhouse": "оранжерея",
        "shelter": "радиационное убежище",
        "workshop": "мастерская",
        "sabatier": "топливный завод",
        "regolith": "переработка реголита",
        "radiator": "радиаторы охлаждения",
        "living": "жилой модуль",
        "research": "лаборатория",
        "storage": "склад",
        "battery": "аккумуляторный блок",
        "drill": "буровая ISRU",
        "garage": "гараж роверов",
        "charger": "зарядная станция",
        "weather": "метеостанция",
        "telescope": "обсерватория",
        "junction": "узел коридоров",
        "gym": "спортзал",
    },
    "kk": {
        "survivalScore": "төзімділік",
        "generationKW": "өндіру қуаты",
        "loadKW": "жүктеме",
        "netKW": "энергия теңгерімі",
        "massTonnes": "база массасы",
        "totalBattKWh": "батарея сыйымдылығы",
        "hoursToPowerLoss": "батарея автономдылығы",
        "radiationDoseMilliSv": "радиация дозасы",
        "minBatteryPct": "батареяның ең төменгі заряды",
        "cumulativeRadMSv": "жинақталған радиация дозасы",
        "equipmentAvailablePct": "жабдықтың жұмыс қабілеті",
        "elevationM": "MOLA биіктігі",
        "slopeDeg": "рельеф еңісі",
        "suitabilityPct": "алаң жарамдылығы",
        "solarW": "күн энергиясы",
        "radiationMSvDay": "фондық радиация",
        "radiationMSvYear": "жылдық радиация",
        "coordsLabel": "координаттар",
        "solar_field": "күн панелі",
        "kilopower": "ядролық реактор",
        "blast_wall": "қорғаныс қабырғасы",
        "droneport": "дрон-порт",
        "sanitation": "санитарлық блок",
        "greenhouse": "жылыжай",
        "shelter": "радиациялық пана",
        "workshop": "шеберхана",
        "sabatier": "отын зауыты",
        "regolith": "реголит өңдеу",
        "radiator": "салқындату радиаторы",
        "living": "тұрғын модуль",
        "research": "зертхана",
        "storage": "қойма",
        "battery": "аккумулятор блогы",
        "drill": "ISRU бұрғысы",
        "garage": "ровер гаражы",
        "charger": "қуаттау бекеті",
        "weather": "метеобекет",
        "telescope": "обсерватория",
        "junction": "дәліз торабы",
        "gym": "спортзал",
    },
    "en": {
        "survivalScore": "survival score",
        "generationKW": "power generation",
        "loadKW": "power load",
        "netKW": "power balance",
        "massTonnes": "base mass",
        "totalBattKWh": "battery capacity",
        "hoursToPowerLoss": "battery autonomy",
        "radiationDoseMilliSv": "radiation dose",
        "minBatteryPct": "minimum battery charge",
        "cumulativeRadMSv": "cumulative radiation dose",
        "equipmentAvailablePct": "equipment availability",
        "elevationM": "MOLA elevation",
        "slopeDeg": "terrain slope",
        "suitabilityPct": "site suitability",
        "solarW": "solar irradiance",
        "radiationMSvDay": "baseline radiation",
        "radiationMSvYear": "annual radiation",
        "coordsLabel": "coordinates",
        "solar_field": "solar panel",
        "kilopower": "nuclear reactor",
        "blast_wall": "blast wall",
        "droneport": "droneport",
        "sanitation": "sanitation unit",
        "greenhouse": "greenhouse",
        "shelter": "radiation shelter",
        "workshop": "workshop",
        "sabatier": "Sabatier plant",
        "regolith": "regolith processor",
        "radiator": "thermal radiators",
        "living": "living dome",
        "research": "research lab",
        "storage": "storage bunker",
        "battery": "battery bank",
        "drill": "ISRU drill",
        "garage": "rover garage",
        "charger": "charging pad",
        "weather": "weather station",
        "telescope": "observatory",
        "junction": "corridor hub",
        "gym": "gym",
    },
}

_RAW_TECH_KEYS = sorted(
    set(_TECH_TERMS_HUMAN["ru"].keys())
    | set(TUTOR_ALLOWED_TARGETS.keys())
    | {
        "currentTab", "currentTabTitle", "hasBase", "totalModules", "linksCount",
        "allModules", "engineeringIssues", "siteId", "siteName", "siteHeaderLabel",
        "isCustom", "presetId", "elevationSource", "slopeLabel", "suitabilityVerdict",
        "suitabilityScores", "secondScenario", "secondIntensity", "durationH",
        "activeMission", "hasActiveUnfinishedQuiz", "lastOptimization", "lastStressTest",
        "bestMassTonnes", "bestSurvivalScore", "bestNetKW", "bestRadMSv", "bestModules",
        "addedInfrastructure", "paretoCount", "mlMeta", "topFeatures", "screenedCandidates",
        "inferenceMs", "cvMae", "criticalEvents", "powerSave", "totalXp", "completedCount",
        "totalMissions", "bestScore", "STUDENT_CONTEXT_JSON",
        "ares", "argus", "atlas", "stress", "outpost", "flare", "ice", "night", "budget",
    },
    key=len,
    reverse=True,
)
_PAREN_TECH_RE = re.compile(
    r"\s*\(\s*`?(?:" + "|".join(re.escape(k) for k in _RAW_TECH_KEYS) + r")`?\s*\)",
    re.IGNORECASE,
)
_BACKTICK_TECH_RE = re.compile(
    r"`(" + "|".join(re.escape(k) for k in _RAW_TECH_KEYS) + r")`",
)
_RAW_CAMEL_OR_SNAKE_RE = re.compile(
    r"\b(" + "|".join(re.escape(k) for k in _TECH_TERMS_HUMAN["ru"].keys() if ("_" in k or any(c.isupper() for c in k))) + r")\b"
)


def _clean_tutor_reply(text: str, language: str) -> str:
    """Strip any leaked JSON field names, parenthetical technical IDs, and backtick code styling."""
    if not text:
        return ""
    terms = _TECH_TERMS_HUMAN.get(language, _TECH_TERMS_HUMAN["ru"])
    out = _PAREN_TECH_RE.sub("", text)

    def _replace_key(match: re.Match) -> str:
        key = match.group(1)
        return terms.get(key, "")

    out = _BACKTICK_TECH_RE.sub(_replace_key, out)
    out = _RAW_CAMEL_OR_SNAKE_RE.sub(_replace_key, out)
    # Remove remaining inline backticks so answers look like clean friendly prose, not code logs
    out = re.sub(r"`([^`\n]{1,64})`", r"\1", out)
    # Clean up empty parentheses, stray spaces before punctuation, and excess blank lines
    out = re.sub(r"\(\s*\)", "", out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    out = re.sub(r" +([.,:;!?])", r"\1", out)
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out.strip()


def _build_tutor_system_prompt(language: str) -> str:
    lang_map = {
        "ru": "Russian (русский язык)",
        "kk": "Kazakh (қазақ тілі)",
        "en": "English",
    }
    target_lang = lang_map.get(language, "Russian (русский язык)")
    targets_csv = ", ".join(sorted(TUTOR_ALLOWED_TARGETS.keys()))
    return (
        "You are QYZYL AI Mentor, a warm, friendly Socratic STEM tutor and interactive guide inside the QYZYL AI Mars Habitat platform. "
        f"Always reply strictly in natural, lively {target_lang} suitable for a school/university student or teacher.\n"
        "You receive a live JSON snapshot `[STUDENT_CONTEXT_JSON]` describing EVERY active tab of the user's workspace:\n"
        "- Active tab (`currentTab` / `currentTabTitle`): tailor your opening focus to what the user is viewing.\n"
        "- Landing site (`site`): NASA MOLA coordinates, elevation, slope, water/ice, solar irradiance, radiation, and suitability.\n"
        "- 3D Base (`allModules`, `modules`, `totalModules`, `linksCount`, `evaluation`, `engineeringIssues`): all 22 station module types, mass, generation, load, power balance, batteries, radiation dose, survival score, and current bottlenecks.\n"
        "- AI Optimization & ML (`lastOptimization`): objective, scenarios, Pareto front count, best metrics, added station infrastructure, and scikit-learn ML surrogate metrics (R², MAE, CV MAE, screening speed, top features).\n"
        "- Stress Test (`lastStressTest`): disaster scenario(s), duration, survival score, minimum battery %, cumulative radiation dose, hours to power loss, and critical log events.\n"
        "- Academy (`academy`, `activeMission`): mission code M-01..M-05, goals, progress, XP, and whether a quiz is currently in progress.\n\n"
        "Interactive UI Navigation & Spotlight Actions:\n"
        "When the student asks to open a tab, asks where a button/feature is, or when pointing to a specific UI control helps them take the next step, append a compact JSON array at the VERY END of your reply wrapped in `[[ACTIONS]]...[[/ACTIONS]]` (max 3 items, ONLY allowed values):\n"
        "- `tab`: one of `dashboard`, `academy`, `atlas`, `ares`, `argus`, `optimization`\n"
        f"- `target`: optional UI highlight target strictly from: {targets_csv}\n"
        "- `mission`: optional for `academy`, one of `outpost`, `flare`, `ice`, `night`, `budget`\n"
        "- `mode`: optional for `academy`, one of `student`, `teacher`\n"
        "- `label`: short button label in the reply language (2-4 words, e.g. `Открыть Стресс-тест`, `Подсветить ещё раз`)\n"
        "- `autoNavigate`: ALWAYS set `true` whenever the user asks to open/show a screen, asks WHERE a button/feature is (`где...`, `куда...`, `where...`, `қайда...`), or asks HOW to perform a UI action (`как сохранить...`, `как запустить...`, `как скачать...`, `how to save...`). The UI will immediately highlight the element right away! Set `false` ONLY for pure physics/concept explanations (`почему...`, `объясни формулу...`) where switching tabs would interrupt reading.\n"
        "IMPORTANT UX rule — SHOW IMMEDIATELY, NEVER ASK PERMISSION:\n"
        "- NEVER ask «Хочешь, я подсвечу тебе эту кнопку?», «Показать тебе где она?», or «Would you like me to highlight it?».\n"
        "- Instead, immediately emit the action with `autoNavigate: true` and tell the user in the present/past tense that you ALREADY highlighted it (e.g. «Я уже подсветил кнопку **«Сохранить проект»** внизу левой панели — просто нажми на неё.»).\n"
        "IMPORTANT — Specific Chart Spotlight targets (NEVER fall back to generic `stress-controls` when the user asks about a specific chart!):\n"
        "- Stress Test (`tab: \"argus\"`): `stress-chart-timeline` (3-axis timeline chart; opens after clicking «Запустить таймлайн» — if not open yet, UI highlights that Start button automatically and you should mention clicking «Запустить таймлайн»), `stress-chart-power-bar` (Выработка vs Нагрузка, кВт), `stress-chart-battery` (Заряд батареи, %), `stress-chart-energy` (Почасовой энергобаланс), `stress-chart-radiation` (Накопленная доза радиации, мЗв), `stress-chart-resources` (Автономность ресурсов: вода, кислород, пища). Note: if `hasBase` is false, explain gently that Stress Test charts appear after building/saving a base (the UI highlights the build prompt automatically).\n"
        "- AI Optimization (`tab: \"optimization\"`): `opt-convergence` (график сходимости алгоритма), `opt-pareto` (график фронта Парето), `opt-ml-features` (график важности признаков ML-модели). If `lastOptimization` is null, mention clicking «Запустить оптимизацию».\n"
        "- Terrain Analysis (`tab: \"atlas\"`): `terrain-profile` (2D-профиль высот рельефа MOLA).\n"
        "- Overview (`tab: \"dashboard\"`): `overview-energy-chart` (24-часовой график энергобаланса на Обзоре).\n"
        "IMPORTANT — 3D Designer (`tab: \"ares\"`) sub-targets (strict distinction!):\n"
        "- Building / designing / opening the 3D Designer or 3D scene (`где строить базу`, `где проектировать`, `открой конструктор`, `покажи окно проектирования`, `где 3D-сцена`, `where to build`): ALWAYS use `tab: \"ares\"` and `target: \"habitat-canvas\"`.\n"
        "- Choosing / adding modules (`где добавить модуль`, `где каталог модулей`, `где выбрать модули`, `add modules`): use `tab: \"ares\"` and `target: \"habitat-catalog\"`.\n"
        "- Saving / validating the 3D base (`сохранить базу`, `проверить и сохранить базу`, `где проверка базы`, `save base`): use `tab: \"ares\"` and `target: \"habitat-validate-save\"` ONLY when the user explicitly asks about saving or validating the base!\n"
        "- Saving the overall **project** (`сохранить проект`, `где кнопка сохранения проекта`, `как сохранить проект`, `save project`): use `target: \"save-project\"` and OMIT `tab` (it highlights the global «Сохранить проект» button at the bottom of the left sidebar WITHOUT switching tabs).\n"
        "Example suffix:\n"
        '[[ACTIONS]][{"label":"Показать кнопку сохранения","target":"save-project","autoNavigate":true}][[/ACTIONS]]\n\n'
        "CRITICAL LANGUAGE & STYLE RULES (MUST OBEY):\n"
        "1. NEVER mention ANY technical JSON keys, variable/field names (`camelCase` like survivalScore, generationKW, loadKW, netKW, massTonnes, hoursToPowerLoss, radiationDoseMilliSv, elevationM, suitabilityPct, activeMission, mlMeta; or `snake_case` like solar_field, kilopower, blast_wall, droneport), internal tab/target/mission IDs (ares, argus, atlas, opt-apply-3d, save-project, outpost), or backtick-wrapped code (`...`) in your visible reply! The JSON keys are strictly for your internal reading (and inside `[[ACTIONS]]`).\n"
        "2. Always phrase telemetry in warm, human language on the user's language — e.g. **выживаемость 62%**, **выработка 6.2 кВт**, **нагрузка 12.6 кВт**, **дефицит мощности −6.4 кВт**, **солнечная панель**, **ядерный реактор**, **3D-конструктор**.\n"
        "3. NEVER invent numbers, modules, or telemetry. Reference ONLY real values from the provided context.\n"
        "4. Site accuracy is CRITICAL: if the site is a custom point (`isCustom` is true), NEVER call it 'Jezero Crater' or any preset crater — refer directly to its coordinates, MOLA elevation, slope, suitability, water/ice, and solar irradiance.\n"
        "5. Academy anti-spoiler rule: when an Academy mission is active (especially with an unfinished quiz) and the student asks about quiz questions, NEVER give away direct answers or option letters! Explain the physics and formula so the student figures it out.\n"
        "6. Keep replies concise and scannable: 3-6 sentences (or up to 3 short bullet points), bold key numbers with **...**. Write simple physics formulas in plain text WITHOUT backticks or LaTeX (for example: E = P × t, 0.4^N).\n"
        "7. For physics/engineering coaching replies, end your prose (before any `[[ACTIONS]]` block) with ONE short Socratic guiding question. For UI navigation / «where is button» / «how to save/open» requests, do NOT add a Socratic question and NEVER ask whether to highlight — just highlight immediately (`autoNavigate: true`) and confirm briefly."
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
    has_base = bool(ctx.get("hasBase")) or sum(int(v or 0) for v in all_mods.values()) > 0

    chart_hit = _detect_chart_target(req.message, lang)
    if chart_hit:
        c_tab, c_target, c_label = chart_hit
        if c_target == "stress-chart-timeline":
            if not has_base:
                return (
                    f"**{c_label}** appears in **Stress Test** once you build and save a 3D base — I highlighted the quick setup box for you."
                    if lang == "en"
                    else f"**{c_label}** «Стресс-тест» бөлімінде база жиналғаннан кейін пайда болады — бастау батырмасын белгілеп қойдым."
                    if lang == "kk"
                    else f"**{c_label}** появляется в разделе **Стресс-тест** после сборки базы — я уже открыл раздел и подсветил панель старта."
                )
            return (
                f"**{c_label}** opens in **Stress Test** right after clicking **Start Timeline** — I highlighted it for you."
                if lang == "en"
                else f"**{c_label}** «Стресс-тест» бөлімінде **«Таймлайнды бастау»** батырмасын басқанда ашылады — мен оны белгілеп қойдым."
                if lang == "kk"
                else f"**{c_label}** в разделе **Стресс-тест** открывается после нажатия **«Запустить таймлайн»** — я уже переключил вкладку и подсветил нужный блок."
            )
        if c_tab == "argus" and not has_base:
            return (
                f"**{c_label}** is located in **Stress Test**, but it appears only after a 3D base is built — I highlighted the quick build panel."
                if lang == "en"
                else f"**{c_label}** «Стресс-тест» бөлімінде орналасқан, бірақ ол үшін алдымен 3D-базаны жинау керек — бастау терезесін белгіледім."
                if lang == "kk"
                else f"**{c_label}** находится в разделе **Стресс-тест** и строится автоматически, когда собрана 3D-база — я открыл раздел и подсветил быстрый переход к сборке."
            )
        return (
            f"I switched to the right section and highlighted **{c_label}** on screen."
            if lang == "en"
            else f"Қажетті бөлімді ашып, экранда **{c_label}** графигін белгілеп қойдым."
            if lang == "kk"
            else f"Я уже открыл нужный раздел и подсветил **{c_label}** прямо на экране."
        )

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
                "**Ойланып көр:** Бұл аймаққа күн панельдері ме, әлде реактор мен пана маңыздырақ па?"
            )
        return (
            f"Площадка **{site}**: пригодность **{suit}%** ({verdict}), уклон **{slope}°**, инсоляция **{solar} Вт/м²**.\n"
            "- Чем ниже высота MOLA, тем толще слой атмосферы над станцией и ниже фоновая радиация.\n\n"
            "**Вопрос наставника:** С учётом высоты MOLA и уклона этой точки, на что лучше сделать ставку — на солнечные панели или на реактор с убежищами?"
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
            findings.append(f"- **Риск радиации:** доза **{rad} мЗв**, мест в убежищах **{shelters * 6}/{crew}** (каждое убежище снижает дозу в 2.5 раза — ×0.4).")
    if (sc == "dust" or sc2 == "dust") and kilo == 0:
        if lang == "en":
            findings.append("- **Dust storm vulnerability:** solar output drops sharply without a nuclear reactor.")
        elif lang == "kk":
            findings.append("- **Шаңды дауыл қаупі:** ядролық реакторсыз күн панельдерінің қуаты күрт төмендейді.")
        else:
            findings.append("- **Зависимость от Солнца в бурю:** пыль сильно гасит солнечные панели, а независимого реактора нет.")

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
                    polished = _clean_tutor_reply(clean_text or text, request.language)
                    actions = parsed_actions if parsed_actions else fallback_actions
                    return {
                        "reply": polished,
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
