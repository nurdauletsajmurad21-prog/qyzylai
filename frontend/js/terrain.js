import { state, update, saveProject } from './state.js';
import { initTerrainHeightmap, sampleTerrainPatch } from './terrainLoader.js';

const WMTS = 'https://trek.nasa.gov/tiles/Mars/EQ';
const LAYERS = {
  viking: {
    name: 'Viking Color Mosaic',
    id: 'Mars_Viking_MDIM21_ClrMosaic_global_232m',
    attribution: 'NASA / JPL-Caltech / USGS · Viking MDIM 2.1',
  },
  mola: {
    name: 'MOLA Elevation (colorized relief)',
    id: 'Mars_MGS_MOLA_ClrShade_merge_global_463m',
    attribution: 'NASA / JPL-Caltech / GSFC · MGS MOLA',
  },
};

const PRESETS = [
  { name: 'Jezero Crater', lat: 18.38, lon: 77.58, zoom: 5, modelKey: 'jezero', elevationM: -2600 },
  { name: 'Olympus Mons', lat: 18.65, lon: 226.20, zoom: 4, modelKey: 'olympus', elevationM: 21290 },
  { name: 'Valles Marineris', lat: -13.90, lon: 300.80, zoom: 4, modelKey: 'valles', elevationM: -9000 },
  { name: 'Gale Crater', lat: -5.40, lon: 137.80, zoom: 5, modelKey: 'gale', elevationM: -4500 },
];

const PRESET_NAMES_LOWER = new Set(PRESETS.map(p => p.name.toLowerCase()));

function formatCoordShort(lat, lon) {
  const latNum = Number(lat) || 0;
  const lonNum = ((Number(lon) % 360) + 360) % 360;
  const ns = latNum >= 0 ? 'N' : 'S';
  return `${Math.abs(latNum).toFixed(2)}° ${ns}, ${lonNum.toFixed(2)}° E`;
}

function makeCustomSiteLabel(lat, lon) {
  return `Произвольная точка (${formatCoordShort(lat, lon)})`;
}

function matchExactPreset(lat, lon) {
  for (const p of PRESETS) {
    const dLat = Math.abs(lat - p.lat);
    let dLon = Math.abs(lon - p.lon);
    if (dLon > 180) dLon = 360 - dLon;
    if (dLat <= 0.15 && dLon <= 0.15) return p;
  }
  return null;
}

function isAutoOrPresetName(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return true;
  const low = trimmed.toLowerCase();
  return (
    PRESET_NAMES_LOWER.has(low) ||
    low === 'точка на карте' ||
    low === 'untitled site' ||
    low.startsWith('произвольная точка (') ||
    low.startsWith('custom point (')
  );
}

const MODELS = {
  jezero: {
    title: 'Jezero Crater — Interactive 3D Terrain Model',
    subtitle: 'GLTF mesh (textures/source/jezero.gltf) · drag to orbit, scroll to zoom',
    btnLabel: '▲ 3D Jezero Crater',
    sideLabel: '▲ Open 3D model (Jezero Crater)',
    type: 'glb',
    path: './textures/source/jezero.gltf',
  },
  olympus: {
    title: 'Olympus Mons — Interactive 3D Terrain Model',
    subtitle: 'FBX mesh (source/OlympusMons_LP.fbx) · Base Color / Normal / Roughness / AO · drag to orbit, scroll to zoom',
    btnLabel: '▲ 3D Olympus Mons',
    sideLabel: '▲ Open 3D model (Olympus Mons)',
    type: 'fbx',
    path: './source/OlympusMons_LP.fbx',
  },
  valles: {
    title: 'Valles Marineris — Interactive 3D Canyon Model',
    subtitle: 'GLB mesh (valles-marineris.glb) · drag to orbit, scroll to zoom',
    btnLabel: '▲ 3D Valles Marineris',
    sideLabel: '▲ Open 3D model (Valles Marineris)',
    type: 'glb',
    path: './valles-marineris.glb',
  },
  gale: {
    title: 'Gale Crater — Interactive 3D Terrain Model',
    subtitle: 'OBJ mesh (source/gale/model.obj) · drag to orbit, scroll to zoom',
    btnLabel: '▲ 3D Gale Crater',
    sideLabel: '▲ Open 3D model (Gale Crater)',
    type: 'obj',
    path: './source/gale/model.obj',
    texture: './textures/texture.png',
  },
};

let map;
let selectedMarker;
let tileLayers = {};
let modelCleanup = () => {};
let measurePoints = [];
let measureLinks = [];
let selectedMeasureId = null;
let nextMeasureId = 1;
let measureLayerGroup = null;
const modelCache = new Map();
const R_MARS_KM = 3389.5;

function marsDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_MARS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function formatMarsDist(km) {
  if (km < 1) return `${Math.round(km * 1000)} м`;
  if (km < 10) return `${km.toFixed(2)} км`;
  return `${km.toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} км`;
}

function getSelectedModelKey() {
  const name = (state.site.name || '').toLowerCase();
  if (name.includes('jezero')) return 'jezero';
  if (name.includes('olympus')) return 'olympus';
  if (name.includes('valles') || name.includes('marineris')) return 'valles';
  if (name.includes('gale')) return 'gale';
  const lat = Number(state.site.latitude);
  const lon = Number(state.site.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return findNearestPresetKey(lat, lon);
  }
  return null;
}

const SITE_DATA = {
  jezero: {
    elevation: '−2,600 m (below Mars datum)',
    elevationSource: 'NASA Science / MOLA',
    slope: 'Low in basin floor; steep delta scarps',
    geology: 'Basalt, carbonates & clay-rich delta sediments',
    geologySource: 'NASA Perseverance / JPL',
    ice: 'Низкое (следы древнего озера, глины)',
    solar: '~590 W/m² peak (~200–250 mSv/yr surface rad)',
    solarSource: 'Mars orbital baseline / NASA RAD',
    verdict: 'ХОРОШО',
    verdictLevel: 'good',
    aiTip: 'Отличный баланс: ровное дно удобно для посадки и модулей, много солнечной энергии и глин для производства стройматериалов. Минус — мало доступного водяного льда, воду придётся экономить или везти.',
  },
  olympus: {
    elevation: '+21,290 m above Mars datum',
    elevationSource: 'NASA MOLA / USGS',
    slope: 'Gentle flanks (~5°); cliffs up to 9 km at base',
    geology: 'Basaltic & mafic lava flows (shield volcano)',
    geologySource: 'ESA Mars Express / USGS',
    ice: 'Очень низкое (крайне сухой базальт)',
    solar: 'High thin-air irradiance (~600 W/m²); higher rad',
    solarSource: 'Altitude-adjusted Mars baseline',
    verdict: 'РИСКОВАННО',
    verdictLevel: 'bad',
    aiTip: 'Сложное место для базы: из-за огромной высоты атмосфера слишком разрежена для парашютной посадки, повышена радиация и почти нет воды. Плюс — сильный солнечный поток и потенциальные лавовые трубки для укрытия.',
  },
  valles: {
    elevation: '−7,000 to −11,000 m below plateau',
    elevationSource: 'NASA MOLA / HiRISE',
    slope: 'Extreme canyon walls; flat trough floors',
    geology: 'Layered sediments, basaltic rock & landslide deposits',
    geologySource: 'USGS / Mars Reconnaissance Orbiter',
    ice: 'Среднее (локальный лёд в тени склонов)',
    solar: 'Reduced daylight duration in deep troughs',
    solarSource: 'Topographic shadowing estimate',
    verdict: 'СРЕДНЕ',
    verdictLevel: 'warn',
    aiTip: 'Плотная атмосфера на дне упрощает посадку и лучше защищает от радиации, есть доступ к разным породам. Но высокие стены затеняют солнечные панели и есть риск оползней — нужен ядерный реактор.',
  },
  gale: {
    elevation: '−4,500 m (crater floor below datum)',
    elevationSource: 'NASA Curiosity / MOLA',
    slope: 'Smooth plains; rising Aeolis Mons (~5.5 km)',
    geology: 'Mudstones, clays, sulfates & basaltic regolith',
    geologySource: 'NASA Curiosity / JPL',
    ice: 'Умеренное (гидратированные минералы и сульфаты)',
    solar: '~580 W/m² peak; ~0.64 mSv/day (~234 mSv/yr)',
    solarSource: 'Curiosity RAD / REMS',
    verdict: 'ХОРОШО',
    verdictLevel: 'good',
    aiTip: 'Один из самых проверенных участков: хорошо изучен Curiosity, ровный рельеф и гидратированные грунты (можно извлекать воду). Минус — пылевые бури и отсутствие крупных открытых ледников рядом.',
  },
};

// Веса формулы пригодности участка (сумма = 1.0)
const SUITABILITY_WEIGHTS = {
  slope: 0.25,     // уклон / ровность площадки
  ice: 0.25,       // доступность воды / льда
  elevation: 0.20, // плотность атмосферы для посадки
  solar: 0.15,     // солнечная энергия
  radiation: 0.15, // естественная защита от радиации
};

const PRESET_SCORES = {
  jezero:  { slope: 85, ice: 35, elevation: 75, solar: 85, radiation: 65, radiusDeg: 8 },
  olympus: { slope: 45, ice: 10, elevation: 15, solar: 95, radiation: 25, radiusDeg: 10 },
  valles:  { slope: 35, ice: 55, elevation: 95, solar: 40, radiation: 85, radiusDeg: 14 },
  gale:    { slope: 80, ice: 55, elevation: 85, solar: 80, radiation: 70, radiusDeg: 8 },
};

function computeSuitability(scores) {
  const pct = Math.round(
    scores.slope * SUITABILITY_WEIGHTS.slope +
    scores.ice * SUITABILITY_WEIGHTS.ice +
    scores.elevation * SUITABILITY_WEIGHTS.elevation +
    scores.solar * SUITABILITY_WEIGHTS.solar +
    scores.radiation * SUITABILITY_WEIGHTS.radiation
  );
  const verdictLevel = pct >= 68 ? 'good' : pct >= 45 ? 'warn' : 'bad';
  const verdict = pct >= 68 ? 'ХОРОШО' : pct >= 45 ? 'СРЕДНЕ' : 'РИСКОВАННО';
  return { pct, verdict, verdictLevel };
}

function buildFormulaSummary(scores, pct, nearbyName) {
  const labels = [
    ['ровный рельеф', scores.slope],
    ['доступ к воде/льду', scores.ice],
    ['условия посадки', scores.elevation],
    ['солнечная энергия', scores.solar],
    ['защита от радиации', scores.radiation],
  ].sort((a, b) => b[1] - a[1]);
  const best = labels[0];
  const worst = labels[labels.length - 1];
  const prefix = nearbyName ? `Рядом с ${nearbyName}: ` : '';
  return `${prefix}расчётный индекс ${pct}%. Главный плюс — ${best[0]} (${best[1]}/100), главный риск — ${worst[0]} (${worst[1]}/100).`;
}

function findNearestPresetKey(lat, lon) {
  let bestKey = null;
  let bestDist = Infinity;
  for (const p of PRESETS) {
    const dLat = lat - p.lat;
    let dLon = Math.abs(lon - p.lon);
    if (dLon > 180) dLon = 360 - dLon;
    const dist = Math.hypot(dLat, dLon);
    const maxR = PRESET_SCORES[p.modelKey]?.radiusDeg ?? 8;
    if (dist <= maxR && dist < bestDist) {
      bestDist = dist;
      bestKey = p.modelKey;
    }
  }
  return bestKey;
}

function getPointAnalysis(lat, lon, exactKey = null) {
  const key = exactKey || findNearestPresetKey(lat, lon);
  if (key && SITE_DATA[key]) {
    const base = SITE_DATA[key];
    const scores = PRESET_SCORES[key];
    const { pct, verdict, verdictLevel } = computeSuitability(scores);
    const nearbyLabel = exactKey ? null : PRESETS.find(p => p.modelKey === key)?.name;
    return {
      ...base,
      scores,
      pct,
      verdict,
      verdictLevel,
      isNearby: !exactKey,
      aiTip: `${buildFormulaSummary(scores, pct, nearbyLabel)} ${base.aiTip}`,
    };
  }

  const absLat = Math.abs(Number(lat) || 0);
  const scores = absLat >= 60
    ? { slope: 55, ice: 95, elevation: 65, solar: 25, radiation: 60 }
    : absLat >= 35
    ? { slope: 75, ice: 70, elevation: 70, solar: 60, radiation: 60 }
    : { slope: 65, ice: 25, elevation: 60, solar: 90, radiation: 55 };

  const { pct, verdict, verdictLevel } = computeSuitability(scores);
  const zone = absLat >= 60
    ? {
        elevation: 'Зависит от шапки (приполярная зона)',
        slope: 'Умеренный, ледяные уступы и террасы',
        geology: 'Водяной и углекислотный лёд, пылевые слои',
        ice: 'Высокое (близко к поверхности)',
      }
    : absLat >= 35
    ? {
        elevation: 'Среднеширотные равнины (оценка по широте)',
        slope: 'Преимущественно плавный, местами кратеры',
        geology: 'Базальтовый реголит, возможный подповерхностный лёд',
        ice: 'Среднее (возможны линзы льда под грунтом)',
      }
    : {
        elevation: 'Экваториальная зона (оценка по широте)',
        slope: 'Варьируется: равнины или склоны кратеров',
        geology: 'Сухой базальтовый реголит и пыль',
        ice: 'Низкое (глубокое залегание, сухой грунт)',
      };

  return {
    ...zone,
    scores,
    pct,
    verdict,
    verdictLevel,
    isNearby: false,
    aiTip: buildFormulaSummary(scores, pct, null),
  };
}

export function renderTerrain(root) {
  modelCleanup();

  const presetBtns = PRESETS.map(
    p => `<button type="button" class="chip-button" data-preset="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`
  ).join('');

  const initKey = getSelectedModelKey();
  const initModel = initKey ? MODELS[initKey] : null;
  const initData = initKey ? SITE_DATA[initKey] : null;

  root.innerHTML = `<div class="section-row"><div><h2>Site reconnaissance</h2></div></div>
<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">${presetBtns}</div>
<div class="split"><section class="card"><div class="card-head" style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div><div class="card-title">Mars regional map</div></div><button type="button" class="button" id="open-terrain-3d" style="display:${initModel ? 'inline-flex' : 'none'};padding:6px 14px;font-size:12px">3D</button></div><div class="map-box"><div id="mars-map" role="application" aria-label="Interactive Mars map; click to choose coordinates"></div><div class="map-overlay" style="display:flex;align-items:center;gap:8px"><div id="terrain-layer-dropdown" style="position:relative;z-index:600;width:170px"><button type="button" id="terrain-layer-toggle" aria-label="Mars basemap" style="width:100%;height:30px;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;padding:0 12px 0 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.16);background:rgba(10,11,15,0.82);backdrop-filter:blur(12px);color:#f3eae6;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;box-shadow:0 4px 16px rgba(0,0,0,0.35)"><span id="terrain-layer-current">Viking Color Mosaic</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.85;flex-shrink:0"><polyline points="6 9 12 15 18 9"></polyline></svg></button><div id="terrain-layer-menu" style="display:none;position:absolute;top:36px;left:0;width:100%;box-sizing:border-box;padding:5px;border-radius:14px;border:1px solid rgba(255,255,255,0.14);background:rgba(10,11,15,0.92);backdrop-filter:blur(16px) saturate(140%);box-shadow:0 12px 32px rgba(0,0,0,0.6)"><button type="button" class="layer-option" data-layer="viking" style="display:flex;width:100%;text-align:left;padding:7px 11px;border:0;border-radius:9px;background:rgba(224,96,62,0.18);color:#ffece5;font-size:12px;cursor:pointer;white-space:nowrap">Viking Color Mosaic</button><button type="button" class="layer-option" data-layer="mola" style="display:flex;width:100%;text-align:left;padding:7px 11px;border:0;border-radius:9px;background:transparent;color:#d6cbc6;font-size:12px;cursor:pointer;white-space:nowrap">MOLA</button></div></div><button type="button" id="terrain-measure-btn" title="Измерить расстояние (Esc — выход)" style="min-width:86px;height:30px;display:inline-flex;align-items:center;justify-content:center;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.16);background:rgba(10,11,15,0.82);backdrop-filter:blur(10px);color:#f3eae6;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap">Измерить</button></div><div class="map-legend">Equirectangular · 0—360°E</div></div></section><aside class="card"><div class="card-head"><div><div class="card-title">Selected site</div><div class="card-sub">Shared with Habitat Designer</div></div><span class="tag ${initData ? 'good' : 'warn'}" id="site-dem-tag" style="display:none">${initData ? 'REFERENCE DATA' : 'NO POINT DEM QUERY'}</span></div><div class="form-row"><label>Site label</label><input id="site-name" value="${escapeHtml(state.site.name)}"></div><div class="grid grid-2"><div class="form-row"><label>Latitude · degrees</label><input type="number" id="site-lat" min="-90" max="90" step="0.01" value="${state.site.latitude}"></div><div class="form-row"><label>Longitude · degrees east</label><input type="number" id="site-lon" min="0" max="360" step="0.01" value="${state.site.longitude}"></div></div><button class="button full" id="apply-coords">Set project coordinates</button><hr class="divider"><div class="status-row"><strong>Elevation</strong><span id="side-elev">${initData ? initData.elevation : 'Unavailable'}</span></div><div class="status-row"><strong>Slope / roughness</strong><span id="side-slope">${initData ? initData.slope : 'Unavailable'}</span></div><div class="status-row"><strong>Soil properties</strong><span id="side-soil">${initData ? initData.geology : 'Not measured here'}</span></div><div class="status-row"><strong>Вода / лёд</strong><span id="side-ice">${initData ? initData.ice : '—'}</span></div><div id="ai-site-box" style="margin-top:12px;padding:12px 14px;border-radius:14px;background:rgba(224,96,62,0.08);border:1px solid rgba(224,96,62,0.28)"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px"><strong style="font-size:12px;letter-spacing:0.04em;color:#fad8cc">ИИ-подсказка по строительству</strong><span class="tag ${initData ? initData.verdictLevel : 'warn'}" id="ai-verdict-tag">${initData ? initData.verdict : 'ОЦЕНКА'}</span></div><div id="ai-site-tip" style="font-size:12.5px;line-height:1.45;color:#e6dcd8">${initData ? initData.aiTip : 'Выберите пресет NASA или любую точку на карте, чтобы получить оценку пригодности.'}</div></div></aside></div><section class="card" style="margin-top:14px"><div class="card-head"><div><div class="card-title">Site assessment · data coverage</div></div></div><table class="table"><thead><tr><th>INDICATOR</th><th>VALUE</th><th>PROVENANCE</th></tr></thead><tbody><tr><td>Coordinates</td><td id="coords-readout">${state.site.latitude.toFixed(2)}°, ${state.site.longitude.toFixed(2)}°E</td><td>Project state</td></tr><tr><td>Elevation</td><td id="tbl-elev">${initData ? initData.elevation : '—'}</td><td id="tbl-elev-src">${initData ? initData.elevationSource : 'Requires MOLA/DEM extraction'}</td></tr><tr><td>Geology / regolith</td><td id="tbl-geo">${initData ? initData.geology : '—'}</td><td id="tbl-geo-src">${initData ? initData.geologySource : 'No location-linked product loaded'}</td></tr><tr><td>Solar / radiation</td><td id="tbl-sol">${initData ? initData.solar : '—'}</td><td id="tbl-sol-src">${initData ? initData.solarSource : 'No local environmental series'}</td></tr></tbody></table></section>
<div id="terrain-modal" style="display:none;position:fixed;inset:0;z-index:9999;background:rgba(6,7,11,0.86);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);align-items:center;justify-content:center;padding:18px">
  <div class="card" style="width:100%;max-width:980px;height:min(82vh,680px);display:flex;flex-direction:column;border-radius:22px;border:1px solid rgba(255,255,255,0.14);background:linear-gradient(155deg,rgba(255,255,255,0.055),rgba(255,255,255,0.01) 45%,rgba(255,255,255,0.02)),rgba(8,9,14,0.86);backdrop-filter:blur(18px) saturate(150%);-webkit-backdrop-filter:blur(18px) saturate(150%);box-shadow:inset 0 1px 1px rgba(255,255,255,0.18),0 24px 70px rgba(0,0,0,0.75)">
    <div class="card-head" style="margin-bottom:10px">
      <div>
        <div class="card-title" id="terrain-modal-title">3D Terrain Model</div>
        <div class="card-sub" id="terrain-modal-sub">Drag to orbit · scroll to zoom</div>
      </div>
      <button type="button" class="button button-quiet" id="close-terrain-3d" style="background:rgba(14,15,20,0.88);border:1px solid rgba(255,255,255,0.14);color:#e6deda;box-shadow:none">✕ Close</button>
    </div>
    <div id="terrain-3d-canvas" style="position:relative;flex:1;min-height:0;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,0.10);background:#0a0b0f">
      <div id="terrain-3d-status" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#c7b6b0;font:12px monospace;pointer-events:none">Loading 3D model…</div>
    </div>
  </div>
</div>`;

  const sync3dButtons = () => {
    const key = getSelectedModelKey();
    const model = key ? MODELS[key] : null;
    const data = key ? SITE_DATA[key] : null;
    const topBtn = root.querySelector('#open-terrain-3d');
    if (topBtn) {
      topBtn.style.display = model ? 'inline-flex' : 'none';
      topBtn.textContent = '3D';
    }
    const curName = (root.querySelector('#site-name')?.value || state.site?.name || '').trim().toLowerCase();
    root.querySelectorAll('[data-preset]').forEach(btn => {
      const pName = (btn.dataset.preset || '').trim().toLowerCase();
      const active = !!pName && curName === pName;
      btn.style.borderColor = active ? '#ff6a33' : '';
      btn.style.background = active ? 'rgba(224,96,62,0.20)' : '';
      btn.style.color = active ? '#ffece5' : '';
      btn.style.boxShadow = active ? '0 0 0 1px rgba(255,106,51,0.42), 0 0 14px rgba(224,96,62,0.28)' : '';
    });
    const setText = (sel, val) => { const el = root.querySelector(sel); if (el) el.textContent = val; };
    const setTag = (sel, ok, text) => {
      const el = root.querySelector(sel);
      if (el) {
        el.textContent = text;
        el.className = `tag ${ok ? 'good' : 'warn'}`;
      }
    };
    const latVal = Number(root.querySelector('#site-lat')?.value ?? state.site.latitude) || 0;
    const lonVal = Number(root.querySelector('#site-lon')?.value ?? state.site.longitude) || 0;
    const analysis = getPointAnalysis(latVal, lonVal, key);

    setTag('#site-dem-tag', !!data || analysis.isNearby || state.site.elevationM != null, data ? 'REFERENCE DATA' : state.site.elevationSource ? state.site.elevationSource : analysis.isNearby ? 'РАЙОН ПРЕСЕТА' : 'ОЦЕНКА ПО ШИРОТЕ');
    const elevDisplay = !data && state.site.elevationM != null
      ? `${state.site.elevationM >= 0 ? '+' : ''}${Math.round(state.site.elevationM).toLocaleString('ru-RU')} m`
      : analysis.elevation;
    const slopeDisplay = !data && state.site.slopeDeg != null
      ? `~${Number(state.site.slopeDeg).toFixed(1)}°${state.site.slopeMaxDeg != null ? ` (макс. ${Number(state.site.slopeMaxDeg).toFixed(1)}°)` : ''}`
      : analysis.slope;
    setText('#side-elev', elevDisplay);
    setText('#side-slope', slopeDisplay);
    setText('#side-soil', analysis.geology);
    setText('#side-ice', analysis.ice);

    const verdictEl = root.querySelector('#ai-verdict-tag');
    if (verdictEl) {
      verdictEl.textContent = `${analysis.pct}% · ${analysis.verdict}`;
      verdictEl.className = `tag ${analysis.verdictLevel}`;
    }
    setText('#ai-site-tip', analysis.aiTip);

    const absLat = Math.abs(latVal);
    const elevKm = (Number(state.site.elevationM) || 0) / 1000;
    const estSolarW = Math.max(120, Math.round(590 * Math.cos((absLat * Math.PI) / 180) + Math.min(25, Math.max(-25, elevKm * 1.2))));
    const estRadMSv = Math.max(160, Math.round(235 + elevKm * 4.5));

    setText('#tbl-elev', data ? data.elevation : (state.site.elevationM != null ? `${state.site.elevationM >= 0 ? '+' : ''}${Math.round(state.site.elevationM).toLocaleString('ru-RU')} m` : '—'));
    setTag('#tbl-elev-tag', !!data || state.site.elevationM != null, data ? 'REFERENCE' : (state.site.elevationM != null ? 'MOLA DEM' : 'UNAVAILABLE'));
    setText('#tbl-elev-src', data ? data.elevationSource : (state.site.elevationSource || 'Requires MOLA/DEM extraction'));

    setText('#tbl-geo', data ? data.geology : (analysis.geology || '—'));
    setTag('#tbl-geo-tag', !!data, data ? 'REFERENCE' : 'ESTIMATED');
    setText('#tbl-geo-src', data ? data.geologySource : 'Оценка по широте / зоне пресета');

    setText('#tbl-sol', data ? data.solar : `~${estSolarW} W/m² пик; ~${estRadMSv} мЗв/год`);
    setTag('#tbl-sol-tag', !!data, data ? 'REFERENCE' : 'ESTIMATED');
    setText('#tbl-sol-src', data ? data.solarSource : 'Модель по широте и высоте MOLA DEM');
  };

  const applySiteSelection = ({ lat, lon, rawName = '', explicitPreset = null, zoom = null, moveMap = false }) => {
    const cleanLat = Number(Math.max(-90, Math.min(90, lat)).toFixed(2));
    const cleanLon = Number((((lon % 360) + 360) % 360).toFixed(2));
    const matchedPreset = explicitPreset || matchExactPreset(cleanLat, cleanLon);
    const isCustom = !matchedPreset;

    let finalName;
    if (matchedPreset) {
      finalName = matchedPreset.name;
    } else if (rawName && !isAutoOrPresetName(rawName)) {
      finalName = rawName.trim();
    } else {
      finalName = makeCustomSiteLabel(cleanLat, cleanLon);
    }

    const patch = sampleTerrainPatch(cleanLat, cleanLon);
    const isDem = patch.source === 'MOLA DEM';
    const elevM = matchedPreset && !isDem ? matchedPreset.elevationM : Math.round(patch.elevation_m);
    const srcLabel = matchedPreset
      ? (SITE_DATA[matchedPreset.modelKey]?.elevationSource || 'NASA MOLA')
      : (isDem ? 'MOLA DEM (локальный)' : 'Модель рельефа (оффлайн)');

    const analysis = getPointAnalysis(cleanLat, cleanLon, matchedPreset ? matchedPreset.modelKey : null);
    const absLat = Math.abs(cleanLat);
    const elevKm = elevM / 1000;
    const estSolarW = Math.max(120, Math.round(590 * Math.cos((absLat * Math.PI) / 180) + Math.min(25, Math.max(-25, elevKm * 1.2))));
    const estRadMSv = Math.max(160, Math.round(235 + elevKm * 4.5));

    const nameEl = root.querySelector('#site-name');
    const latEl = root.querySelector('#site-lat');
    const lonEl = root.querySelector('#site-lon');
    if (nameEl) nameEl.value = finalName;
    if (latEl) latEl.value = cleanLat.toFixed(2);
    if (lonEl) lonEl.value = cleanLon.toFixed(2);

    update('site.latitude', cleanLat);
    update('site.longitude', cleanLon);
    update('site.name', finalName);
    update('site.isCustom', isCustom);
    update('site.presetKey', matchedPreset ? matchedPreset.modelKey : null);
    update('site.elevationM', elevM);
    update('site.elevationSource', srcLabel);
    update('site.slopeDeg', Number(patch.slope_deg.toFixed(2)));
    update('site.slopeMaxDeg', Number(patch.slope_max_deg.toFixed(2)));
    update('site.slopeLabel', analysis.slope);
    update('site.ice', analysis.ice);
    update('site.geology', analysis.geology);
    update('site.solarW', estSolarW);
    update('site.radiationMSvYear', estRadMSv);
    saveProject();

    const coordsEl = root.querySelector('#coords-readout');
    if (coordsEl) coordsEl.textContent = `${cleanLat.toFixed(2)}°, ${cleanLon.toFixed(2)}°E`;
    setMarker(cleanLat, cleanLon);
    if (moveMap && map) map.setView([cleanLat, toLeafletLon(cleanLon)], typeof zoom === 'number' ? zoom : map.getZoom());
    sync3dButtons();
  };

  initTerrainHeightmap().catch(() => {});
  initMap(root, (latClicked, lonClicked) => {
    applySiteSelection({ lat: latClicked, lon: lonClicked, rawName: '', moveMap: false });
  });
  sync3dButtons();

  const open3dBtn = root.querySelector('#open-terrain-3d');
  const close3dBtn = root.querySelector('#close-terrain-3d');
  if (open3dBtn) open3dBtn.onclick = () => openModal();
  if (close3dBtn) close3dBtn.onclick = () => closeModal();

  const setCoords = (zoom, explicitPreset = null) => {
    const lat = Number(root.querySelector('#site-lat').value);
    const lon = Number(root.querySelector('#site-lon').value);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < 0 || lon > 360) {
      const tag = root.querySelector('#site-dem-tag');
      if (tag) {
        tag.textContent = 'INVALID COORDS (−90…90, 0…360)';
        tag.className = 'tag bad';
      }
      return;
    }
    const rawName = root.querySelector('#site-name')?.value || '';
    applySiteSelection({ lat, lon, rawName, explicitPreset, zoom, moveMap: true });
  };

  root.querySelector('#apply-coords').onclick = () => setCoords();
  root.querySelector('#site-name').onchange = () => setCoords();
  const layerDropdown = root.querySelector('#terrain-layer-dropdown');
  const layerToggle = root.querySelector('#terrain-layer-toggle');
  const layerCurrent = root.querySelector('#terrain-layer-current');
  const layerMenu = root.querySelector('#terrain-layer-menu');
  const layerOpts = root.querySelectorAll('.layer-option');

  const closeLayerMenu = () => { if (layerMenu) layerMenu.style.display = 'none'; };
  if (layerToggle && layerMenu) {
    layerToggle.onclick = e => {
      e.stopPropagation();
      layerMenu.style.display = layerMenu.style.display === 'block' ? 'none' : 'block';
    };
  }
  layerOpts.forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const val = btn.dataset.layer;
      if (layerCurrent) layerCurrent.textContent = btn.textContent;
      layerOpts.forEach(o => {
        const active = o.dataset.layer === val;
        o.style.background = active ? 'rgba(224,96,62,0.18)' : 'transparent';
        o.style.color = active ? '#ffece5' : '#d6cbc6';
      });
      Object.entries(tileLayers).forEach(([key, layer]) => {
        if (key === val) layer.addTo(map);
        else map.removeLayer(layer);
      });
      closeLayerMenu();
    };
  });
  document.addEventListener('click', e => {
    if (layerDropdown && !layerDropdown.contains(e.target)) closeLayerMenu();
  });
  root.querySelectorAll('[data-preset]').forEach(btn => {
    btn.onclick = () => {
      const p = PRESETS.find(x => x.name === btn.dataset.preset);
      if (!p) return;
      root.querySelector('#site-name').value = p.name;
      root.querySelector('#site-lat').value = p.lat;
      root.querySelector('#site-lon').value = p.lon;
      setCoords(p.zoom, p);
    };
  });

  // 3D Modal handlers
  const modal = root.querySelector('#terrain-modal');
  const openModal = () => {
    const key = getSelectedModelKey();
    if (!key) return;
    const cfg = MODELS[key];
    root.querySelector('#terrain-modal-title').textContent = cfg.title;
    root.querySelector('#terrain-modal-sub').textContent = cfg.subtitle;
    modal.style.display = 'flex';
    mountTerrainModel(cfg, root.querySelector('#terrain-3d-canvas'), root.querySelector('#terrain-3d-status'));
  };
  const closeModal = () => {
    modal.style.display = 'none';
    modelCleanup();
  };
  modal.onclick = e => {
    if (e.target === modal) closeModal();
  };
}

function mountTerrainModel(cfg, container, statusEl) {
  modelCleanup();
  if (!window.THREE) {
    statusEl.textContent = 'Three.js could not load. Check internet connection for CDN.';
    return;
  }
  statusEl.style.display = 'flex';
  statusEl.textContent = `Loading ${cfg.path}…`;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1018');
  scene.fog = new THREE.FogExp2(0x0b1018, 0.008);

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 500;
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 2000);
  camera.position.set(0, 18, 38);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  container.appendChild(renderer.domElement);

  const controls = THREE.OrbitControls ? new THREE.OrbitControls(camera, renderer.domElement) : null;
  if (controls) {
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.6;
  }

  scene.add(new THREE.HemisphereLight(0xc8dcf0, 0x3b241c, 1.35));
  const sun = new THREE.DirectionalLight(0xffe6cc, 2.1);
  sun.position.set(30, 45, 25);
  scene.add(sun);

  const fitAndAdd = obj => {
    if (!modelCache.has(cfg.path)) {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 28 / maxDim;
      obj.scale.setScalar(scale);
      obj.position.sub(center.multiplyScalar(scale));
      modelCache.set(cfg.path, obj);
    }
    scene.add(obj);
    statusEl.style.display = 'none';
  };

  if (modelCache.has(cfg.path)) {
    fitAndAdd(modelCache.get(cfg.path));
  } else if (cfg.type === 'fbx') {
    if (!THREE.FBXLoader) {
      statusEl.textContent = 'Three.js FBXLoader could not load.';
      return;
    }
    const texLoader = new THREE.TextureLoader();
    const baseColor = texLoader.load('./textures/1_Base_Color.jpg');
    const normalMap = texLoader.load('./textures/1_Normal_DirectX.jpg');
    const roughnessMap = texLoader.load('./textures/1_Roughness.jpg');
    const aoMap = texLoader.load('./textures/1_Mixed_AO.jpg');

    const loader = new THREE.FBXLoader();
    loader.load(
      cfg.path,
      fbx => {
        fbx.traverse(child => {
          if (child.isMesh) {
            child.material = new THREE.MeshStandardMaterial({
              map: baseColor,
              normalMap,
              roughnessMap,
              aoMap,
              roughness: 0.9,
              metalness: 0.05,
            });
          }
        });
        fitAndAdd(fbx);
      },
      undefined,
      err => {
        console.error('FBX load error:', err);
        statusEl.textContent = `Failed to load ${cfg.path} — make sure Live Server is running.`;
      }
    );
  } else if (cfg.type === 'obj') {
    if (!THREE.OBJLoader) {
      statusEl.textContent = 'Three.js OBJLoader could not load.';
      return;
    }
    const tex = cfg.texture ? new THREE.TextureLoader().load(cfg.texture) : null;
    const loader = new THREE.OBJLoader();
    loader.load(
      cfg.path,
      obj => {
        obj.traverse(child => {
          if (child.isMesh) {
            child.material = new THREE.MeshStandardMaterial({
              map: tex || undefined,
              color: tex ? 0xffffff : 0xb87654,
              roughness: 0.9,
              metalness: 0.05,
            });
          }
        });
        fitAndAdd(obj);
      },
      xhr => {
        if (xhr.total) {
          const pct = Math.round((xhr.loaded / xhr.total) * 100);
          statusEl.textContent = `Loading ${cfg.path}… ${pct}% (${(xhr.loaded / 1048576).toFixed(1)} MB / ${(xhr.total / 1048576).toFixed(1)} MB)`;
        } else {
          statusEl.textContent = `Loading ${cfg.path}… ${(xhr.loaded / 1048576).toFixed(1)} MB`;
        }
      },
      err => {
        console.error('OBJ load error:', err);
        statusEl.textContent = `Failed to load ${cfg.path} — make sure Live Server is running.`;
      }
    );
  } else {
    if (!THREE.GLTFLoader) {
      statusEl.textContent = 'Three.js GLTFLoader could not load.';
      return;
    }
    const loader = new THREE.GLTFLoader();
    loader.load(
      cfg.path,
      gltf => fitAndAdd(gltf.scene),
      undefined,
      err => {
        console.error('GLB load error:', err);
        statusEl.textContent = `Failed to load ${cfg.path} — make sure Live Server is running.`;
      }
    );
  }

  const onResize = () => {
    const nw = container.clientWidth;
    const nh = container.clientHeight;
    if (!nw || !nh) return;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(container);

  let active = true;
  let raf;
  const animate = () => {
    if (!active) return;
    raf = requestAnimationFrame(animate);
    controls?.update();
    renderer.render(scene, camera);
  };
  animate();

  modelCleanup = () => {
    active = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    modelCleanup = () => {};
  };
}

const molaTileCache = new Map();
const MOLA_MIN_M = -8200;
const MOLA_MAX_M = 21200;
const MOLA_FETCH_TIMEOUT_MS = 2500;
let molaReqSeq = 0;

function latLonToWmtsTile(lat, lon, z) {
  // NASA Trek EPSG:4326 WMTS uses 2 * 2^z columns and 2^z rows (0..360°E, +90..-90°N)
  const normLon = ((Number(lon) % 360) + 360) % 360;
  const clampedLat = Math.max(-90, Math.min(90, Number(lat) || 0));
  const cols = Math.pow(2, z + 1);
  const rows = Math.pow(2, z);
  const xFloat = (normLon / 360) * cols;
  const yFloat = ((90 - clampedLat) / 180) * rows;
  const x = Math.min(cols - 1, Math.max(0, Math.floor(xFloat)));
  const y = Math.min(rows - 1, Math.max(0, Math.floor(yFloat)));
  const px = Math.min(255, Math.max(0, Math.floor((xFloat - x) * 256)));
  const py = Math.min(255, Math.max(0, Math.floor((yFloat - y) * 256)));
  return { z, x, y, px, py };
}

function rgbToMolaElevation(r, g, b) {
  // Convert RGB to hue/value approximation of MOLA ClrShade palette:
  // purple/blue (low, ~-8200 m) -> cyan -> green -> yellow -> red -> white/gray (high, ~+21200 m)
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const sat = max === 0 ? 0 : d / max;

  // Very bright, low-saturation pixels represent highest peaks / polar caps
  if (max > 0.85 && sat < 0.22) {
    return MOLA_MAX_M;
  }

  let h = 0;
  if (d > 0.0001) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  // Map hue 270° (violet/blue) -> 180° (cyan) -> 120° (green) -> 60° (yellow) -> 0° (red)
  let t;
  if (h >= 270 && h <= 330) t = 0.05;
  else if (h > 330) t = 0.92;
  else t = 1 - Math.min(270, Math.max(0, h)) / 270;

  return Math.round(MOLA_MIN_M + t * (MOLA_MAX_M - MOLA_MIN_M));
}

function loadMolaTileImageData(z, x, y) {
  const key = `${z}/${y}/${x}`;
  if (molaTileCache.has(key)) {
    return Promise.resolve(molaTileCache.get(key));
  }
  const url = `${WMTS}/${LAYERS.mola.id}/1.0.0/default/default028mm/${z}/${y}/${x}.jpg`;
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => {
      img.src = '';
      finish(null);
    }, MOLA_FETCH_TIMEOUT_MS);

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 256, 256);
        const imageData = ctx.getImageData(0, 0, 256, 256);
        molaTileCache.set(key, imageData);
        finish(imageData);
      } catch {
        // CORS or canvas taint error -> silent fallback
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function fetchMolaElevation(lat, lon, zoom = 3) {
  const z = Math.min(5, Math.max(1, Math.round(zoom)));
  const { x, y, px, py } = latLonToWmtsTile(lat, lon, z);
  const imageData = await loadMolaTileImageData(z, x, y);
  if (!imageData) return null;
  const idx = (py * 256 + px) * 4;
  const r = imageData.data[idx];
  const g = imageData.data[idx + 1];
  const b = imageData.data[idx + 2];
  return {
    elevation_m: rgbToMolaElevation(r, g, b),
    source: 'NASA Trek MOLA (приблиз.)',
    tileKey: `${z}/${y}/${x}`,
  };
}

function initMap(root, onPick) {
  const element = root.querySelector('#mars-map');
  if (!window.L) {
    element.innerHTML = '<div class="map-load-error">Leaflet could not load. Check the connection to unpkg.com and reload.</div>';
    return;
  }
  if (map) map.remove();
  map = L.map(element, {
    crs: L.CRS.EPSG4326,
    minZoom: 1,
    maxZoom: 8,
    zoomSnap: 1,
    worldCopyJump: false,
    maxBounds: [[-90, -180], [90, 180]],
    maxBoundsViscosity: 1.0,
    attributionControl: true,
  });
  tileLayers = Object.fromEntries(Object.entries(LAYERS).map(([key, layer]) => [key,
    L.tileLayer(`${WMTS}/${layer.id}/1.0.0/default/default028mm/{z}/{y}/{x}.jpg`, {
      tileSize: 256,
      minZoom: 0,
      maxZoom: 8,
      noWrap: true,
      bounds: [[-90, -180], [90, 180]],
      attribution: layer.attribution,
      crossOrigin: true,
      errorTileUrl: '',
    }),
  ]));
  tileLayers.viking.addTo(map);
  const lat = Number(state.site.latitude) || 0;
  const lon = Number(state.site.longitude) || 0;
  map.setView([lat, toLeafletLon(lon)], 2);
  selectedMarker = L.circleMarker([lat, toLeafletLon(lon)], {
    radius: 6, color: '#d6fff0', weight: 2, fillColor: '#65e4b1', fillOpacity: 1,
  }).addTo(map);

  measureLayerGroup = L.layerGroup().addTo(map);
  const measureBtn = root.querySelector('#terrain-measure-btn');
  let measureMode = false;

  const renderMeasurements = () => {
    if (!measureLayerGroup) return;
    measureLayerGroup.clearLayers();
    let totalKm = 0;

    // Рисуем линии только парами: (0-1), (2-3), (4-5)...
    for (let i = 1; i < measurePoints.length; i += 2) {
      const a = measurePoints[i - 1];
      const b = measurePoints[i];
      const latlngs = [[a.lat, toLeafletLon(a.lon)], [b.lat, toLeafletLon(b.lon)]];
      L.polyline(latlngs, {
        color: '#ff6a33',
        weight: 2.5,
        dashArray: '6 6',
        opacity: 0.95,
      }).addTo(measureLayerGroup);

      const segKm = marsDistanceKm(a.lat, a.lon, b.lat, b.lon);
      totalKm += segKm;
      const midLat = (a.lat + b.lat) / 2;
      const midLon = (toLeafletLon(a.lon) + toLeafletLon(b.lon)) / 2;
      L.marker([midLat, midLon], {
        interactive: false,
        icon: L.divIcon({
          className: 'measure-seg-label',
          html: `<div style="display:inline-block;width:max-content;background:rgba(10,11,15,0.92);border:1px solid rgba(255,106,51,0.55);color:#ffece5;padding:2px 8px;border-radius:8px;font-size:11px;font-weight:600;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 4px 12px rgba(0,0,0,0.5)">${formatMarsDist(segKm)}</div>`,
          iconSize: null,
        }),
      }).addTo(measureLayerGroup);
    }

    // Уникальные точки (без дубликатов при магнитной привязке)
    const uniquePoints = [];
    measurePoints.forEach(p => {
      if (!uniquePoints.some(u => u.id === p.id)) uniquePoints.push(p);
    });

    uniquePoints.forEach((p, idx) => {
      const isPendingStart = measurePoints.length % 2 === 1 && measurePoints[measurePoints.length - 1].id === p.id;
      const pin = L.circleMarker([p.lat, toLeafletLon(p.lon)], {
        radius: isPendingStart ? 7 : 6,
        color: isPendingStart ? '#ffffff' : '#ffece5',
        weight: isPendingStart ? 2.5 : 2,
        fillColor: '#ff6a33',
        fillOpacity: 1,
      }).addTo(measureLayerGroup);
    });

    if (measureBtn && measureMode) {
      const pairsCount = Math.floor(measurePoints.length / 2);
      measureBtn.textContent = pairsCount >= 1
        ? `Измерение: ${formatMarsDist(totalKm)} (Esc)`
        : 'Измерение... (Esc)';
    }
  };

  const clearMeasurements = () => {
    measurePoints = [];
    measureLinks = [];
    selectedMeasureId = null;
    renderMeasurements();
  };

  const setMeasureMode = on => {
    measureMode = on;
    if (measureBtn) {
      measureBtn.style.background = on ? 'rgba(224,96,62,0.28)' : 'rgba(10,11,15,0.82)';
      measureBtn.style.borderColor = on ? '#ff6a33' : 'rgba(255,255,255,0.16)';
      measureBtn.style.color = on ? '#ffece5' : '#f3eae6';
      measureBtn.textContent = on ? 'Измерение... (Esc)' : 'Измерить';
    }
    element.style.cursor = on ? 'crosshair' : '';
    clearMeasurements();
  };

  if (measureBtn) {
    measureBtn.onclick = e => {
      e.stopPropagation();
      setMeasureMode(!measureMode);
    };
  }

  if (window.__qyzylMeasureEscHandler) {
    window.removeEventListener('keydown', window.__qyzylMeasureEscHandler);
  }
  window.__qyzylMeasureEscHandler = e => {
    if (e.key === 'Escape' && measureMode) {
      setMeasureMode(false);
    }
  };
  window.addEventListener('keydown', window.__qyzylMeasureEscHandler);

  renderMeasurements();

  map.on('click', event => {
    if (measureMode) {
      const mLat = Math.max(-90, Math.min(90, event.latlng.lat));
      const mLon = fromLeafletLon(event.latlng.lng);
      let snapped = { id: nextMeasureId++, lat: mLat, lon: mLon };
      const clickPt = map.latLngToContainerPoint(event.latlng);
      for (const mp of measurePoints) {
        const mpPt = map.latLngToContainerPoint([mp.lat, toLeafletLon(mp.lon)]);
        if (clickPt.distanceTo(mpPt) < 16) {
          snapped = { id: mp.id, lat: mp.lat, lon: mp.lon };
          break;
        }
      }
      measurePoints.push(snapped);
      renderMeasurements();
      return;
    }
    const latClicked = Math.max(-90, Math.min(90, event.latlng.lat));
    const lonClicked = fromLeafletLon(event.latlng.lng);
    ++molaReqSeq;
    if (onPick) onPick(latClicked, lonClicked);
  });
  requestAnimationFrame(() => map.invalidateSize());
}

function setMarker(lat, lon) {
  if (selectedMarker && map) selectedMarker.setLatLng([lat, toLeafletLon(lon)]);
}

function toLeafletLon(lon) { return ((lon + 180) % 360 + 360) % 360 - 180; }
function fromLeafletLon(lon) { return ((lon % 360) + 360) % 360; }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
