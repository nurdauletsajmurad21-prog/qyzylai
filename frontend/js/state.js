const defaults = {
  project: { id: 'QYZYL-01', name: 'QYZYL-01', updatedAt: null },
  site: { latitude: 18.65, longitude: 77.45, name: 'Jezero Crater', elevationM: null, source: 'Illustrative coordinates; no local DEM loaded', layer: 'Elevation', sites: [] },
  habitat: { crew: 12, panels: 0, shieldingM: 1.6, batteryKWh: 120, modules: { living: 0, research: 0, storage: 0, corridor: 0 }, selected: null },
  stress: { scenario: 'dust', intensity: 0.65, durationH: 18 },
  optimization: { objective: 'balanced', result: null },
  resources: { crew: 12, durationDays: 500, waterLPerPersonDay: 25, oxygenKgPerPersonDay: 0.84, foodKgPerPersonDay: 1.8 },
  results: null
};
const STORAGE_KEY = 'aresplan-project-v2';
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const merged = saved ? { ...structuredClone(defaults), ...saved, site: { ...defaults.site, ...saved.site }, habitat: { ...defaults.habitat, ...saved.habitat, modules: { ...defaults.habitat.modules, ...saved.habitat?.modules } }, resources: { ...defaults.resources, ...saved.resources }, stress: { ...defaults.stress, ...saved.stress } } : structuredClone(defaults);
    if (typeof merged.site?.name === 'string' && /jezero crater\s*[·•-]\s*demo site/i.test(merged.site.name)) {
      merged.site.name = 'Jezero Crater';
    }
    return merged;
  } catch { return structuredClone(defaults); }
}
export const state = load();
const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function update(path, value) {
  const keys = path.split('.'); let node = state;
  for (const key of keys.slice(0, -1)) node = node[key];
  node[keys.at(-1)] = value;
  state.project.updatedAt = new Date().toISOString();
  listeners.forEach(fn => fn(path, value));
}
export function saveProject() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
export function resetProject() { localStorage.removeItem(STORAGE_KEY); location.reload(); }
export function snapshot() { return structuredClone(state); }
