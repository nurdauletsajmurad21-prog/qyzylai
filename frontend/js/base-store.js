// Единый источник правды (Single Source of Truth) для 3D-базы QYZYL AI.
// Все 3D-вкладки (Dashboard, Habitat Designer, Stress Test, AI Optimization,
// Academy) читают и пишут исключительно через `aresplan_saved_base`.

export const BASE_STORAGE_KEY = 'aresplan_saved_base';

const CORE_TYPES = ['living', 'research', 'storage'];

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function normalizeBase(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const rawPos = raw.pos && typeof raw.pos === 'object' ? raw.pos : {};
  const rawExtras = Array.isArray(raw.extras) ? raw.extras : [];
  const rawLinks = Array.isArray(raw.links) ? raw.links : [];
  const rawMods = raw.modules && typeof raw.modules === 'object' ? raw.modules : {};

  // Подсчитываем базовые модули строго согласованно между modules и pos
  const pos = {};
  const modules = { living: 0, research: 0, storage: 0 };

  for (const type of CORE_TYPES) {
    const posKeys = Object.keys(rawPos)
      .filter(k => k.startsWith(`${type}_`))
      .sort((a, b) => Number(a.split('_')[1] || 0) - Number(b.split('_')[1] || 0));
    const count = typeof rawMods[type] === 'number' ? Math.max(0, rawMods[type]) : posKeys.length;
    modules[type] = count;
    for (let i = 0; i < count; i++) {
      const k = `${type}_${i}`;
      const src = rawPos[k] || (posKeys[i] ? rawPos[posKeys[i]] : null);
      if (src) {
        pos[k] = {
          x: Number(src.x) || 0,
          z: Number(src.z) || 0,
          ry: Number(src.ry) || 0
        };
      }
    }
  }

  // Синхронизируем координаты extras между массивом extras и картой pos
  const extras = [];
  const seenExtras = new Set();
  for (const ex of rawExtras) {
    if (!ex || !ex.type) continue;
    const key = ex.key || `extra_${ex.type}_${extras.length}`;
    if (seenExtras.has(key)) continue;
    seenExtras.add(key);
    const p = rawPos[key] || ex;
    const entry = {
      x: Number(p.x) || 0,
      z: Number(p.z) || 0,
      ry: Number(p.ry) || 0
    };
    pos[key] = entry;
    extras.push({ key, type: ex.type, x: entry.x, z: entry.z, ry: entry.ry });
  }

  const totalCount = modules.living + modules.research + modules.storage + extras.length;
  if (totalCount === 0) return null;

  // Оставляем только валидные соединения между реально существующими модулями
  const links = [];
  for (const l of rawLinks) {
    const [k1, k2, kind = 'corridor'] = Array.isArray(l) ? l : [l?.from, l?.to, l?.type || l?.kind || 'corridor'];
    if (!k1 || !k2 || k1 === k2) continue;
    if (pos[k1] && pos[k2]) {
      links.push([k1, k2, kind]);
    }
  }

  return {
    savedAt: raw.savedAt || new Date().toISOString(),
    modules,
    extras,
    links,
    pos
  };
}

export function readSavedBase() {
  try {
    const raw = localStorage.getItem(BASE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeBase(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function mirrorBaseToWindow(base) {
  if (typeof window === 'undefined') return;
  if (!base) {
    window.__aresPos = {};
    window.__aresExtras = [];
    window.__aresLinks = [];
    return;
  }
  window.__aresPos = clone(base.pos || {});
  window.__aresExtras = clone(base.extras || []);
  window.__aresLinks = clone(base.links || []);
}

export function writeSavedBase(rawBase) {
  const normalized = normalizeBase(rawBase);
  try {
    if (!normalized) {
      localStorage.removeItem(BASE_STORAGE_KEY);
    } else {
      normalized.savedAt = new Date().toISOString();
      localStorage.setItem(BASE_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch (_) {}
  mirrorBaseToWindow(normalized);
  if (typeof window !== 'undefined') window.__aresDirty = false;
  return normalized;
}

export function clearSavedBase() {
  try { localStorage.removeItem(BASE_STORAGE_KEY); } catch (_) {}
  mirrorBaseToWindow(null);
  if (typeof window !== 'undefined') window.__aresDirty = false;
}

export function hydrateWindowFromSavedBase(updateFn) {
  const base = readSavedBase();
  mirrorBaseToWindow(base);
  if (typeof updateFn === 'function') {
    const mods = base?.modules || { living: 0, research: 0, storage: 0 };
    updateFn('habitat.modules.living', mods.living || 0);
    updateFn('habitat.modules.research', mods.research || 0);
    updateFn('habitat.modules.storage', mods.storage || 0);
    const extras = base?.extras || [];
    const solarCount = extras.filter(e => e.type === 'solar_field').length;
    const batteryCount = extras.filter(e => e.type === 'battery').length;
    const shelterCount = extras.filter(e => e.type === 'shelter').length;
    updateFn('habitat.panels', solarCount);
    updateFn('habitat.batteryKWh', 120 + batteryCount * 100);
    updateFn('habitat.hasShelter', shelterCount > 0);
    updateFn('habitat.shelterCount', shelterCount);
    updateFn('habitat.hasKilopower', extras.some(e => e.type === 'kilopower'));
    updateFn('habitat.hasGreenhouse', extras.some(e => e.type === 'greenhouse'));
    updateFn('habitat.hasDrill', extras.some(e => e.type === 'drill'));
  }
  if (typeof window !== 'undefined') window.__aresDirty = false;
  return base;
}

let syncToastTimer;
export function notifyBaseSynced(message = 'База синхронизирована между вкладками') {
  if (typeof document === 'undefined') return;
  const el = document.querySelector('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(syncToastTimer);
  syncToastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}

export function syncWindowToSavedBase(modulesObj, { showToast = false, toastMsg } = {}) {
  if (typeof window === 'undefined') return null;
  const pos = window.__aresPos || {};
  const extras = Array.isArray(window.__aresExtras) ? window.__aresExtras : [];
  const links = Array.isArray(window.__aresLinks) ? window.__aresLinks : [];

  const result = writeSavedBase({
    modules: {
      living: Number(modulesObj?.living) || 0,
      research: Number(modulesObj?.research) || 0,
      storage: Number(modulesObj?.storage) || 0
    },
    extras,
    links,
    pos
  });
  if (showToast) notifyBaseSynced(toastMsg);
  return result;
}

export function removeCoreModuleAndReindex(type, removedKey) {
  if (typeof window === 'undefined' || !removedKey) return;
  const pos = window.__aresPos || {};
  const links = Array.isArray(window.__aresLinks) ? window.__aresLinks : [];
  const prefix = `${type}_`;
  const removedIdx = Number(removedKey.slice(prefix.length));
  delete pos[removedKey];

  const renameMap = new Map();
  const higher = Object.keys(pos)
    .filter(k => k.startsWith(prefix))
    .map(k => ({ k, idx: Number(k.slice(prefix.length)) }))
    .filter(x => Number.isFinite(x.idx) && x.idx > removedIdx)
    .sort((a, b) => a.idx - b.idx);

  for (const item of higher) {
    const nextKey = `${prefix}${item.idx - 1}`;
    pos[nextKey] = pos[item.k];
    delete pos[item.k];
    renameMap.set(item.k, nextKey);
  }

  const nextLinks = [];
  for (const l of links) {
    const [k1, k2, kind = 'corridor'] = Array.isArray(l) ? l : [l?.from, l?.to, l?.type || l?.kind || 'corridor'];
    if (k1 === removedKey || k2 === removedKey) continue;
    nextLinks.push([renameMap.get(k1) || k1, renameMap.get(k2) || k2, kind]);
  }
  window.__aresPos = pos;
  window.__aresLinks = nextLinks;
}
