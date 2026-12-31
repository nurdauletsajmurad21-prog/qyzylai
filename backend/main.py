"""AresPlan AI FastAPI backend.

Provides:
- GET  /api/health         -> Backend status
- GET  /api/sites          -> NASA / USGS / MOLA reference data for 4 Mars landing sites
- POST /api/simulate       -> Legacy simulation endpoint
- POST /api/simulate-base  -> Full 3D-base simulation (power, battery, crew capacity, survival score)
- POST /api/optimize       -> Multi-objective evolutionary (genetic) base optimizer
- POST /api/resources      -> Resource consumption estimate
- POST /api/ml/train-demo  -> Train RandomForest demo model
- POST /api/ml/predict     -> Predict with trained RandomForest model
"""
from __future__ import annotations

import math
import random
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.models import simulate, resource_estimate
from ml.pipeline import train_demo, predict_demo

app = FastAPI(
    title="AresPlan AI API",
    version="0.2.0",
    description="Unified FastAPI backend for AresPlan AI Mars habitat designer, stress testing, and evolutionary optimization.",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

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


class BaseSimRequest(BaseModel):
    crew: int = Field(12, ge=1, le=100)
    modules: BaseModules
    scenario: Literal["dust", "radiation", "temperature", "power", "equipment"] = "dust"
    second_scenario: Optional[str] = ""
    intensity: float = Field(0.65, ge=0, le=1)
    duration_h: int = Field(18, ge=1, le=720)
    power_save: bool = False
    site_id: Optional[str] = "jezero"


class OptimizeRequest(BaseModel):
    crew: int = Field(12, ge=2, le=60)
    objective: Literal["balanced", "mass", "safety"] = "balanced"
    scenario: Literal["dust", "radiation", "temperature", "power", "equipment"] = "dust"
    duration_h: int = Field(24, ge=1, le=168)
    generations: int = Field(35, ge=10, le=120)
    population: int = Field(40, ge=16, le=120)


class ResourceRequest(BaseModel):
    crew: int = Field(12, ge=1, le=1000)
    duration_days: int = Field(500, ge=1, le=10000)
    water_l_person_day: float = Field(25, ge=0)
    oxygen_kg_person_day: float = Field(0.84, ge=0)
    food_kg_person_day: float = Field(1.8, ge=0)
    reserve_fraction: float = Field(0.2, ge=0, le=5)


class TrainRequest(BaseModel):
    samples: int = Field(1500, ge=300, le=20000)


class PredictRequest(BaseModel):
    crew: int = Field(..., ge=1, le=100)
    panels: int = Field(..., ge=0, le=100)
    shielding_m: float = Field(..., ge=0, le=20)
    storm_intensity: float = Field(..., ge=0, le=1)
    battery_kwh: float = Field(..., ge=0)


def _eval_base(req: BaseSimRequest) -> dict:
    m = req.modules
    sc = req.scenario
    sc2 = req.second_scenario or ""
    k = req.intensity
    dur = req.duration_h
    site = MARS_SITES.get(req.site_id or "jezero", MARS_SITES["jezero"])

    is_dust = sc == "dust" or sc2 == "dust"
    is_rad = sc == "radiation" or sc2 == "radiation"
    is_temp = sc == "temperature" or sc2 == "temperature"
    is_power = sc == "power" or sc2 == "power"
    is_equip = sc == "equipment" or sc2 == "equipment"

    solar_factor = max(0.15, 1.0 - 0.8 * k) if is_dust else 1.0
    power_factor = max(0.2, 1.0 - 0.65 * k) if is_power else 1.0
    equip_factor = max(0.45, 1.0 - 0.45 * k) if is_equip else 1.0

    gen_kw = round(m.solar_field * 12.0 * solar_factor * power_factor + m.kilopower * 10.0 * equip_factor, 1)
    base_load = req.crew * 0.95 + m.living * 2.2
    crit_load = m.greenhouse * 1.8 + m.sanitation * 1.2 + (4.5 * k if is_temp else 0.0)
    non_crit = m.workshop * 1.5
    load_kw = round(base_load + crit_load + (0.0 if req.power_save else non_crit), 1)
    net_kw = round(gen_kw - load_kw, 1)

    total_batt = 120 + m.battery * 100
    hours_to_loss = round(total_batt / abs(net_kw), 1) if net_kw < 0 else None

    rad_msv = site["radiation_msv_day"] * (dur / 24.0) * (3.5 if is_rad else 1.0)
    if m.shelter > 0:
        rad_msv *= math.pow(0.4, m.shelter)
    rad_msv = round(rad_msv, 3)

    living_cap = m.living * 6
    san_cap = m.sanitation * 10
    shelter_cap = m.shelter * 8

    score = 100
    issues = []
    if req.crew > living_cap:
        need = math.ceil((req.crew - living_cap) / 6)
        issues.append(f"Нехватка жилых мест: {living_cap}/{req.crew} чел. (нужно ещё {need} × Жилой модуль).")
        score -= min(20, need * 10)
    if net_kw < 0:
        issues.append(f"Дефицит мощности {abs(net_kw):.1f} кВт; автономность аккумулятора {hours_to_loss:.1f} ч.")
        score -= round(min(1.0, abs(net_kw) / max(1.0, load_kw)) * 45)
        if hours_to_loss is not None and hours_to_loss < dur:
            score -= 25
    if is_rad and m.shelter == 0:
        issues.append("Высокий риск радиации: отсутствует радиационное убежище.")
        score -= 20
    if is_dust and m.kilopower == 0:
        issues.append("Во время пылевой бури нет независимого источника энергии (Kilopower).")
        score -= 15
    if m.sanitation > 0 and req.crew > san_cap:
        issues.append(f"Перегрузка санитарного блока: {san_cap}/{req.crew} чел.")
        score -= 8
    if m.greenhouse == 0 and m.sanitation == 0:
        score -= 10
    if is_rad and m.shelter > 0 and req.crew > shelter_cap:
        issues.append(f"Нехватка мест в радиац. убежище: {shelter_cap}/{req.crew} чел.")
        score -= 10

    score = max(0, min(100, score))
    mass_t = round(
        m.living * 14.0
        + m.solar_field * 2.5
        + m.kilopower * 4.8
        + m.battery * 3.2
        + m.shelter * 9.0
        + m.sanitation * 4.5
        + m.greenhouse * 7.5
        + m.workshop * 5.0,
        1,
    )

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


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "unified", "version": "0.2.0", "optimizer": "evolutionary-genetic"}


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
    """Multi-objective evolutionary (genetic) algorithm over habitat module counts."""
    rng = random.Random(42)
    min_living = max(1, math.ceil(request.crew / 6))

    def random_gene():
        return BaseModules(
            living=rng.randint(min_living, min_living + 2),
            solar_field=rng.randint(1, 5),
            kilopower=rng.randint(0, 4),
            battery=rng.randint(0, 5),
            shelter=rng.randint(0, 2),
            sanitation=rng.randint(1, 2),
            greenhouse=rng.randint(0, 2),
            workshop=rng.randint(0, 1),
        )

    def fitness(gene: BaseModules) -> tuple[float, dict]:
        sim = _eval_base(
            BaseSimRequest(
                crew=request.crew,
                modules=gene,
                scenario=request.scenario,
                intensity=0.7,
                duration_h=request.duration_h,
            )
        )
        score = sim["survivalScore"]
        mass = sim["massTonnes"]
        rad = sim["radiationDoseMilliSv"]
        if request.objective == "mass":
            fit = score * 1.1 - mass * 1.6 - rad * 10.0
        elif request.objective == "safety":
            fit = score * 2.2 - mass * 0.2 - rad * 40.0
        else:  # balanced
            fit = score * 1.6 - mass * 0.7 - rad * 20.0
        return fit, sim

    pop = [random_gene() for _ in range(request.population)]
    best_gene = pop[0]
    best_fit, best_sim = fitness(best_gene)

    for _ in range(request.generations):
        scored = sorted([(fitness(g), g) for g in pop], key=lambda x: x[0][0], reverse=True)
        if scored[0][0][0] > best_fit:
            best_fit, best_sim = scored[0][0]
            best_gene = scored[0][1]
        elites = [g for _, g in scored[: max(4, request.population // 5)]]
        next_pop = list(elites)
        while len(next_pop) < request.population:
            p1, p2 = rng.sample(elites, 2)
            d1, d2 = p1.model_dump(), p2.model_dump()
            child = {k: (d1[k] if rng.random() < 0.5 else d2[k]) for k in d1}
            # Mutation
            mut_k = rng.choice(list(child.keys()))
            delta = rng.choice([-1, 1])
            child[mut_k] = max(min_living if mut_k == "living" else 0, min(8, child[mut_k] + delta))
            next_pop.append(BaseModules(**child))
        pop = next_pop

    return {
        "algorithm": "evolutionary-genetic",
        "generations": request.generations,
        "population": request.population,
        "objective": request.objective,
        "best_modules": best_gene.model_dump(),
        "evaluation": best_sim,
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
