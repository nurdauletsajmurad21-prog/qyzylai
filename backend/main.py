"""QYZYL AI FastAPI backend.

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

import json
import math
import os
import random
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

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.models import simulate, resource_estimate
from ml.pipeline import train_demo, predict_demo

app = FastAPI(
    title="QYZYL AI API",
    version="0.3.0",
    description="Unified FastAPI backend for QYZYL AI Mars habitat designer, stress testing, and evolutionary optimization.",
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
    m = req.modules
    sc = req.scenario
    sc2 = req.second_scenario if (req.second_scenario and req.second_scenario != sc) else ""
    k1 = req.intensity
    k2 = req.second_intensity if req.second_intensity is not None else k1
    dur = req.duration_h
    site = MARS_SITES.get(req.site_id or "jezero", MARS_SITES["jezero"])

    def k_for(name: str) -> float:
        if sc == name:
            return k1
        if sc2 == name:
            return k2
        return 0.0

    k_dust = k_for("dust")
    k_rad = k_for("radiation")
    k_temp = k_for("temperature")
    k_power = k_for("power")
    k_equip = k_for("equipment")

    solar_factor = max(0.15, 1.0 - 0.8 * k_dust) if k_dust > 0 else 1.0
    power_factor = max(0.2, 1.0 - 0.65 * k_power) if k_power > 0 else 1.0
    equip_factor = max(0.45, 1.0 - 0.45 * k_equip) if k_equip > 0 else 1.0

    gen_kw = round(m.solar_field * 12.0 * solar_factor * power_factor + m.kilopower * 10.0 * equip_factor, 1)
    base_load = req.crew * 0.95 + m.living * 2.2
    crit_load = m.greenhouse * 1.8 + m.sanitation * 1.2 + m.drill * 3.5 + (4.5 * k_temp if k_temp > 0 else 0.0)
    non_crit = m.workshop * 1.5
    load_kw = round(base_load + crit_load + (0.0 if req.power_save else non_crit), 1)
    net_kw = round(gen_kw - load_kw, 1)

    total_batt = 120 + m.battery * 100
    hours_to_loss = round(total_batt / abs(net_kw), 1) if net_kw < 0 else None

    rad_mult = round(1.0 + (2.5 / 0.7) * k_rad, 2) if k_rad > 0 else 1.0
    rad_msv = site["radiation_msv_day"] * (dur / 24.0) * rad_mult
    if m.shelter > 0:
        rad_msv *= math.pow(0.4, m.shelter)
    rad_msv = round(rad_msv, 3)

    living_cap = m.living * 6
    san_cap = m.sanitation * 10
    shelter_cap = m.shelter * 6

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
    if k_rad > 0 and m.shelter == 0:
        issues.append("Высокий риск радиации: отсутствует радиационное убежище.")
        score -= round(20 * min(1.0, k_rad / 0.5))
    if k_dust > 0 and m.kilopower == 0:
        issues.append("Во время пылевой бури нет независимого источника энергии (ядерный реактор).")
        score -= round(15 * min(1.0, k_dust / 0.5))
    if m.sanitation > 0 and req.crew > san_cap:
        issues.append(f"Перегрузка санитарного блока: {san_cap}/{req.crew} чел.")
        score -= 8
    if m.greenhouse == 0 and m.sanitation == 0 and m.drill == 0:
        score -= 10
    if k_rad > 0 and m.shelter > 0 and req.crew > shelter_cap:
        issues.append(f"Нехватка мест в радиац. убежище: {shelter_cap}/{req.crew} чел.")
        score -= round(10 * min(1.0, k_rad / 0.5))

    score = max(0, min(100, score))
    mass_t = round(
        m.living * 14.0
        + m.solar_field * 2.5
        + m.kilopower * 4.8
        + m.battery * 3.2
        + m.shelter * 9.0
        + m.sanitation * 4.5
        + m.greenhouse * 7.5
        + m.workshop * 5.0
        + m.drill * 5.5,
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
    return {
        "status": "ok",
        "mode": "unified",
        "version": "0.3.0",
        "optimizer": "evolutionary-genetic",
        "tutor_live": bool(_get_gemini_key() and httpx is not None),
    }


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
    second_sc = request.second_scenario if (request.second_scenario and request.second_scenario != request.scenario) else ""
    max_bound = max(8, min_living + 4)

    def random_gene():
        return BaseModules(
            living=rng.randint(min_living, min_living + 2),
            solar_field=rng.randint(0, max(5, min_living + 2)),
            kilopower=rng.randint(0, max(4, min_living + 1)),
            battery=rng.randint(0, 5),
            shelter=rng.randint(0, max(2, min_living + 1)),
            sanitation=rng.randint(0, max(2, math.ceil(request.crew / 10))),
            greenhouse=rng.randint(0, 2),
            workshop=rng.randint(0, 1),
            drill=rng.randint(0, 1),
        )

    def fitness(gene: BaseModules) -> tuple[float, dict]:
        sim = _eval_base(
            BaseSimRequest(
                crew=request.crew,
                modules=gene,
                scenario=request.scenario,
                second_scenario=second_sc,
                intensity=request.intensity,
                second_intensity=request.second_intensity,
                duration_h=request.duration_h,
                site_id=request.site_id,
            )
        )
        score = sim["survivalScore"]
        mass = sim["massTonnes"]
        rad = sim["radiationDoseMilliSv"]
        if request.objective == "mass":
            penalty = max(0, 85 - score) * 3.5
            fit = score * 1.2 - mass * 1.8 - rad * 10.0 - penalty
        elif request.objective == "safety":
            fit = score * 2.5 - mass * 0.15 - rad * 45.0
        else:  # balanced
            fit = score * 1.8 - mass * 0.75 - rad * 22.0
        return fit, sim

    pop = [random_gene() for _ in range(request.population)]
    best_gene = pop[0]
    best_fit, best_sim = fitness(best_gene)
    history = []
    archive: dict[tuple, dict] = {}

    for gen in range(1, request.generations + 1):
        scored = []
        for g in pop:
            fit, sim = fitness(g)
            scored.append(((fit, sim), g))
            key = tuple(g.model_dump().values())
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
        elites = [g for _, g in scored[: max(4, request.population // 5)]]
        next_pop = list(elites)
        while len(next_pop) < request.population:
            p1, p2 = rng.sample(elites, 2)
            d1, d2 = p1.model_dump(), p2.model_dump()
            child = {k: (d1[k] if rng.random() < 0.5 else d2[k]) for k in d1}
            mut_k = rng.choice(list(child.keys()))
            delta = rng.choice([-1, 1])
            child[mut_k] = max(min_living if mut_k == "living" else 0, min(max_bound, child[mut_k] + delta))
            next_pop.append(BaseModules(**child))
        pop = next_pop

    all_pts = list(archive.values())
    all_pts.sort(key=lambda p: (p["massTonnes"], -p["survivalScore"], p["radiationDoseMilliSv"], -p["netKW"]))
    pareto = []
    max_surv = -1
    for pt in all_pts:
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

    step = max(1, len(all_pts) // 60)
    candidates = all_pts[::step][:60]

    return {
        "algorithm": "evolutionary-genetic",
        "engine": "fastapi-genetic",
        "generations": request.generations,
        "population": request.population,
        "objective": request.objective,
        "best_modules": best_gene.model_dump(),
        "evaluation": best_sim,
        "history": history,
        "pareto": pareto,
        "candidates": candidates,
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


def _build_tutor_system_prompt(language: str) -> str:
    lang_map = {
        "ru": "Russian (русский язык)",
        "kk": "Kazakh (қазақ тілі)",
        "en": "English",
    }
    target_lang = lang_map.get(language, "Russian (русский язык)")
    return (
        "You are QYZYL AI Mentor, a friendly Socratic STEM tutor for students designing a Mars habitat. "
        f"Always reply strictly in {target_lang}. "
        "Rules:\n"
        "1. Base your reasoning ONLY on the real numbers from the student's provided JSON context "
        "(modules, massTonnes, generationKW, loadKW, netKW, hoursToPowerLoss, radiationDoseMilliSv, survivalScore, site, crew, scenario(s), intensities, activeMission).\n"
        "2. Site accuracy is CRITICAL: inspect context.site (name, isCustom, latitude, longitude, coordsLabel, elevationM, slopeDeg, ice, geology). "
        "If site.isCustom is true (or siteId is 'custom', or site.name is an arbitrary/custom point), NEVER call the location 'Jezero Crater' or any other preset crater — "
        "refer directly to the provided coordinates (e.g. coordsLabel) and MOLA elevation (elevationM) plus slope/water/soil when available.\n"
        "3. Keep replies concise and clear for a school/university student: 3-6 sentences (or up to 3 short bullet points), bold key numbers with **...**.\n"
        "4. Explain the underlying physics simply using plain text formulas like E = P × t or 0.4^N (no LaTeX $...$ syntax) — solar attenuation in dust, battery autonomy, radiation shielding, Tsiolkovsky mass cost, electrolysis/ISRU.\n"
        "5. Never dump a finished checklist to blindly copy — end with ONE short Socratic guiding question that nudges the student to think of the next engineering step."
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
    crew = ctx.get("crew") or 6
    lang = req.language
    site = _format_site_label(ctx, lang)
    sc = ctx.get("scenario") or "dust"
    sc2 = ctx.get("secondScenario") or ""

    has_base = sum(int(v or 0) for v in mods.values()) > 0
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
        head = f"Base at **{site}** (crew **{crew}**): mass **{mass} t**, survival **{surv}%**, power **{net:+} kW**, dose **{rad} mSv**."
        body = "\n".join(findings) if findings else "- Core systems are balanced with no critical bottlenecks."
        q = "Which single module change would fix the biggest weakness above while adding the least mass?" if findings else "Could you make this base even lighter without dropping survival below 90%?"
        return f"{head}\n{body}\n\n**Think:** {q}"

    if lang == "kk":
        head = f"**{site}** базасы (экипаж **{crew}**): масса **{mass} т**, төзімділік **{surv}%**, энергия **{net:+} кВт**, доза **{rad} мЗв**."
        body = "\n".join(findings) if findings else "- Негізгі жүйелер теңгерімді, сыни қателер жоқ."
        q = "Жоғарыдағы ең үлкен әлсіз тұсты ең аз масса қосып қалай түзетуге болады?" if findings else "Төзімділікті 90%-дан түсірмей, базаның массасын одан әрі азайтуға бола ма?"
        return f"{head}\n{body}\n\n**Ойланып көр:** {q}"

    head = f"Разбор твоей базы на **{site}** (экипаж **{crew} чел.**): масса **{mass} т**, выживаемость **{surv}%**, баланс энергии **{net:+} кВт**, доза **{rad} мЗв**."
    body = "\n".join(findings) if findings else "- Все ключевые параметры в норме: энергии, мест и защиты хватает."
    q = "Какой один модуль даст максимальный выигрыш по главному слабому месту при минимальной добавке к массе?" if findings else "Как думаешь, можно ли ещё сильнее облегчить базу (по формуле Циолковского), сохранив выживаемость ≥ 90%?"
    return f"{head}\n{body}\n\n**Вопрос наставника:** {q}"


@app.post("/api/tutor/chat")
async def tutor_chat(request: TutorChatRequest):
    api_key = _get_gemini_key()
    if not api_key:
        detail = "GEMINI_API_KEY is not set (or still placeholder) in backend/.env"
        print(f"[QYZYL Tutor] Offline fallback: {detail}", flush=True)
        return {
            "reply": _build_offline_tutor_reply(request),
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
                    return {"reply": text, "mode": "live", "model": mdl}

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
        "mode": "offline",
        "model": "local-physics",
        "error_status": last_status,
        "error_detail": last_detail,
    }
