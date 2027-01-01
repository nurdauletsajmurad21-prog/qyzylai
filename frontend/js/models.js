// Explicit, illustrative engineering estimates only. Values are assumptions, not Mars-certified models.
export const assumptions = {
  energy: { perPanelKW: 3.2, stormTransmissionAtIntensity1: 0.12, crewKW: 1.1, baseKW: 4.0, label: 'Panel output and loads are scenario assumptions; no solar geometry/season model.' },
  radiation: { baselineMilliSvDay: 0.7, eventMilliSvHourAtIntensity1: 1.8, shieldingAttenuationPerM: 0.55, label: 'Simplified exponential attenuation; not a radiation transport calculation.' },
  resources: { waterLPersonDay: 25, oxygenKgPersonDay: 0.84, foodKgPersonDay: 1.8, reserveFraction: 0.2, label: 'Planning placeholders only; recycling efficiency is not modeled.' }
};
export function simulate(config, scenario, intensity, durationH) {
  const a = assumptions.energy, crew = config.crew, panels = config.panels;
  const storm = scenario === 'dust';
  const outputFactor = storm ? Math.max(.12, 1 - intensity * .88) : 1;
  const generationKW = panels * a.perPanelKW * outputFactor;
  const loadKW = crew * a.crewKW + a.baseKW;
  const batteryKWh = config.batteryKWh;
  let netKW = generationKW - loadKW;
  let hoursToPowerLoss = netKW >= 0 ? null : batteryKWh / Math.abs(netKW);
  const radiationDose = scenario === 'radiation'
    ? (assumptions.radiation.baselineMilliSvDay * durationH / 24 + assumptions.radiation.eventMilliSvHourAtIntensity1 * intensity * durationH) * Math.exp(-assumptions.radiation.shieldingAttenuationPerM * config.shieldingM)
    : assumptions.radiation.baselineMilliSvDay * durationH / 24 * Math.exp(-assumptions.radiation.shieldingAttenuationPerM * config.shieldingM);
  const thermalDeltaC = scenario === 'temperature' ? 55 * intensity : 0;
  const equipmentAvailable = scenario === 'equipment' ? Math.max(0, 1 - intensity * .7) : scenario === 'power' ? Math.max(0, 1 - intensity) : 1;
  const issues = [];
  if (netKW < 0) issues.push(`Power deficit ${Math.abs(netKW).toFixed(1)} kW; battery autonomy estimate ${hoursToPowerLoss.toFixed(1)} h.`);
  if (radiationDose > 2) issues.push('Elevated event dose estimate: review shelter and exposure duration assumptions.');
  if (thermalDeltaC > 20) issues.push('Large illustrative thermal excursion; detailed thermal model is unavailable.');
  if (equipmentAvailable < .7) issues.push('Scenario leaves less than 70% of modeled equipment available.');
  return { scenario, intensity, durationH, generationKW, loadKW, netKW, hoursToPowerLoss, radiationDoseMilliSv: radiationDose, thermalDeltaC, equipmentAvailablePct: equipmentAvailable * 100, issues, provenance: 'Calculated from listed illustrative assumptions; not validated for mission design.' };
}
// ---------------------------------------------------------------------------
// Shared 3D-base evaluator (mirrors backend/main.py::_eval_base 1:1).
// Used by the genetic optimizer (offline mode) and the Mission Academy.
// ---------------------------------------------------------------------------
export const SITE_RADIATION_MSV_DAY = { jezero: 0.62, olympus: 0.85, valles: 0.54, gale: 0.64 };
export const SEATS = { living: 6, shelter: 6, sanitation: 10 };
export const MODULE_MASS_T = {
  living: 14, solar_field: 2.5, kilopower: 4.8, battery: 3.2, shelter: 9,
  sanitation: 4.5, greenhouse: 7.5, workshop: 5, drill: 5.5
};
export const MODULE_POWER_KW = { solar_field: 12, kilopower: 10 };

export function evaluateBase(modules, {
  crew = 12,
  scenario = 'dust',
  secondScenario = '',
  intensity = 0.7,
  secondIntensity = null,
  durationH = 24,
  siteId = 'jezero',
  siteRadMSvDay = null,
  powerSave = false
} = {}) {
  const m = {
    living: 0, solar_field: 0, kilopower: 0, battery: 0, shelter: 0,
    sanitation: 0, greenhouse: 0, workshop: 0, drill: 0,
    ...Object.fromEntries(Object.entries(modules || {}).map(([k, v]) => [k, Number(v) || 0]))
  };
  const k1 = Math.max(0, Math.min(1, Number(intensity) || 0));
  const k2 = secondIntensity === null || secondIntensity === undefined
    ? k1
    : Math.max(0, Math.min(1, Number(secondIntensity) || 0));
  const sc2 = (secondScenario && secondScenario !== scenario) ? secondScenario : '';
  const kFor = s => (scenario === s ? k1 : (sc2 === s ? k2 : 0));

  const kDust = kFor('dust');
  const kRad = kFor('radiation');
  const kTemp = kFor('temperature');
  const kPower = kFor('power');
  const kEquip = kFor('equipment');

  const solarFactor = kDust > 0 ? Math.max(0.15, 1 - 0.8 * kDust) : 1;
  const powerFactor = kPower > 0 ? Math.max(0.2, 1 - 0.65 * kPower) : 1;
  const equipFactor = kEquip > 0 ? Math.max(0.45, 1 - 0.45 * kEquip) : 1;

  const solarKW = m.solar_field * MODULE_POWER_KW.solar_field * solarFactor * powerFactor;
  const reactorKW = m.kilopower * MODULE_POWER_KW.kilopower * equipFactor;
  const generationKW = +(solarKW + reactorKW).toFixed(1);

  const heatingKW = kTemp > 0 ? 4.5 * kTemp : 0;
  const loadParts = {
    crew: crew * 0.95,
    living: m.living * 2.2,
    greenhouse: m.greenhouse * 1.8,
    sanitation: m.sanitation * 1.2,
    drill: m.drill * 3.5,
    heating: heatingKW,
    workshop: powerSave ? 0 : m.workshop * 1.5
  };
  const loadKW = +Object.values(loadParts).reduce((s, v) => s + v, 0).toFixed(1);
  const netKW = +(generationKW - loadKW).toFixed(1);
  const totalBattKWh = 120 + m.battery * 100;
  const hoursToPowerLoss = netKW < 0 ? +(totalBattKWh / Math.abs(netKW)).toFixed(1) : null;

  const siteRad = (Number.isFinite(Number(siteRadMSvDay)) && Number(siteRadMSvDay) > 0)
    ? Number(siteRadMSvDay)
    : (SITE_RADIATION_MSV_DAY[siteId] ?? SITE_RADIATION_MSV_DAY.jezero);
  const radMultiplier = kRad > 0 ? +(1 + (2.5 / 0.7) * kRad).toFixed(2) : 1;
  const shelterFactor = Math.pow(0.4, m.shelter);
  const radiationDoseMilliSv = +(siteRad * (durationH / 24) * radMultiplier * shelterFactor).toFixed(3);

  const capacities = {
    living: m.living * SEATS.living,
    sanitation: m.sanitation * SEATS.sanitation,
    shelter: m.shelter * SEATS.shelter
  };

  let score = 100;
  if (crew > capacities.living) score -= Math.min(20, Math.ceil((crew - capacities.living) / SEATS.living) * 10);
  if (netKW < 0) {
    score -= Math.round(Math.min(1, Math.abs(netKW) / Math.max(1, loadKW)) * 45);
    if (hoursToPowerLoss !== null && hoursToPowerLoss < durationH) score -= 25;
  }
  if (kRad > 0 && m.shelter === 0) score -= Math.round(20 * Math.min(1, kRad / 0.5));
  if (kDust > 0 && m.kilopower === 0) score -= Math.round(15 * Math.min(1, kDust / 0.5));
  if (m.sanitation > 0 && crew > capacities.sanitation) score -= 8;
  if (m.greenhouse === 0 && m.sanitation === 0 && m.drill === 0) score -= 10;
  if (kRad > 0 && m.shelter > 0 && crew > capacities.shelter) score -= Math.round(10 * Math.min(1, kRad / 0.5));
  const survivalScore = Math.max(0, Math.min(100, score));

  const massParts = Object.fromEntries(Object.entries(MODULE_MASS_T).map(([key, t]) => [key, +(m[key] * t).toFixed(1)]));
  const massTonnes = +Object.values(massParts).reduce((s, v) => s + v, 0).toFixed(1);

  return {
    modules: m,
    generationKW, loadKW, netKW, totalBattKWh, hoursToPowerLoss,
    radiationDoseMilliSv, survivalScore, massTonnes, capacities,
    breakdown: {
      solarKW: +solarKW.toFixed(1), reactorKW: +reactorKW.toFixed(1),
      solarFactor, powerFactor, equipFactor, loadParts, massParts,
      siteRad, radMultiplier, shelterFactor, days: durationH / 24
    }
  };
}

export function resourcesFor(r) {
  const days = Number(r.durationDays), crew = Number(r.crew), reserve = 1 + assumptions.resources.reserveFraction;
  return { waterL: crew * days * Number(r.waterLPerPersonDay) * reserve, oxygenKg: crew * days * Number(r.oxygenKgPerPersonDay) * reserve, foodKg: crew * days * Number(r.foodKgPerPersonDay) * reserve, assumptions: assumptions.resources.label, reservePct: assumptions.resources.reserveFraction * 100 };
}
export function optimize(config, objective) {
  const candidates = [];
  for (let panels = 2; panels <= 16; panels++) for (let shieldingM = .5; shieldingM <= 4.001; shieldingM += .1) {
    const candidate = { ...config, panels, shieldingM: Number(shieldingM.toFixed(1)) };
    const s = simulate(candidate, 'dust', .65, 18);
    const radiation = simulate(candidate, 'radiation', .65, 6);
    if (s.netKW < 0 || radiation.radiationDoseMilliSv > 2) continue;
    const cost = objective === 'energy' ? panels * 1.4 + shieldingM * .15 : objective === 'protection' ? shieldingM * 1.8 + panels * .15 : panels + shieldingM * .45;
    candidates.push({ ...candidate, cost, energyMarginKW: s.netKW, eventDoseMilliSv: radiation.radiationDoseMilliSv });
  }
  candidates.sort((a, b) => a.cost - b.cost);
  return candidates[0] ? { selected: candidates[0], alternatives: candidates.slice(1, 4), evaluated: 15 * 36, method: 'Deterministic grid search over declared assumptions', status: 'Illustrative; not ML' } : { selected: null, alternatives: [], evaluated: 15 * 36, status: 'No feasible candidate in current search bounds' };
}
