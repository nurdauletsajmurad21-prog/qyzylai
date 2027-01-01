// Эволюционная оптимизация (Генетический алгоритм) для QYZYL AI.
// Работает через FastAPI POST /api/optimize с бесшовным оффлайн-фолбэком
// на локальный генетический алгоритм поверх evaluateBase() из models.js.
import { state, update } from './state.js';
import { checkBackendHealth, optimizeBaseRemote } from './api.js';
import { evaluateBase } from './models.js';
import { translateText } from './i18n.js';
import { readSavedBase, writeSavedBase } from './base-store.js';
import { refreshCustomSelects } from './ui-select.js';

const MODULE_LABELS = {
  living: 'Жилой модуль',
  solar_field: 'Солнечное поле',
  kilopower: 'Реактор',
  battery: 'Аккумуляторный блок',
  shelter: 'Радиационное убежище',
  sanitation: 'Санитарный блок',
  greenhouse: 'Оранжерея',
  workshop: 'Мастерская',
  drill: 'Буровая ISRU 3-в-1'
};

const OBJECTIVES = [
  {
    id: 'mass',
    title: 'Минимум массы',
    sub: 'Экономия топлива по формуле Циолковского',
    icon: '⚖'
  },
  {
    id: 'safety',
    title: 'Максимум защиты',
    sub: 'Максимальная выживаемость и экранирование',
    icon: '🛡'
  },
  {
    id: 'balanced',
    title: 'Баланс (Парето)',
    sub: 'Компромисс массы и безопасности',
    icon: '✦'
  }
];

const SCENARIO_LABELS = {
  dust: 'Пылевая буря',
  radiation: 'Солнечная вспышка',
  temperature: 'Экстремальный холод',
  power: 'Отказ энергосистемы',
  equipment: 'Отказ оборудования'
};

const SITE_LABELS = {
  jezero: 'Jezero Crater',
  olympus: 'Olympus Mons',
  valles: 'Valles Marineris',
  gale: 'Gale Crater'
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : String(Math.round(v * 10) / 10);

export function pluralPareto(n) {
  const abs = Math.abs(Number(n) || 0);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${abs} точек Парето`;
  if (mod10 === 1) return `${abs} точка Парето`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} точки Парето`;
  return `${abs} точек Парето`;
}

let convChart = null;
let paretoChart = null;

export function disposeOptimization() {
  if (convChart) { try { convChart.destroy(); } catch {} convChart = null; }
  if (paretoChart) { try { paretoChart.destroy(); } catch {} paretoChart = null; }
}

function detectSiteId() {
  const n = (state.site?.name || '').toLowerCase();
  if (n.includes('olympus')) return 'olympus';
  if (n.includes('valles') || n.includes('marineris')) return 'valles';
  if (n.includes('gale')) return 'gale';
  return 'jezero';
}

export function readCurrentSavedBase() {
  const b = readSavedBase();
  if (!b) return null;
  const counts = {
    living: b.modules?.living || 0, solar_field: 0, kilopower: 0, battery: 0,
    shelter: 0, sanitation: 0, greenhouse: 0, workshop: 0, drill: 0
  };
  (b.extras || []).forEach(e => {
    if (e?.type && e.type in counts) counts[e.type] += 1;
  });
  const total = Object.values(counts).reduce((s, v) => s + v, 0);
  return total > 0 ? counts : null;
}

export function computeParetoFront(points) {
  const sorted = [...points].sort((a, b) =>
    (a.massTonnes - b.massTonnes) ||
    (b.survivalScore - a.survivalScore) ||
    ((a.radiationDoseMilliSv ?? 999) - (b.radiationDoseMilliSv ?? 999)) ||
    ((b.netKW ?? -999) - (a.netKW ?? -999))
  );
  const front = [];
  let maxSurv = -1;
  for (const pt of sorted) {
    if (pt.survivalScore > maxSurv) {
      front.push(pt);
      maxSurv = pt.survivalScore;
    }
  }
  return front;
}

export function runLocalGenetic({
  crew,
  objective,
  scenario,
  second_scenario = '',
  intensity = 0.65,
  second_intensity = null,
  duration_h,
  site_id,
  generations = 35,
  population = 40
}) {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const minLiving = Math.max(1, Math.ceil(crew / 6));
  const secondSc = (second_scenario && second_scenario !== scenario) ? second_scenario : '';
  const inten = Math.max(0.1, Math.min(1, Number(intensity) || 0.65));
  const inten2 = second_intensity === null || second_intensity === undefined
    ? inten
    : Math.max(0.1, Math.min(1, Number(second_intensity) || 0.6));
  const maxBound = Math.max(8, minLiving + 4);

  const randomGene = () => ({
    living: randInt(minLiving, minLiving + 2),
    solar_field: randInt(0, Math.max(5, minLiving + 2)),
    kilopower: randInt(0, Math.max(4, minLiving + 1)),
    battery: randInt(0, 5),
    shelter: randInt(0, Math.max(2, minLiving + 1)),
    sanitation: randInt(0, Math.max(2, Math.ceil(crew / 10))),
    greenhouse: randInt(0, 2),
    workshop: randInt(0, 1),
    drill: randInt(0, 1)
  });

  const evalGene = (g) => {
    const ev = evaluateBase(g, {
      crew,
      scenario,
      secondScenario: secondSc,
      intensity: inten,
      secondIntensity: inten2,
      durationH: duration_h,
      siteId: site_id
    });
    let fit;
    if (objective === 'mass') {
      const penalty = Math.max(0, 85 - ev.survivalScore) * 3.5;
      fit = ev.survivalScore * 1.2 - ev.massTonnes * 1.8 - ev.radiationDoseMilliSv * 10 - penalty;
    } else if (objective === 'safety') {
      fit = ev.survivalScore * 2.5 - ev.massTonnes * 0.15 - ev.radiationDoseMilliSv * 45;
    } else {
      fit = ev.survivalScore * 1.8 - ev.massTonnes * 0.75 - ev.radiationDoseMilliSv * 22;
    }
    return { fit, sim: ev };
  };

  let pop = Array.from({ length: population }, randomGene);
  let bestGene = pop[0];
  let bestEval = evalGene(bestGene);
  const history = [];
  const archive = new Map();
  const keys = Object.keys(bestGene);

  for (let gen = 1; gen <= generations; gen++) {
    const scored = pop.map(g => {
      const res = evalGene(g);
      const k = keys.map(key => g[key]).join(',');
      if (!archive.has(k)) {
        archive.set(k, {
          massTonnes: res.sim.massTonnes,
          survivalScore: res.sim.survivalScore,
          netKW: res.sim.netKW,
          radiationDoseMilliSv: res.sim.radiationDoseMilliSv,
          modules: { ...g }
        });
      }
      return { g, ...res };
    }).sort((a, b) => b.fit - a.fit);

    if (scored[0].fit > bestEval.fit) {
      bestEval = { fit: scored[0].fit, sim: scored[0].sim };
      bestGene = { ...scored[0].g };
    }
    history.push({
      generation: gen,
      bestFitness: +bestEval.fit.toFixed(2),
      survivalScore: bestEval.sim.survivalScore,
      massTonnes: bestEval.sim.massTonnes
    });

    const elites = scored.slice(0, Math.max(4, Math.floor(population / 5))).map(x => x.g);
    const nextPop = [...elites];
    while (nextPop.length < population) {
      const p1 = elites[randInt(0, elites.length - 1)];
      const p2 = elites[randInt(0, elites.length - 1)];
      const child = {};
      keys.forEach(k => { child[k] = rand() < 0.5 ? p1[k] : p2[k]; });
      const mk = keys[randInt(0, keys.length - 1)];
      const delta = rand() < 0.5 ? -1 : 1;
      child[mk] = Math.max(mk === 'living' ? minLiving : 0, Math.min(maxBound, child[mk] + delta));
      nextPop.push(child);
    }
    pop = nextPop;
  }

  const allPts = Array.from(archive.values());
  const pareto = computeParetoFront(allPts);

  // Для режимов «Баланс (Парето)» и «Минимум массы» выбираем финальное решение
  // строго среди точек Парето-фронта (чтобы оно гарантированно не доминировалось по массе и выживаемости)
  if ((objective === 'balanced' || objective === 'mass') && pareto.length) {
    let bestP = pareto[0];
    let bestPFit = -Infinity;
    for (const pt of pareto) {
      const { fit, sim } = evalGene(pt.modules);
      if (fit > bestPFit) {
        bestPFit = fit;
        bestP = { pt, sim, fit };
      }
    }
    bestGene = { ...bestP.pt.modules };
    bestEval = { fit: bestP.fit, sim: bestP.sim };
    if (history.length) {
      history[history.length - 1] = {
        ...history[history.length - 1],
        bestFitness: +bestP.fit.toFixed(2),
        survivalScore: bestP.sim.survivalScore,
        massTonnes: bestP.sim.massTonnes
      };
    }
  }

  const step = Math.max(1, Math.floor(allPts.length / 60));
  const candidates = allPts.filter((_, i) => i % step === 0).slice(0, 60);

  return {
    algorithm: 'evolutionary-genetic',
    engine: 'local-genetic',
    generations,
    population,
    objective,
    scenario,
    second_scenario: secondSc,
    intensity: inten,
    second_intensity: inten2,
    duration_h,
    site_id,
    crew,
    best_modules: bestGene,
    evaluation: bestEval.sim,
    history,
    pareto,
    candidates
  };
}

export function buildExplanation(result, userEval) {
  const m = result.best_modules || {};
  const ev = result.evaluation || {};
  const sc = result.scenario || 'dust';
  const sc2 = (result.second_scenario && result.second_scenario !== sc) ? result.second_scenario : '';
  const inten = Math.max(0.1, Math.min(1, Number(result.intensity ?? 0.65)));
  const inten2 = result.second_intensity === null || result.second_intensity === undefined
    ? inten
    : Math.max(0.1, Math.min(1, Number(result.second_intensity)));
  const intenPct = Math.round(inten * 100);
  const inten2Pct = Math.round(inten2 * 100);
  const crewN = Number(result.crew || state.habitat?.crew || 6);
  const siteName = SITE_LABELS[result.site_id] || state.site?.name || 'Jezero Crater';
  const kFor = s => (sc === s ? inten : (sc2 === s ? inten2 : 0));
  const scTitle = sc2
    ? `${SCENARIO_LABELS[sc]} (${intenPct}%) + ${SCENARIO_LABELS[sc2]} (${inten2Pct}%)`
    : `${SCENARIO_LABELS[sc] || sc} (${intenPct}%)`;
  const reasons = [];

  if (result.objective === 'mass') {
    reasons.push(`Режим «Минимум массы» (экипаж ${crewN} чел.): алгоритм удержал выживаемость ${ev.survivalScore}% при массе всего ${ev.massTonnes} т — каждый сэкономленный килограмм снижает стартовую массу топлива по формуле Циолковского.`);
  } else if (result.objective === 'safety') {
    reasons.push(`Режим «Максимум защиты» (экипаж ${crewN} чел.): приоритет отдан запасу прочности (${ev.survivalScore}%) и экранированию (доза ${ev.radiationDoseMilliSv} мЗв за ${result.duration_h || 24} ч).`);
  } else {
    reasons.push(`Режим «Баланс (Парето)» (экипаж ${crewN} чел.): выбрана точка на Парето-фронте с оптимальным соотношением массы (${ev.massTonnes} т) и выживаемости (${ev.survivalScore}%).`);
  }

  const parts = [];
  if (kFor('dust') > 0 || kFor('power') > 0) {
    if (m.kilopower > 0) parts.push(`${m.kilopower} × Ядерный реактор (${m.kilopower * 10} кВт) компенсируют падение солнечной генерации`);
    else if (m.battery > 0) parts.push(`батареи (${ev.totalBattKWh} кВт·ч) покрывают энергодефицит без лишних генераторов`);
  }
  if (kFor('radiation') > 0) {
    parts.push(`${m.shelter || 0} × Радиационное убежище снижают дозу по закону 0.4^N до ${ev.radiationDoseMilliSv} мЗв (вместимость ${(m.shelter || 0) * 6} чел.)`);
  }
  if (kFor('temperature') > 0) {
    parts.push(`учтён обогрев куполов (+${(4.5 * kFor('temperature')).toFixed(1)} кВт) с итоговым балансом ${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт`);
  }
  if (kFor('equipment') > 0) {
    parts.push(`заложен резерв генерации и систем жизнеобеспечения при отказе техники`);
  }
  if (parts.length) {
    const prefix = sc2 ? `Комбинированный сценарий «${scTitle}» (${siteName})` : `Сценарий «${scTitle}» (${siteName})`;
    reasons.push(`${prefix}: ${parts.join('; ')}.`);
  }

  if (userEval) {
    const dm = +(ev.massTonnes - userEval.massTonnes).toFixed(1);
    const ds = ev.survivalScore - userEval.survivalScore;
    if (dm < -0.5 && ds >= 0) {
      reasons.push(`По сравнению с вашей базой решение ИИ легче на ${Math.abs(dm)} т${ds > 0 ? ` и надёжнее на +${ds}%` : ' при той же безопасности'}.`);
    } else if (ds > 0) {
      reasons.push(`По сравнению с вашей базой выживаемость выросла на +${ds}% (${userEval.survivalScore}% → ${ev.survivalScore}%).`);
    } else if (dm < -0.5) {
      reasons.push(`Ваша база надёжна, но решение ИИ экономит ${Math.abs(dm)} т массы доставки.`);
    } else {
      reasons.push('Ваша текущая база уже очень близка к Парето-оптимуму — отличная инженерная работа!');
    }
  }
  return reasons.slice(0, 3);
}

export function applyOptimizedBase(bestModules) {
  const living = Math.max(1, Number(bestModules.living) || 1);
  let solarField = Math.max(0, Number(bestModules.solar_field) || 0);
  const kilopower = Math.max(0, Number(bestModules.kilopower) || 0);
  const battery = Math.max(0, Number(bestModules.battery) || 0);
  const shelter = Math.max(0, Number(bestModules.shelter) || 0);
  let sanitation = Math.max(0, Number(bestModules.sanitation) || 0);
  const greenhouse = Math.max(0, Number(bestModules.greenhouse) || 0);
  const workshop = Math.max(0, Number(bestModules.workshop) || 0);
  const drill = Math.max(0, Number(bestModules.drill) || 0);

  // Минимальные инженерные гарантии, чтобы база сразу проходила проверку «Сохранить»
  if (solarField === 0 && kilopower === 0) solarField = 1;
  if (sanitation === 0 && greenhouse === 0 && drill === 0) sanitation = 1;

  update('habitat.modules.living', living);
  update('habitat.modules.research', 0);
  update('habitat.modules.storage', 0);
  update('habitat.panels', solarField);
  update('habitat.batteryKWh', 120 + battery * 100);
  update('habitat.hasShelter', shelter > 0);
  update('habitat.shelterCount', shelter);
  update('habitat.hasKilopower', kilopower > 0);
  update('habitat.hasGreenhouse', greenhouse > 0);
  update('habitat.hasDrill', drill > 0);

  const GRID_X = 8;
  const NORTH_Z = -8;
  const SOUTH_Z = 9;

  const pos = {};
  const extras = [];
  const links = [];
  const linkSet = new Set();

  const addLink = (k1, k2, kind) => {
    if (!k1 || !k2 || k1 === k2) return;
    const norm = k1 < k2 ? `${k1}|${k2}|${kind}` : `${k2}|${k1}|${kind}`;
    if (linkSet.has(norm)) return;
    linkSet.add(norm);
    links.push([k1, k2, kind]);
  };

  const nearestKey = (x, z, candidateKeys) => {
    let best = candidateKeys[0];
    let bestD = Infinity;
    for (const k of candidateKeys) {
      const p = pos[k];
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { bestD = d; best = k; }
    }
    return best;
  };

  const hasCollision = (x, z, minDist = 6.8) =>
    Object.values(pos).some(p => Math.hypot(p.x - x, p.z - z) < minDist);

  const placeExtra = (type, x, z, ry = 0) => {
    let fx = Math.round(x * 10) / 10;
    let fz = Math.round(z * 10) / 10;
    let guard = 0;
    while (hasCollision(fx, fz) && guard < 24) {
      fx += (guard % 2 === 0 ? 1 : -1) * GRID_X * Math.ceil((guard + 1) / 2);
      guard++;
    }
    const key = `extra_${type}_${extras.length}`;
    extras.push({ key, type, x: fx, z: fz, ry });
    pos[key] = { x: fx, z: fz, ry };
    return key;
  };

  // 1. Центральная жилая ось (z = 0): жилые купола на ровной сетке с шагом 8 м
  const livingKeys = [];
  for (let i = 0; i < living; i++) {
    const key = `living_${i}`;
    const x = (i - (living - 1) / 2) * GRID_X;
    pos[key] = { x, z: 0, ry: 0 };
    livingKeys.push(key);
    if (i > 0) {
      addLink(livingKeys[i - 1], key, 'corridor');
      addLink(livingKeys[i - 1], key, 'power');
      addLink(livingKeys[i - 1], key, 'water');
    }
  }

  // 2. Северное герметичное крыло (z = -8, при переполнении z = -16):
  //    убежища, санитарные блоки, оранжереи, мастерские — строго над колонками жилой оси
  const pressurizedList = [
    ...Array(shelter).fill('shelter'),
    ...Array(sanitation).fill('sanitation'),
    ...Array(greenhouse).fill('greenhouse'),
    ...Array(workshop).fill('workshop')
  ];
  const colsPerRow = Math.max(living, 4);
  const northRow1Keys = [];
  const waterSourceKeys = [];

  pressurizedList.forEach((type, idx) => {
    const row = Math.floor(idx / colsPerRow);
    const col = idx % colsPerRow;
    const rowCount = Math.min(colsPerRow, pressurizedList.length - row * colsPerRow);
    const x = (col - (rowCount - 1) / 2) * GRID_X;
    const z = NORTH_Z - row * GRID_X;
    const key = placeExtra(type, x, z, 0);

    // Коридор и кабель строго по вертикали к ближайшему герметичному соседу (без пересечения куполов!)
    const anchorPool = row === 0 ? livingKeys : northRow1Keys;
    const anchor = nearestKey(pos[key].x, pos[key].z, anchorPool);
    addLink(anchor, key, 'corridor');
    addLink(anchor, key, 'power');
    if (type === 'sanitation' || type === 'greenhouse') {
      addLink(anchor, key, 'water');
      waterSourceKeys.push(key);
    }
    if (row === 0) northRow1Keys.push(key);
  });

  // 3. Южная энергетическая и промышленная зона (z = +9, переполнение z = +17):
  //    реакторы, солнечные поля, аккумуляторы, буровая ISRU
  const energyList = [
    ...Array(kilopower).fill('kilopower'),
    ...Array(solarField).fill('solar_field'),
    ...Array(battery).fill('battery'),
    ...Array(drill).fill('drill')
  ];
  const southCols = Math.max(living, 4);
  const powerSourceKeys = [];

  energyList.forEach((type, idx) => {
    const row = Math.floor(idx / southCols);
    const col = idx % southCols;
    const rowCount = Math.min(southCols, energyList.length - row * southCols);
    const x = (col - (rowCount - 1) / 2) * GRID_X;
    const z = SOUTH_Z + row * GRID_X;
    const key = placeExtra(type, x, z, 0);

    const anchor = nearestKey(pos[key].x, pos[key].z, livingKeys);
    addLink(anchor, key, 'power');
    if (type === 'kilopower' || type === 'solar_field' || type === 'battery') {
      powerSourceKeys.push(key);
    }
    if (type === 'drill') {
      addLink(anchor, key, 'water');
      waterSourceKeys.push(key);
    }
  });

  // Гарантируем, что living_0 (а через магистраль — все living_i) подключён и к питанию, и к воде
  if (powerSourceKeys.length) {
    const pHub = nearestKey(pos.living_0.x, pos.living_0.z, powerSourceKeys);
    addLink(pHub, 'living_0', 'power');
  }
  if (waterSourceKeys.length) {
    const wHub = nearestKey(pos.living_0.x, pos.living_0.z, waterSourceKeys);
    addLink(wHub, 'living_0', 'water');
  }

  // 4. Посадочная площадка (дрон-порт) — вынесена в чистый угол с запасом от всех модулей
  const minX = Math.min(...Object.values(pos).map(p => p.x));
  const dpKey = placeExtra('droneport', minX - 9, SOUTH_Z, 0);
  const dpAnchor = nearestKey(pos[dpKey].x, pos[dpKey].z, livingKeys);
  addLink(dpAnchor, dpKey, 'power');

  const corridorCount = links.filter(l => l[2] === 'corridor').length;
  update('habitat.modules.corridor', corridorCount);

  writeSavedBase({
    savedAt: new Date().toISOString(),
    modules: { living, research: 0, storage: 0 },
    extras,
    links,
    pos
  });
}

function deltaHtml(val, baseVal, unit, lowerIsBetter = false) {
  if (baseVal === null || baseVal === undefined || val === null || val === undefined) return '';
  const diff = +(val - baseVal).toFixed(2);
  if (Math.abs(diff) < 0.05) return '<span class="opt-delta neu">0</span>';
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? '+' : '';
  return `<span class="opt-delta ${good ? 'good' : 'bad'}">${sign}${diff}${unit ? ' ' + unit : ''}</span>`;
}

function fmtAutonomy(ev) {
  if (!ev) return '—';
  if (ev.netKW >= 0 || ev.hoursToPowerLoss === null) return '∞ (профицит)';
  return `${f1(ev.hoursToPowerLoss)} ч`;
}

export function renderOptimization(root) {
  disposeOptimization();

  let selectedObjective = ['mass', 'safety', 'balanced'].includes(state.optimization.objective)
    ? state.optimization.objective
    : 'balanced';
  let selectedScenario = state.stress?.scenario || 'dust';
  let selectedSecondScenario = (window.__stressSecondScenario && window.__stressSecondScenario !== selectedScenario)
    ? window.__stressSecondScenario
    : '';
  let selectedIntensity = Math.round(Math.max(0.1, Math.min(1, Number(state.stress?.intensity ?? 0.6))) * 20) / 20;
  let selectedSecondIntensity = Math.round(Math.max(0.1, Math.min(1, Number(window.__stressSecondIntensity ?? 0.6))) * 20) / 20;
  let selectedDuration = [24, 48, 72].includes(Number(state.stress?.durationH)) ? Number(state.stress.durationH) : 24;
  let selectedCrew = Math.max(2, Math.min(24, Number(state.habitat?.crew) || 6));
  const siteId = detectSiteId();

  const fmtActiveSummary = () => {
    const p1 = `${SCENARIO_LABELS[selectedScenario]} (${Math.round(selectedIntensity * 100)}%)`;
    const scStr = selectedSecondScenario
      ? `${p1} + ${SCENARIO_LABELS[selectedSecondScenario]} (${Math.round(selectedSecondIntensity * 100)}%)`
      : p1;
    return `📍 ${SITE_LABELS[siteId] || state.site.name} · ${scStr}`;
  };

  root.innerHTML = `
    <div class="opt-header">
      <div>
        <div class="ac-eyebrow">QYZYL · ЭВОЛЮЦИОННЫЙ ОПТИМИЗАТОР</div>
        <h2>Эволюционная оптимизация (Генетический алгоритм)</h2>
        <p class="opt-sub">Многокритериальный поиск оптимальной конфигурации базы: 35 поколений × 40 особей с кроссовером, мутацией и построением Парето-фронта.</p>
      </div>
    </div>

    <section class="card opt-controls-card">
      <div class="opt-presets" id="opt-presets" role="radiogroup" aria-label="Цель оптимизации">
        ${OBJECTIVES.map(o => `
          <button type="button" class="opt-preset ${o.id === selectedObjective ? 'is-active' : ''}" data-obj="${o.id}">
            <span class="opt-preset-icon">${o.icon}</span>
            <span class="opt-preset-text">
              <strong>${esc(o.title)}</strong>
              <small>${esc(o.sub)}</small>
            </span>
          </button>
        `).join('')}
      </div>

      <div class="opt-params-grid">
        <div class="opt-param">
          <label for="opt-scenario">Стресс-сценарий</label>
          <select id="opt-scenario">
            ${Object.entries(SCENARIO_LABELS).map(([id, label]) => `<option value="${id}" ${id === selectedScenario ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select>
        </div>

        <div class="opt-param opt-param-slider">
          <div class="opt-param-head">
            <label for="opt-intensity">Интенсивность</label>
            <span class="opt-val-pill" id="opt-intensity-val">${Math.round(selectedIntensity * 100)}%</span>
          </div>
          <div class="opt-slider-box">
            <input type="range" id="opt-intensity" min="10" max="100" step="5" value="${Math.round(selectedIntensity * 100)}">
          </div>
        </div>

        <div class="opt-param">
          <label for="opt-duration">Длительность</label>
          <select id="opt-duration">
            <option value="24" ${selectedDuration === 24 ? 'selected' : ''}>24 ч (1 сутки)</option>
            <option value="48" ${selectedDuration === 48 ? 'selected' : ''}>48 ч (2 суток)</option>
            <option value="72" ${selectedDuration === 72 ? 'selected' : ''}>72 ч (3 суток)</option>
          </select>
        </div>

        <div class="opt-param">
          <label for="opt-second-scenario">Второе событие</label>
          <select id="opt-second-scenario">
            <option value="" ${!selectedSecondScenario ? 'selected' : ''}>Нет</option>
            ${Object.entries(SCENARIO_LABELS).map(([id, label]) => `<option value="${id}" ${id === selectedSecondScenario ? 'selected' : ''} ${id === selectedScenario ? 'disabled' : ''}>${esc(label)}</option>`).join('')}
          </select>
        </div>

        <div class="opt-param opt-param-slider ${selectedSecondScenario ? '' : 'is-disabled'}" id="opt-second-intensity-wrap">
          <div class="opt-param-head">
            <label for="opt-second-intensity">Интенсивность второго события</label>
            <span class="opt-val-pill" id="opt-second-intensity-val">${selectedSecondScenario ? `${Math.round(selectedSecondIntensity * 100)}%` : '—'}</span>
          </div>
          <div class="opt-slider-box">
            <input type="range" id="opt-second-intensity" min="10" max="100" step="5" value="${Math.round(selectedSecondIntensity * 100)}" ${selectedSecondScenario ? '' : 'disabled'}>
          </div>
        </div>

        <div class="opt-param opt-param-crew">
          <label>Экипаж</label>
          <div class="opt-crew-stepper" role="group" aria-label="Количество людей (Экипаж)">
            <button type="button" class="opt-step-btn" id="opt-crew-dec" aria-label="Уменьшить экипаж">−</button>
            <span class="opt-crew-readout"><b id="opt-crew-val">${selectedCrew}</b> <small>чел.</small></span>
            <button type="button" class="opt-step-btn" id="opt-crew-inc" aria-label="Увеличить экипаж">+</button>
          </div>
        </div>
      </div>

      <div class="opt-action-bar">
        <div class="opt-active-summary" id="opt-active-summary">${esc(fmtActiveSummary())}</div>
        <button type="button" class="button opt-run-btn" id="opt-run-btn">Запустить эволюцию</button>
      </div>
    </section>

    <div id="opt-workspace"></div>
  `;

  const syncBadge = (isOnline) => {
    window.__qyzylBackendOnline = isOnline;
    window.__syncGlobalApiDot?.(isOnline);
  };
  checkBackendHealth().then(h => syncBadge(Boolean(h && h.status === 'ok')));

  const sc1El = root.querySelector('#opt-scenario');
  const sc2El = root.querySelector('#opt-second-scenario');
  const durEl = root.querySelector('#opt-duration');
  const intEl = root.querySelector('#opt-intensity');
  const intValEl = root.querySelector('#opt-intensity-val');
  const int2Wrap = root.querySelector('#opt-second-intensity-wrap');
  const int2El = root.querySelector('#opt-second-intensity');
  const int2ValEl = root.querySelector('#opt-second-intensity-val');
  const summaryEl = root.querySelector('#opt-active-summary');
  const crewValEl = root.querySelector('#opt-crew-val');
  const crewDecEl = root.querySelector('#opt-crew-dec');
  const crewIncEl = root.querySelector('#opt-crew-inc');
  const runBtn = root.querySelector('#opt-run-btn');
  const workspace = root.querySelector('#opt-workspace');

  const syncSecondSliderState = () => {
    const active = Boolean(selectedSecondScenario);
    int2El.disabled = !active;
    int2Wrap.classList.toggle('is-disabled', !active);
    int2ValEl.textContent = active ? `${Math.round(selectedSecondIntensity * 100)}%` : '—';
    if (summaryEl) summaryEl.textContent = fmtActiveSummary();
  };

  const syncSecondOptions = () => {
    selectedScenario = sc1El.value;
    Array.from(sc2El.options).forEach(opt => {
      opt.disabled = opt.value !== '' && opt.value === selectedScenario;
    });
    if (sc2El.value === selectedScenario) {
      sc2El.value = '';
      selectedSecondScenario = '';
    }
    syncSecondSliderState();
    refreshCustomSelects();
  };

  sc1El.onchange = () => {
    syncSecondOptions();
    update('stress.scenario', selectedScenario);
    window.__stressSecondScenario = sc2El.value;
  };
  sc2El.onchange = () => {
    selectedSecondScenario = sc2El.value === selectedScenario ? '' : sc2El.value;
    window.__stressSecondScenario = selectedSecondScenario;
    syncSecondSliderState();
  };
  durEl.onchange = () => {
    selectedDuration = Number(durEl.value) || 24;
    update('stress.durationH', selectedDuration);
  };
  intEl.oninput = () => {
    const pct = Math.max(10, Math.min(100, Number(intEl.value) || 60));
    selectedIntensity = pct / 100;
    intValEl.textContent = `${pct}%`;
    update('stress.intensity', selectedIntensity);
    if (summaryEl) summaryEl.textContent = fmtActiveSummary();
  };
  int2El.oninput = () => {
    const pct = Math.max(10, Math.min(100, Number(int2El.value) || 60));
    selectedSecondIntensity = pct / 100;
    int2ValEl.textContent = `${pct}%`;
    window.__stressSecondIntensity = selectedSecondIntensity;
    if (summaryEl) summaryEl.textContent = fmtActiveSummary();
  };

  const setCrew = (next) => {
    selectedCrew = Math.max(2, Math.min(24, next));
    crewValEl.textContent = String(selectedCrew);
    crewDecEl.disabled = selectedCrew <= 2;
    crewIncEl.disabled = selectedCrew >= 24;
    update('habitat.crew', selectedCrew);
    update('resources.crew', selectedCrew);
  };
  crewDecEl.disabled = selectedCrew <= 2;
  crewIncEl.disabled = selectedCrew >= 24;
  crewDecEl.onclick = () => setCrew(selectedCrew - 1);
  crewIncEl.onclick = () => setCrew(selectedCrew + 1);

  const executeOptimization = async () => {
    selectedScenario = sc1El.value;
    selectedSecondScenario = sc2El.value === selectedScenario ? '' : sc2El.value;
    selectedDuration = Number(durEl.value) || 24;
    selectedIntensity = Math.max(0.1, Math.min(1, (Number(intEl.value) || 60) / 100));
    selectedSecondIntensity = Math.max(0.1, Math.min(1, (Number(int2El.value) || 60) / 100));

    update('optimization.objective', selectedObjective);
    update('stress.scenario', selectedScenario);
    update('stress.intensity', selectedIntensity);
    update('stress.durationH', selectedDuration);
    window.__stressSecondScenario = selectedSecondScenario;
    window.__stressSecondIntensity = selectedSecondIntensity;

    runBtn.disabled = true;
    runBtn.textContent = translateText('Эволюция поколений…');

    const payload = {
      crew: selectedCrew,
      objective: selectedObjective,
      scenario: selectedScenario,
      second_scenario: selectedSecondScenario,
      intensity: selectedIntensity,
      second_intensity: selectedSecondScenario ? selectedSecondIntensity : null,
      duration_h: selectedDuration,
      generations: 35,
      population: 40,
      site_id: siteId
    };

    let result = await optimizeBaseRemote(payload);
    if (result && result.best_modules) {
      result.engine = 'fastapi-genetic';
      result.scenario = selectedScenario;
      result.second_scenario = selectedSecondScenario;
      result.intensity = selectedIntensity;
      result.second_intensity = selectedSecondIntensity;
      result.duration_h = selectedDuration;
      result.site_id = siteId;
      result.crew = selectedCrew;
      if (!Array.isArray(result.pareto) || !result.pareto.length) {
        const localAux = runLocalGenetic(payload);
        const bestPt = {
          massTonnes: result.evaluation.massTonnes,
          survivalScore: result.evaluation.survivalScore,
          netKW: result.evaluation.netKW,
          radiationDoseMilliSv: result.evaluation.radiationDoseMilliSv,
          modules: { ...result.best_modules }
        };
        const merged = [...localAux.candidates, ...localAux.pareto, bestPt];
        result.pareto = computeParetoFront(merged);
        result.candidates = localAux.candidates;
      }
      // Гарантируем, что в режимах Парето/массы точка решения ИИ лежит на Парето-фронте
      if (selectedObjective === 'balanced' || selectedObjective === 'mass') {
        const onFront = result.pareto.some(
          p => Math.abs(p.massTonnes - result.evaluation.massTonnes) < 0.05 && p.survivalScore === result.evaluation.survivalScore
        );
        if (!onFront && result.pareto.length) {
          const sameSurv = result.pareto.find(p => p.survivalScore >= result.evaluation.survivalScore) || result.pareto[result.pareto.length - 1];
          if (sameSurv?.modules) {
            result.best_modules = { ...sameSurv.modules };
            result.evaluation = evaluateBase(sameSurv.modules, {
              crew: selectedCrew,
              scenario: selectedScenario,
              secondScenario: selectedSecondScenario,
              intensity: selectedIntensity,
              secondIntensity: selectedSecondIntensity,
              durationH: selectedDuration,
              siteId
            });
          }
        }
      }
      syncBadge(true);
    } else {
      result = runLocalGenetic(payload);
      syncBadge(false);
    }

    update('optimization.result', result);
    runBtn.disabled = false;
    runBtn.textContent = translateText('Запустить эволюцию');
    paintWorkspace(workspace, result);
  };

  root.querySelectorAll('[data-obj]').forEach(btn => {
    btn.onclick = () => {
      selectedObjective = btn.dataset.obj;
      root.querySelectorAll('[data-obj]').forEach(b => b.classList.toggle('is-active', b.dataset.obj === selectedObjective));
      executeOptimization();
    };
  });

  runBtn.onclick = executeOptimization;

  const prev = state.optimization.result;
  const sameParams = prev?.best_modules && Array.isArray(prev?.pareto) &&
    prev.crew === selectedCrew &&
    prev.scenario === selectedScenario &&
    (prev.second_scenario || '') === selectedSecondScenario &&
    Math.abs((prev.intensity ?? 0.6) - selectedIntensity) < 0.02 &&
    Math.abs((prev.second_intensity ?? 0.6) - selectedSecondIntensity) < 0.02;

  if (sameParams) {
    paintWorkspace(workspace, prev);
  } else {
    executeOptimization();
  }
}

function paintWorkspace(host, result) {
  disposeOptimization();

  const m = result.best_modules;
  const ev = result.evaluation;
  const userMods = readCurrentSavedBase();
  const userEval = userMods
    ? evaluateBase(userMods, {
        crew: result.crew || Number(state.habitat.crew) || 6,
        scenario: result.scenario || state.stress?.scenario || 'dust',
        secondScenario: result.second_scenario || '',
        intensity: Number(result.intensity ?? 0.65),
        secondIntensity: result.second_intensity ?? result.intensity ?? 0.6,
        durationH: result.duration_h || 24,
        siteId: result.site_id || detectSiteId()
      })
    : null;

  const reasons = buildExplanation(result, userEval);
  const allModKeys = Object.keys(MODULE_LABELS).filter(k => (m[k] || 0) > 0 || (userMods?.[k] || 0) > 0);

  host.innerHTML = `
    <div class="grid grid-2 opt-charts-grid">
      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">Сходимость поколений</div>
            <div class="card-sub">Как по поколениям (1 → ${result.generations || 35}) растёт выживаемость и снижается масса базы</div>
          </div>
        </div>
        <div class="opt-chart-box"><canvas id="opt-conv-chart"></canvas></div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">Парето-фронт: масса и выживаемость</div>
            <div class="card-sub">Ось X — масса (т), ось Y — выживаемость (%) · сравнение вариантов и вашей базы</div>
          </div>
          <span class="tag">${pluralPareto((result.pareto || []).length)}</span>
        </div>
        <div class="opt-chart-box"><canvas id="opt-pareto-chart"></canvas></div>
      </section>
    </div>

    <div class="grid grid-2 opt-compare-layout">
      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">Моя база vs Решение ИИ</div>
            <div class="card-sub">${userEval ? 'Сравнение вашей 3D-базы с оптимальной конфигурацией в тех же условиях' : 'Соберите и сохраните базу в 3D-конструкторе, чтобы увидеть дельту сравнения'}</div>
          </div>
          ${userEval ? '' : '<button type="button" class="button button-quiet" id="opt-open-ares-empty">Открыть 3D-конструктор</button>'}
        </div>

        <table class="table opt-diff-table">
          <thead>
            <tr>
              <th>ПОКАЗАТЕЛЬ</th>
              <th>МОЯ БАЗА</th>
              <th>РЕШЕНИЕ ИИ</th>
              <th>ДЕЛЬТА</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Масса базы</td>
              <td>${userEval ? `${f1(userEval.massTonnes)} т` : '—'}</td>
              <td><strong>${f1(ev.massTonnes)} т</strong></td>
              <td>${userEval ? deltaHtml(ev.massTonnes, userEval.massTonnes, 'т', true) : '—'}</td>
            </tr>
            <tr>
              <td>Энергобаланс</td>
              <td>${userEval ? `${userEval.netKW >= 0 ? '+' : ''}${f1(userEval.netKW)} кВт` : '—'}</td>
              <td><strong class="${ev.netKW >= 0 ? 'good' : 'bad'}">${ev.netKW >= 0 ? '+' : ''}${f1(ev.netKW)} кВт</strong></td>
              <td>${userEval ? deltaHtml(ev.netKW, userEval.netKW, 'кВт', false) : '—'}</td>
            </tr>
            <tr>
              <td>Автономность батарей</td>
              <td>${fmtAutonomy(userEval)}</td>
              <td><strong>${fmtAutonomy(ev)}</strong></td>
              <td>${ev.netKW >= 0 ? '<span class="opt-delta good">Запас</span>' : (userEval && userEval.hoursToPowerLoss != null && ev.hoursToPowerLoss != null ? deltaHtml(ev.hoursToPowerLoss, userEval.hoursToPowerLoss, 'ч', false) : '—')}</td>
            </tr>
            <tr>
              <td>Доза радиации</td>
              <td>${userEval ? `${userEval.radiationDoseMilliSv} мЗв` : '—'}</td>
              <td><strong>${ev.radiationDoseMilliSv} мЗв</strong></td>
              <td>${userEval ? deltaHtml(ev.radiationDoseMilliSv, userEval.radiationDoseMilliSv, 'мЗв', true) : '—'}</td>
            </tr>
            <tr>
              <td>Выживаемость</td>
              <td>${userEval ? `${userEval.survivalScore}%` : '—'}</td>
              <td><strong class="${ev.survivalScore >= 85 ? 'good' : 'warn'}">${ev.survivalScore}%</strong></td>
              <td>${userEval ? deltaHtml(ev.survivalScore, userEval.survivalScore, '%', false) : '—'}</td>
            </tr>
          </tbody>
        </table>

        <div class="ac-subtitle" style="margin-top:16px">Состав модулей</div>
        <div class="opt-mods-grid">
          ${allModKeys.map(k => {
            const u = userMods?.[k] || 0;
            const ai = m[k] || 0;
            const changed = userMods && u !== ai;
            return `
              <div class="opt-mod-pill ${changed ? 'is-diff' : ''}">
                <span>${esc(MODULE_LABELS[k])}</span>
                <b>${userMods ? `${u} → ` : ''}${ai} шт.</b>
              </div>`;
          }).join('')}
        </div>
      </section>

      <section class="card opt-explain-card">
        <div class="card-head">
          <div>
            <div class="card-title">Почему ИИ выбрал именно так</div>
            <div class="card-sub">Физическое обоснование под локацию, сценарий и выбранную цель</div>
          </div>
        </div>
        <ul class="opt-reasons">
          ${reasons.map(r => `<li>${esc(r)}</li>`).join('')}
        </ul>
        <div class="opt-summary-box">
          <div><span>Выработка</span><b>${f1(ev.generationKW)} кВт</b></div>
          <div><span>Нагрузка</span><b>${f1(ev.loadKW)} кВт</b></div>
          <div><span>Батареи</span><b>${ev.totalBattKWh} кВт·ч</b></div>
        </div>
        <div class="opt-apply-wrap">
          <button type="button" class="button full" id="apply-candidate">Применить в 3D-конструктор →</button>
          <p class="footnote" style="margin:8px 0 0">Сохранит найденную конфигурацию (с коридорами, кабелями и трубами) и сразу откроет её в 3D-конструкторе.</p>
        </div>
      </section>
    </div>
  `;

  const emptyBtn = host.querySelector('#opt-open-ares-empty');
  if (emptyBtn) emptyBtn.onclick = () => { location.hash = 'ares'; };

  host.querySelector('#apply-candidate').onclick = () => {
    applyOptimizedBase(m);
    location.hash = 'ares';
  };

  mountCharts(host, result, userEval);
}

function mountCharts(host, result, userEval) {
  if (!window.Chart) return;
  const hist = result.history || [];

  // 1. График сходимости поколений: Выживаемость (%) + Масса (т)
  const convCanvas = host.querySelector('#opt-conv-chart');
  if (convCanvas && hist.length) {
    convChart = new Chart(convCanvas, {
      type: 'line',
      data: {
        labels: hist.map(h => `Пок. ${h.generation}`),
        datasets: [
          {
            label: 'Выживаемость (%)',
            data: hist.map(h => h.survivalScore),
            borderColor: '#4ade80',
            backgroundColor: 'rgba(74,222,128,0.12)',
            pointBackgroundColor: '#4ade80',
            pointStyle: 'circle',
            yAxisID: 'y',
            fill: true,
            tension: 0.3,
            borderWidth: 2.2,
            pointRadius: 0
          },
          {
            label: 'Масса базы (т)',
            data: hist.map(h => h.massTonnes),
            borderColor: '#FF682D',
            backgroundColor: 'rgba(255,104,45,0.1)',
            pointBackgroundColor: '#FF682D',
            pointStyle: 'circle',
            yAxisID: 'y1',
            fill: false,
            tension: 0.3,
            borderWidth: 2.2,
            borderDash: [5, 4],
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: { color: '#e6ddd9', font: { size: 11 }, usePointStyle: true, boxWidth: 9, padding: 16 }
          },
          tooltip: {
            backgroundColor: 'rgba(8,9,13,0.95)',
            borderColor: 'rgba(255,255,255,0.14)',
            borderWidth: 1,
            titleColor: '#fff5f2',
            bodyColor: '#e6ddd9',
            padding: { top: 10, bottom: 10, left: 12, right: 12 },
            cornerRadius: 10,
            usePointStyle: true,
            boxWidth: 8,
            boxHeight: 8,
            boxPadding: 8,
            callbacks: {
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
              labelColor: ctx => ({
                borderColor: ctx.dataset.borderColor,
                backgroundColor: ctx.dataset.borderColor,
                borderWidth: 1.5
              })
            }
          }
        },
        scales: {
          x: { ticks: { color: '#8a807c', maxTicksLimit: 7, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
          y: {
            position: 'left',
            min: 0,
            max: 105,
            title: { display: true, text: '%', color: '#4ade80', font: { size: 10 } },
            ticks: { color: '#86efac', font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.05)' }
          },
          y1: {
            position: 'right',
            title: { display: true, text: 'т', color: '#FF682D', font: { size: 10 } },
            ticks: { color: '#ff966b', font: { size: 10 } },
            grid: { drawOnChartArea: false }
          }
        }
      }
    });
  }

  // 2. Парето-фронт (Scatter): X = Масса (т), Y = Выживаемость (%)
  const paretoCanvas = host.querySelector('#opt-pareto-chart');
  if (paretoCanvas) {
    const candidates = (result.candidates || []).map(p => ({ x: p.massTonnes, y: p.survivalScore }));
    const paretoPts = (result.pareto || []).map(p => ({ x: p.massTonnes, y: p.survivalScore }));
    const bestPt = [{ x: result.evaluation.massTonnes, y: result.evaluation.survivalScore }];

    const datasets = [
      {
        label: 'Варианты эволюции',
        data: candidates,
        backgroundColor: 'rgba(148,163,184,0.38)',
        borderColor: 'rgba(148,163,184,0.55)',
        pointRadius: 3.5,
        pointHoverRadius: 5,
        order: 3
      },
      {
        label: 'Парето-фронт',
        data: paretoPts,
        showLine: true,
        borderColor: '#FF682D',
        backgroundColor: '#FF682D',
        borderWidth: 2.5,
        tension: 0.12,
        pointRadius: 5.5,
        pointHoverRadius: 7,
        order: 2
      },
      {
        label: 'Решение ИИ',
        data: bestPt,
        backgroundColor: '#4ade80',
        borderColor: '#ffffff',
        borderWidth: 2,
        pointRadius: 8,
        pointHoverRadius: 9.5,
        pointStyle: 'star',
        order: 1
      }
    ];

    if (userEval) {
      datasets.push({
        label: 'Моя база',
        data: [{ x: userEval.massTonnes, y: userEval.survivalScore }],
        backgroundColor: '#38bdf8',
        borderColor: '#ffffff',
        borderWidth: 2,
        pointRadius: 7,
        pointHoverRadius: 9,
        pointStyle: 'rectRot'
      });
    }

    paretoChart = new Chart(paretoCanvas, {
      type: 'scatter',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: '#e6ddd9', font: { size: 11 }, usePointStyle: true, boxWidth: 9, padding: 14 }
          },
          tooltip: {
            backgroundColor: 'rgba(8,9,13,0.95)',
            borderColor: 'rgba(255,255,255,0.14)',
            borderWidth: 1,
            titleColor: '#fff5f2',
            bodyColor: '#e6ddd9',
            padding: { top: 10, bottom: 10, left: 12, right: 12 },
            cornerRadius: 10,
            usePointStyle: true,
            boxWidth: 8,
            boxHeight: 8,
            boxPadding: 8,
            callbacks: {
              label: ctx => `${ctx.dataset.label}: масса ${ctx.parsed.x} т · выживаемость ${ctx.parsed.y}%`
            }
          }
        },
        scales: {
          x: {
            title: { display: true, text: 'Масса базы (т)', color: '#a89f9b', font: { size: 11 } },
            ticks: { color: '#9c928e', font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.05)' }
          },
          y: {
            min: 0,
            max: 105,
            title: { display: true, text: 'Выживаемость (%)', color: '#a89f9b', font: { size: 11 } },
            ticks: { color: '#9c928e', font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.05)' }
          }
        }
      }
    });
  }
}
