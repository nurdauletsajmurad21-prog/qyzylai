import { readSavedBase, type SavedBase } from '@legacy/base-store.js';
import { evaluateBase, type BaseEvaluation } from '@legacy/models.js';
import type { Locale, RouteId } from './i18n';

const PROJECT_KEY = 'aresplan-project-v2';

export interface SiteSuitabilityScores {
  slope: number;
  ice: number;
  elevation: number;
  solar: number;
  radiation: number;
}

export interface SiteState {
  latitude: number;
  longitude: number;
  name: string;
  isCustom?: boolean;
  presetKey?: string | null;
  elevationM?: number | null;
  elevationSource?: string | null;
  slopeDeg?: number | null;
  slopeMaxDeg?: number | null;
  roughnessM?: number | null;
  slopeLabel?: string | null;
  ice?: string | null;
  geology?: string | null;
  solarW?: number | null;
  radiationMSvYear?: number | null;
  radiationMSvDay?: number | null;
  suitabilityPct?: number | null;
  suitabilityVerdict?: string | null;
  suitabilityScores?: SiteSuitabilityScores | null;
}

export interface LastOptimizationSnapshot {
  objective: string;
  scenario: string;
  secondScenario: string;
  intensity: number;
  secondIntensity: number;
  durationH: number;
  crew: number;
  engine: string;
  paretoCount: number;
  bestMassTonnes: number;
  bestSurvivalScore: number;
  bestNetKW: number;
  bestRadMSv: number;
  bestModules: Record<string, number>;
  addedInfrastructure: Array<{ type: string; count: number }>;
  mlMeta?: {
    modelName: string;
    r2: number | null;
    mae: number | null;
    cvMae: number | null;
    samples: number;
    screenedCandidates: number | null;
    inferenceMs: number | null;
    topFeatures: Array<{ feature: string; importancePct: number }>;
  } | null;
  updatedAt: string;
}

export interface LastStressTestSnapshot {
  scenario: string;
  secondScenario: string;
  scenarioLabel: string;
  intensity: number;
  secondIntensity: number;
  durationH: number;
  crew: number;
  powerSave: boolean;
  survivalScore: number;
  minBatteryPct: number;
  cumulativeRadMSv: number;
  hoursToPowerLoss: number | null;
  netKW: number;
  equipmentAvailablePct: number;
  issues: string[];
  criticalEvents: Array<{ hour: number; level: string; message: string }>;
  updatedAt: string;
}

export interface ProjectState {
  project: { id: string; name: string; updatedAt: string | null };
  site: SiteState;
  habitat: {
    crew: number;
    panels: number;
    shieldingM: number;
    batteryKWh: number;
    modules: { living: number; research: number; storage: number; corridor: number };
  };
  stress: {
    scenario: string;
    secondScenario?: string;
    intensity: number;
    secondIntensity?: number;
    durationH: number;
    powerSave?: boolean;
  };
  resources: {
    crew: number;
    durationDays: number;
    waterLPerPersonDay: number;
    oxygenKgPerPersonDay: number;
    foodKgPerPersonDay: number;
  };
  lastOptimization?: LastOptimizationSnapshot | null;
  lastStressTest?: LastStressTestSnapshot | null;
}

const DEFAULT_PROJECT: ProjectState = {
  project: { id: 'QYZYL-01', name: 'QYZYL-01', updatedAt: null },
  site: { latitude: 18.38, longitude: 77.58, name: 'Jezero Crater', elevationM: -2600 },
  habitat: {
    crew: 6,
    panels: 0,
    shieldingM: 1.6,
    batteryKWh: 120,
    modules: { living: 0, research: 0, storage: 0, corridor: 0 },
  },
  stress: { scenario: 'dust', intensity: 0.65, durationH: 24 },
  resources: {
    crew: 6,
    durationDays: 500,
    waterLPerPersonDay: 25,
    oxygenKgPerPersonDay: 0.84,
    foodKgPerPersonDay: 1.8,
  },
  lastOptimization: null,
  lastStressTest: null,
};

export function readProjectState(): ProjectState {
  try {
    const raw = JSON.parse(localStorage.getItem(PROJECT_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_PROJECT);
    return {
      ...structuredClone(DEFAULT_PROJECT),
      ...raw,
      project: { ...DEFAULT_PROJECT.project, ...(raw.project || {}) },
      site: { ...DEFAULT_PROJECT.site, ...(raw.site || {}) },
      habitat: {
        ...DEFAULT_PROJECT.habitat,
        ...(raw.habitat || {}),
        modules: { ...DEFAULT_PROJECT.habitat.modules, ...(raw.habitat?.modules || {}) },
      },
      stress: { ...DEFAULT_PROJECT.stress, ...(raw.stress || {}) },
      resources: { ...DEFAULT_PROJECT.resources, ...(raw.resources || {}) },
      lastOptimization: raw.lastOptimization ?? null,
      lastStressTest: raw.lastStressTest ?? null,
    };
  } catch {
    return structuredClone(DEFAULT_PROJECT);
  }
}

export function writeProjectState(next: ProjectState) {
  try {
    next.project.updatedAt = new Date().toISOString();
    localStorage.setItem(PROJECT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
}

const PRESET_SITES: Record<string, { name: string; elevationM: number }> = {
  jezero: { name: 'Jezero Crater', elevationM: -2600 },
  olympus: { name: 'Olympus Mons', elevationM: 21290 },
  valles: { name: 'Valles Marineris', elevationM: -9000 },
  gale: { name: 'Gale Crater', elevationM: -4500 },
};

const ALL_22_MODULE_TYPES = [
  'living',
  'research',
  'storage',
  'solar_field',
  'kilopower',
  'battery',
  'radiator',
  'shelter',
  'sanitation',
  'greenhouse',
  'workshop',
  'gym',
  'junction',
  'drill',
  'regolith',
  'sabatier',
  'garage',
  'charger',
  'droneport',
  'blast_wall',
  'weather',
  'telescope',
] as const;

const ROUTE_TITLES: Record<Locale, Record<RouteId, string>> = {
  ru: {
    dashboard: 'Обзор',
    academy: 'Академия',
    atlas: 'Анализ рельефа',
    ares: 'Конструктор',
    argus: 'Стресс-тест',
    optimization: 'ИИ-оптимизация',
  },
  kk: {
    dashboard: 'Шолу',
    academy: 'Академия',
    atlas: 'Рельеф талдауы',
    ares: 'Конструктор',
    argus: 'Стресс-тест',
    optimization: 'AI-оңтайландыру',
  },
  en: {
    dashboard: 'Overview',
    academy: 'Academy',
    atlas: 'Terrain Analysis',
    ares: '3D Designer',
    argus: 'Stress Test',
    optimization: 'AI Optimization',
  },
};

function detectPresetId(site: SiteState): string | null {
  if (site.isCustom === true) return null;
  if (site.presetKey && site.presetKey in PRESET_SITES) return site.presetKey;
  const n = String(site.name || '').trim().toLowerCase();
  if (n === 'jezero crater' || n === 'jezero') return 'jezero';
  if (n === 'olympus mons' || n === 'olympus') return 'olympus';
  if (n === 'valles marineris' || n === 'valles') return 'valles';
  if (n === 'gale crater' || n === 'gale') return 'gale';
  return null;
}

export function formatCoords(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const normLon = ((lon % 360) + 360) % 360;
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${normLon.toFixed(1)}° E`;
}

export function formatElevation(elevM: number | null | undefined, lang: Locale): string {
  if (typeof elevM !== 'number' || !Number.isFinite(elevM)) return '';
  const sign = elevM > 0 ? '+' : '';
  return `${sign}${Math.round(elevM)} ${lang === 'en' ? 'm' : 'м'}`;
}

export interface ActiveMissionInfo {
  id: string;
  code: string;
  title?: string;
  goal?: string;
  bestScore?: number;
  attempts?: number;
  quizAnsweredCount?: number;
  quizTotalCount?: number;
  hasActiveUnfinishedQuiz?: boolean;
}

export interface AcademyProgressSnapshot {
  studentName: string | null;
  totalXp: number;
  completedCount: number;
  totalMissions: number;
  activeMission: ActiveMissionInfo | null;
  missions: Array<{
    id: string;
    code: string;
    bestScore: number;
    attempts: number;
    passed: boolean;
  }>;
}

const MISSION_CATALOG: Record<string, { code: string; title: string; goal: string }> = {
  outpost: {
    code: 'M-01',
    title: 'Первый форпост',
    goal: 'пылевая буря 24 ч, масса ≤ 50 т, экипаж 6, баланс ≥ 0 кВт',
  },
  flare: {
    code: 'M-02',
    title: 'Солнечная вспышка',
    goal: 'доза ≤ 1.0 мЗв, убежища на 12 чел., масса ≤ 80 т',
  },
  ice: {
    code: 'M-03',
    title: 'Вода из льда',
    goal: 'буровая ISRU + оранжерея + санитарный блок, масса ≤ 90 т, экипаж 12',
  },
  night: {
    code: 'M-04',
    title: 'Трое суток без Солнца',
    goal: 'Олимп, отказ сети 72 ч, реактор, доза ≤ 1.5 мЗв, масса ≤ 110 т',
  },
  budget: {
    code: 'M-05',
    title: 'Бюджетная миссия',
    goal: 'мороз 24 ч, масса ≤ 30 т, выживаемость ≥ 90%, Парето-оптимум',
  },
};

export function readAcademySnapshot(): AcademyProgressSnapshot {
  try {
    const d = JSON.parse(localStorage.getItem('qyzyl-academy-v1') || 'null');
    const progress = (d?.progress || {}) as Record<
      string,
      { best?: number; xp?: number; attempts?: number }
    >;
    const current = (d?.current || {}) as Record<
      string,
      { quiz?: Record<number, number>; quizSet?: unknown[]; checked?: boolean }
    >;

    const missions = Object.entries(MISSION_CATALOG).map(([id, meta]) => {
      const p = progress[id] || {};
      const bestScore = Number(p.best) || 0;
      return {
        id,
        code: meta.code,
        bestScore,
        attempts: Number(p.attempts) || 0,
        passed: bestScore >= 60,
      };
    });

    const totalXp = Object.values(progress).reduce((s, p) => s + (Number(p?.xp) || 0), 0);
    const completedCount = missions.filter((m) => m.passed).length;

    let activeMission: ActiveMissionInfo | null = null;
    const activeId = typeof d?.activeMission === 'string' ? d.activeMission : null;
    if (activeId) {
      const meta = MISSION_CATALOG[activeId];
      const p = progress[activeId] || {};
      const cur = current[activeId] || {};
      const quizAnswered = cur.quiz ? Object.keys(cur.quiz).length : 0;
      const quizTotal = Array.isArray(cur.quizSet) && cur.quizSet.length ? cur.quizSet.length : 3;
      activeMission = {
        id: activeId,
        code: meta?.code || activeId,
        title: meta?.title,
        goal: meta?.goal,
        bestScore: Number(p.best) || 0,
        attempts: Number(p.attempts) || 0,
        quizAnsweredCount: quizAnswered,
        quizTotalCount: quizTotal,
        hasActiveUnfinishedQuiz: quizAnswered < quizTotal && !cur.checked,
      };
    }

    return {
      studentName: typeof d?.student === 'string' && d.student.trim() ? d.student.trim() : null,
      totalXp,
      completedCount,
      totalMissions: missions.length,
      activeMission,
      missions,
    };
  } catch {
    return {
      studentName: null,
      totalXp: 0,
      completedCount: 0,
      totalMissions: 5,
      activeMission: null,
      missions: [],
    };
  }
}

export function readActiveMission(): ActiveMissionInfo | null {
  return readAcademySnapshot().activeMission;
}

export interface TutorContextSnapshot {
  currentTab: RouteId;
  currentTabTitle: string;
  hasBase: boolean;
  savedBase: SavedBase | null;
  totalModules: number;
  linksCount: number;
  /** Core physics module counts (9 GA keys + research/storage) */
  modules: Record<string, number>;
  /** Non-zero counts across ALL 22 station module types (including full infrastructure) */
  allModules: Record<string, number>;
  evaluation: BaseEvaluation | null;
  engineeringIssues: string[];
  site: {
    name: string;
    isCustom: boolean;
    presetId: string | null;
    latitude: number;
    longitude: number;
    coordsLabel: string;
    elevationM: number | null;
    elevationSource: string | null;
    slopeDeg: number | null;
    slopeLabel: string | null;
    ice: string | null;
    geology: string | null;
    solarW: number | null;
    radiationMSvYear: number | null;
    radiationMSvDay: number | null;
    suitabilityPct: number | null;
    suitabilityVerdict: string | null;
    suitabilityScores: SiteSuitabilityScores | null;
  };
  siteName: string;
  siteHeaderLabel: string;
  siteId: string;
  crew: number;
  scenario: string;
  secondScenario: string;
  intensity: number;
  secondIntensity: number;
  durationH: number;
  activeMission: ActiveMissionInfo | null;
  academy: AcademyProgressSnapshot;
  lastOptimization: LastOptimizationSnapshot | null;
  lastStressTest: LastStressTestSnapshot | null;
}

function buildEngineeringIssues(
  counts: Record<string, number>,
  ev: BaseEvaluation | null,
  crew: number,
  scenario: string,
  secondScenario: string,
  durationH: number
): string[] {
  if (!ev) return [];
  const issues: string[] = [];
  const livingCap = (counts.living || 0) * 6;
  const shelterCap = (counts.shelter || 0) * 6;
  const sanCap = (counts.sanitation || 0) * 10;

  if (crew > livingCap) {
    issues.push(`Living capacity deficit: ${livingCap}/${crew} seats`);
  }
  if (ev.netKW < 0) {
    issues.push(
      `Power deficit ${ev.netKW} kW (battery autonomy ${ev.hoursToPowerLoss ?? 0} h vs ${durationH} h)`
    );
  }
  const hasDust = scenario === 'dust' || secondScenario === 'dust';
  const hasRad = scenario === 'radiation' || secondScenario === 'radiation';
  if (hasDust && (counts.kilopower || 0) === 0) {
    issues.push('No nuclear reactor (kilopower) during dust storm');
  }
  if (hasRad && (counts.shelter || 0) === 0) {
    issues.push('No radiation shelter during solar flare');
  } else if (hasRad && crew > shelterCap) {
    issues.push(`Radiation shelter overload: ${shelterCap}/${crew} seats`);
  }
  if ((counts.sanitation || 0) > 0 && crew > sanCap) {
    issues.push(`Sanitation overload: ${sanCap}/${crew} crew`);
  }
  if ((counts.greenhouse || 0) === 0 && (counts.sanitation || 0) === 0 && (counts.drill || 0) === 0) {
    issues.push('No water/life-support module (sanitation, greenhouse, or ISRU drill)');
  }
  return issues;
}

export function buildLiveContext(lang: Locale, currentTab: RouteId = 'dashboard'): TutorContextSnapshot {
  const proj = readProjectState();
  const base = readSavedBase();

  // Count ALL 22 module types accurately
  const allCountsFull: Record<string, number> = {};
  for (const key of ALL_22_MODULE_TYPES) allCountsFull[key] = 0;
  allCountsFull.living = base?.modules?.living || 0;
  allCountsFull.research = base?.modules?.research || 0;
  allCountsFull.storage = base?.modules?.storage || 0;
  (base?.extras || []).forEach((e) => {
    if (e?.type) {
      allCountsFull[e.type] = (allCountsFull[e.type] || 0) + 1;
    }
  });

  // Compact non-zero map across all 22 types for LLM context efficiency
  const allModules: Record<string, number> = {};
  for (const [k, v] of Object.entries(allCountsFull)) {
    if (v > 0) allModules[k] = v;
  }

  // Backward-compatible core physics counts
  const counts: Record<string, number> = {
    living: allCountsFull.living,
    research: allCountsFull.research,
    storage: allCountsFull.storage,
    solar_field: allCountsFull.solar_field,
    kilopower: allCountsFull.kilopower,
    battery: allCountsFull.battery,
    shelter: allCountsFull.shelter,
    sanitation: allCountsFull.sanitation,
    greenhouse: allCountsFull.greenhouse,
    workshop: allCountsFull.workshop,
    drill: allCountsFull.drill,
  };

  const totalModules = Object.values(allCountsFull).reduce((s, v) => s + v, 0);
  const linksCount = Array.isArray(base?.links) ? base.links.length : 0;
  const hasBase = totalModules > 0;

  const presetId = detectPresetId(proj.site);
  const isCustom = !presetId;
  const lat = Number.isFinite(Number(proj.site.latitude)) ? Number(proj.site.latitude) : 18.38;
  const lon = Number.isFinite(Number(proj.site.longitude)) ? Number(proj.site.longitude) : 77.58;
  const coordsLabel = formatCoords(lat, lon);
  const elevM =
    typeof proj.site.elevationM === 'number' && Number.isFinite(proj.site.elevationM)
      ? Math.round(proj.site.elevationM)
      : presetId
        ? PRESET_SITES[presetId].elevationM
        : null;

  let displayName = String(proj.site.name || '').trim();
  if (presetId) {
    displayName = PRESET_SITES[presetId].name;
  } else if (!displayName || displayName.toLowerCase() === 'точка на карте') {
    displayName = `Произвольная точка (${coordsLabel})`;
  }

  const elevStr = formatElevation(elevM, lang);
  let headerLabel: string;
  if (isCustom) {
    const generic =
      /^произвольная точка\s*\(/i.test(displayName) ||
      /^еркін нүкте\s*\(/i.test(displayName) ||
      /^custom point\s*\(/i.test(displayName);
    const labelBase = generic
      ? coordsLabel
      : displayName.includes('°')
        ? displayName
        : `${displayName} (${coordsLabel})`;
    headerLabel = elevStr ? `${labelBase} · ${elevStr}` : labelBase;
  } else {
    headerLabel = elevStr ? `${displayName} · ${elevStr}` : displayName;
  }

  const crew = Math.max(2, Number(proj.habitat?.crew) || 6);
  const scenario = proj.stress?.scenario || 'dust';
  const secondScenario =
    proj.stress?.secondScenario && proj.stress.secondScenario !== scenario
      ? proj.stress.secondScenario
      : '';
  const intensity = Math.max(0.1, Math.min(1, Number(proj.stress?.intensity ?? 0.65)));
  const secondIntensity = Math.max(
    0.1,
    Math.min(1, Number(proj.stress?.secondIntensity ?? intensity))
  );
  const durationH = Math.max(1, Math.min(168, Number(proj.stress?.durationH) || 24));
  const powerSave = Boolean(proj.stress?.powerSave);
  const customRadMSvDay =
    isCustom && elevM != null
      ? Math.max(0.45, Math.min(1.05, +(0.64 + (elevM / 1000) * 0.012).toFixed(2)))
      : typeof proj.site.radiationMSvDay === 'number'
        ? proj.site.radiationMSvDay
        : null;

  const evaluation = hasBase
    ? evaluateBase(counts, {
        crew,
        scenario,
        secondScenario,
        intensity,
        secondIntensity,
        durationH,
        siteId: presetId || 'custom',
        siteRadMSvDay: customRadMSvDay,
        powerSave,
      })
    : null;

  const engineeringIssues = buildEngineeringIssues(
    counts,
    evaluation,
    crew,
    scenario,
    secondScenario,
    durationH
  );

  const academy = readAcademySnapshot();

  return {
    currentTab,
    currentTabTitle: ROUTE_TITLES[lang][currentTab],
    hasBase,
    savedBase: base,
    totalModules,
    linksCount,
    modules: counts,
    allModules,
    evaluation,
    engineeringIssues,
    site: {
      name: displayName,
      isCustom,
      presetId,
      latitude: lat,
      longitude: lon,
      coordsLabel,
      elevationM: elevM,
      elevationSource: proj.site.elevationSource || (presetId ? 'NASA MOLA' : null),
      slopeDeg: typeof proj.site.slopeDeg === 'number' ? proj.site.slopeDeg : null,
      slopeLabel: proj.site.slopeLabel || null,
      ice: proj.site.ice || null,
      geology: proj.site.geology || null,
      solarW: typeof proj.site.solarW === 'number' ? proj.site.solarW : null,
      radiationMSvYear:
        typeof proj.site.radiationMSvYear === 'number' ? proj.site.radiationMSvYear : null,
      radiationMSvDay: customRadMSvDay,
      suitabilityPct:
        typeof proj.site.suitabilityPct === 'number' ? proj.site.suitabilityPct : null,
      suitabilityVerdict: proj.site.suitabilityVerdict || null,
      suitabilityScores: proj.site.suitabilityScores || null,
    },
    siteName: displayName,
    siteHeaderLabel: headerLabel,
    siteId: presetId || 'custom',
    crew,
    scenario,
    secondScenario,
    intensity,
    secondIntensity,
    durationH,
    activeMission: academy.activeMission,
    academy,
    lastOptimization: proj.lastOptimization ?? null,
    lastStressTest: proj.lastStressTest ?? null,
  };
}

export function buildLocalOfflineReply(
  message: string,
  ctx: TutorContextSnapshot,
  lang: Locale
): string {
  const ev = ctx.evaluation;
  const m = ctx.modules;
  const qLower = message.toLowerCase();

  // Tab-aware offline insight: Terrain
  if (ctx.currentTab === 'atlas' || /(рельеф|mola|уклон|площадк|terrain|suitab|рельефті)/.test(qLower)) {
    const s = ctx.site;
    const suit = s.suitabilityPct != null ? `**${s.suitabilityPct}%** (${s.suitabilityVerdict || ''})` : '—';
    const slope = s.slopeDeg != null ? `**${s.slopeDeg}°**` : s.slopeLabel || '—';
    const solar = s.solarW != null ? `**${s.solarW} Вт/м²**` : '—';
    if (lang === 'en') {
      return `Site **${ctx.siteHeaderLabel}** (suitability ${suit}): slope ${slope}, peak solar ${solar}, ice: ${s.ice || 'check MOLA data'}.\n- Lower MOLA elevation provides thicker CO₂ atmosphere, reducing surface cosmic radiation.\n\n**Think:** Given this elevation and slope, should you rely more on solar arrays or nuclear baseload + radiation shelters?`;
    }
    if (lang === 'kk') {
      return `**${ctx.siteHeaderLabel}** алаңы (жарамдылық ${suit}): еңіс ${slope}, күн энергиясы ${solar}, мұз: ${s.ice || 'MOLA дерегі'}.\n- MOLA биіктігі неғұрлым төмен болса, атмосфера қалыңырақ болып, радиация дозасы соғұрлым аз болады.\n\n**Ойланып көр:** Осы биіктік пен еңіс үшін күн панельдері ме, әлде реактор + радиациялық пана тиімдірек пе?`;
    }
    return `Площадка **${ctx.siteHeaderLabel}** (пригодность ${suit}): уклон ${slope}, инсоляция ${solar}, лёд: ${s.ice || 'данные MOLA'}.\n- Чем ниже высота MOLA (глубокие кратеры и каньоны), тем плотнее слой атмосферы над базой и ниже фоновая радиация.\n\n**Вопрос наставника:** С учётом высоты и уклона этой точки, на что лучше сделать ставку — на солнечные поля или на реактор и убежища?`;
  }

  // Tab-aware offline insight: Optimizer & ML
  if (ctx.currentTab === 'optimization' && ctx.lastOptimization) {
    const opt = ctx.lastOptimization;
    const ml = opt.mlMeta;
    const mlLine = ml?.r2 != null
      ? lang === 'en'
        ? `- **ML Surrogate:** R² **${ml.r2.toFixed(3)}**, MAE **±${ml.mae?.toFixed(2)}%**, screened **${ml.screenedCandidates ?? 2000}** candidates in **${ml.inferenceMs ?? '—'} ms**.`
        : lang === 'kk'
          ? `- **ML-суррогат:** R² **${ml.r2.toFixed(3)}**, MAE **±${ml.mae?.toFixed(2)}%**, **${ml.screenedCandidates ?? 2000}** нұсқаны **${ml.inferenceMs ?? '—'} мс** ішінде іріктеді.`
          : `- **ML-суррогат:** R² **${ml.r2.toFixed(3)}**, MAE **±${ml.mae?.toFixed(2)}%**, просеял **${ml.screenedCandidates ?? 2000}** вариантов за **${ml.inferenceMs ?? '—'} мс**.`
      : '';
    if (lang === 'en') {
      return `Latest **${opt.objective}** optimization (crew **${opt.crew}**): **${opt.bestMassTonnes} t**, survival **${opt.bestSurvivalScore}%**, power **${opt.bestNetKW >= 0 ? '+' : ''}${opt.bestNetKW} kW**, Pareto front: **${opt.paretoCount}** points.\n${mlLine}\n\n**Think:** How would switching from *${opt.objective}* to *Minimum Mass* or *Maximum Protection* shift your position along the Pareto front?`;
    }
    if (lang === 'kk') {
      return `Соңғы **${opt.objective}** оңтайландыру (${opt.crew} адам): масса **${opt.bestMassTonnes} т**, төзімділік **${opt.bestSurvivalScore}%**, баланс **${opt.bestNetKW >= 0 ? '+' : ''}${opt.bestNetKW} кВт**, Парето-фронт: **${opt.paretoCount}** нүкте.\n${mlLine}\n\n**Ойланып көр:** Мақсатты «Масса минимумы» немесе «Қорғаныс максимумына» ауыстырсаң, Парето-фронттағы нүктең қалай жылжиды?`;
    }
    return `Последний расчёт (**${opt.objective}**, экипаж **${opt.crew} чел.**): масса **${opt.bestMassTonnes} т**, выживаемость **${opt.bestSurvivalScore}%**, баланс **${opt.bestNetKW >= 0 ? '+' : ''}${opt.bestNetKW} кВт**, Парето-фронт: **${opt.paretoCount}** точек.\n${mlLine}\n\n**Вопрос наставника:** Как изменится состав реакторов и убежищ, если сместиться по Парето-фронту в сторону минимальной массы?`;
  }

  // Tab-aware offline insight: Stress Test
  if (ctx.currentTab === 'argus' && ctx.lastStressTest) {
    const st = ctx.lastStressTest;
    if (lang === 'en') {
      return `Stress test **${st.scenarioLabel}** (${st.durationH} h, crew **${st.crew}**): survival **${st.survivalScore}%**, min battery **${st.minBatteryPct}%**, dose **${st.cumulativeRadMSv} mSv**, balance **${st.netKW >= 0 ? '+' : ''}${st.netKW} kW**.\n\n**Think:** Which bottleneck hit first in the timeline — power generation, battery capacity, or radiation shielding?`;
    }
    if (lang === 'kk') {
      return `Стресс-тест **${st.scenarioLabel}** (${st.durationH} сағ, **${st.crew}** адам): төзімділік **${st.survivalScore}%**, мин. батарея **${st.minBatteryPct}%**, доза **${st.cumulativeRadMSv} мЗв**, баланс **${st.netKW >= 0 ? '+' : ''}${st.netKW} кВт**.\n\n**Ойланып көр:** Таймлайнда ең бірінші қай жүйе әлсіреді — генерация, батарея әлде радиациялық қорғаныс па?`;
    }
    return `Стресс-тест **${st.scenarioLabel}** (${st.durationH} ч, экипаж **${st.crew} чел.**): выживаемость **${st.survivalScore}%**, мин. заряд батарей **${st.minBatteryPct}%**, доза **${st.cumulativeRadMSv} мЗв**, баланс **${st.netKW >= 0 ? '+' : ''}${st.netKW} кВт**.\n\n**Вопрос наставника:** Какая подсистема просела первой на таймлайне — выработка, ёмкость батарей или радиационная защита?`;
  }

  if (!ctx.hasBase || !ev) {
    if (lang === 'kk') {
      return `3D-конструкторда сақталған база әлі жоқ. Алдымен **Тұрғын модуль**, энергия көзі және су жүйесін орналастырыңыз.\n\n**Сұрақ:** **${ctx.crew}** адамға кемінде неше тұрғын модуль керек (1 модуль = 6 орын)?`;
    }
    if (lang === 'en') {
      return `There is no saved 3D base yet. Place a living dome, a power source, and a water system in the **Designer**, then ask me again.\n\n**Question:** For a crew of **${ctx.crew}**, how many living domes (6 seats each) do you need at minimum?`;
    }
    return `В 3D-конструкторе пока нет сохранённой базы. Поставь жилой модуль, источник энергии и систему воды — тогда я разберу точные цифры.\n\n**Вопрос наставника:** Сколько минимум жилых модулей понадобится для экипажа из **${ctx.crew} чел.** (1 модуль = 6 мест)?`;
  }

  if (/(физик|physics|формул|сценари)/.test(qLower)) {
    if (lang === 'en') {
      return `Physics at **${ctx.siteHeaderLabel}** (**${ctx.durationH} h**, intensity **${Math.round(ctx.intensity * 100)}%**):\n- **Energy:** dust cuts solar by \`max(0.15, 1 − 0.8·I)\`; battery lasts \`t = E / |ΔP|\` (**${ev.totalBattKWh} kWh**).\n- **Radiation:** each shelter multiplies dose by \`0.4\` — current dose **${ev.radiationDoseMilliSv} mSv**.\n\n**Question:** At **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} kW**, which constraint limits your base most right now?`;
    }
    if (lang === 'kk') {
      return `**${ctx.siteHeaderLabel}** физикасы (**${ctx.durationH} сағ**, қарқындылық **${Math.round(ctx.intensity * 100)}%**):\n- **Энергия:** шаң күн панельдерін \`max(0.15, 1 − 0.8·I)\` заңымен әлсіретеді, батарея \`t = E / |ΔP|\` (**${ev.totalBattKWh} кВт·сағ**).\n- **Радиация:** әр пана дозаны \`0.4\` есе азайтады — қазір **${ev.radiationDoseMilliSv} мЗв**.\n\n**Сұрақ:** **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт** кезінде базаңа ең көп қауіп төндіретін фактор қайсы?`;
    }
    return `Физика для **${ctx.siteHeaderLabel}** (**${ctx.durationH} ч**, интенсивность **${Math.round(ctx.intensity * 100)}%**):\n- **Энергия:** пыль гасит солнечные поля по \`max(0.15; 1 − 0.8·I)\`, а батареи держат \`t = E / |ΔP|\` (**${ev.totalBattKWh} кВт·ч**).\n- **Радиация:** каждое убежище умножает дозу на \`0.4\` — сейчас **${ev.radiationDoseMilliSv} мЗв**.\n\n**Вопрос наставника:** При балансе **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт** и массе **${ev.massTonnes} т**, какое ограничение сейчас критичнее всего?`;
  }

  const issues: string[] = [];
  if (ctx.crew > m.living * 6) {
    issues.push(
      lang === 'en'
        ? `- **Living deficit:** **${m.living * 6}/${ctx.crew}** seats.`
        : lang === 'kk'
          ? `- **Тұрғын орын жетпейді:** **${m.living * 6}/${ctx.crew}** орын.`
          : `- **Нехватка жилых мест:** **${m.living * 6}/${ctx.crew}** мест.`
    );
  }
  if (ev.netKW < 0) {
    issues.push(
      lang === 'en'
        ? `- **Power deficit:** **${ev.netKW} kW** (battery lasts **${ev.hoursToPowerLoss} h**).`
        : lang === 'kk'
          ? `- **Қуат тапшылығы:** **${ev.netKW} кВт** (батарея **${ev.hoursToPowerLoss} сағ** жетеді).`
          : `- **Дефицит энергии:** **${ev.netKW} кВт** (батарей хватит на **${ev.hoursToPowerLoss} ч**).`
    );
  }
  if (ctx.scenario === 'dust' && m.kilopower === 0) {
    issues.push(
      lang === 'en'
        ? '- **Dust risk:** no nuclear reactor independent of sunlight.'
        : lang === 'kk'
          ? '- **Шаңды дауыл қаупі:** күнге тәуелсіз реактор жоқ.'
          : '- **Зависимость от Солнца в бурю:** нет независимого ядерного реактора.'
    );
  }

  if (lang === 'en') {
    const body = issues.length ? issues.join('\n') : '- Core systems are balanced and resilient.';
    return `Base at **${ctx.siteHeaderLabel}** (**${ctx.crew} crew**, **${ctx.totalModules}** modules): mass **${ev.massTonnes} t**, survival **${ev.survivalScore}%**, power **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} kW**, dose **${ev.radiationDoseMilliSv} mSv**.\n${body}\n\n**Think:** Which single module change gives the biggest gain for the least added mass?`;
  }
  if (lang === 'kk') {
    const body = issues.length ? issues.join('\n') : '- Барлық негізгі жүйелер теңгерімді.';
    return `**${ctx.siteHeaderLabel}** базасы (**${ctx.crew} адам**, **${ctx.totalModules}** модуль): масса **${ev.massTonnes} т**, төзімділік **${ev.survivalScore}%**, баланс **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт**, доза **${ev.radiationDoseMilliSv} мЗв**.\n${body}\n\n**Ойланып көр:** Ең аз масса қосып, басты әлсіз тұсты қай модуль түзетеді?`;
  }
  const body = issues.length ? issues.join('\n') : '- Ключевые подсистемы сбалансированы и держат сценарий.';
  return `База в точке **${ctx.siteHeaderLabel}** (**${ctx.crew} чел.**, **${ctx.totalModules}** мод.): масса **${ev.massTonnes} т**, выживаемость **${ev.survivalScore}%**, энергобаланс **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт**, доза **${ev.radiationDoseMilliSv} мЗв**.\n${body}\n\n**Вопрос наставника:** Какой один модуль даст максимальный выигрыш при минимальной добавке к массе?`;
}
