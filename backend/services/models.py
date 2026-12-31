"""Simple transparent calculation models; every value is an assumption."""
import math

ASSUMPTIONS = {
    "panel_kw": 3.2,
    "crew_load_kw": 1.1,
    "base_load_kw": 4.0,
    "dust_output_factor": "max(0.12, 1 - intensity * 0.88)",
    "dose_baseline_msv_day": 0.7,
    "event_dose_msv_h_at_intensity_1": 1.8,
    "shielding_attenuation_per_m": 0.55,
}

def simulate(config: dict, scenario: str, intensity: float, duration_h: float) -> dict:
    factor = max(.12, 1 - intensity * .88) if scenario == "dust" else 1.0
    generation = config["panels"] * ASSUMPTIONS["panel_kw"] * factor
    load = config["crew"] * ASSUMPTIONS["crew_load_kw"] + ASSUMPTIONS["base_load_kw"]
    net = generation - load
    dose = (ASSUMPTIONS["dose_baseline_msv_day"] * duration_h / 24 + (ASSUMPTIONS["event_dose_msv_h_at_intensity_1"] * intensity * duration_h if scenario == "radiation" else 0)) * math.exp(-ASSUMPTIONS["shielding_attenuation_per_m"] * config["shielding_m"])
    return {"scenario": scenario, "generation_kw": round(generation, 3), "load_kw": round(load, 3), "net_kw": round(net, 3), "dose_estimate_msv": round(dose, 4), "battery_autonomy_h": round(config["battery_kwh"] / abs(net), 2) if net < 0 else None, "assumptions": ASSUMPTIONS, "status": "illustrative calculation; not validated for mission design"}

def resource_estimate(data: dict) -> dict:
    factor = 1 + data["reserve_fraction"]
    days, crew = data["duration_days"], data["crew"]
    return {"water_l": round(crew * days * data["water_l_person_day"] * factor, 2), "oxygen_kg": round(crew * days * data["oxygen_kg_person_day"] * factor, 2), "food_kg": round(crew * days * data["food_kg_person_day"] * factor, 2), "reserve_fraction": data["reserve_fraction"], "status": "editable planning assumptions; recycling and variability not modeled"}
