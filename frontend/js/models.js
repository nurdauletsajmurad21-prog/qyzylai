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
