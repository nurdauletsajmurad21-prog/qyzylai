import { readSavedBase, writeSavedBase } from '@legacy/base-store.js';
import { evaluateBase, type BaseEvaluation } from '@legacy/models.js';
import {
  optimizeBaseRemote,
  type MlOptimizeMeta,
  type OptimizeHistoryStep,
  type OptimizePoint,
} from './api';
import type { Locale } from './i18n';
import { readProjectState, writeProjectState } from './project-store';

export type ObjectiveId = 'mass' | 'safety' | 'balanced';
export type ScenarioId = 'dust' | 'radiation' | 'temperature' | 'power' | 'equipment';

export interface OptimizationRunParams {
  crew: number;
  objective: ObjectiveId;
  scenario: ScenarioId;
  secondScenario: '' | ScenarioId;
  intensity: number;
  secondIntensity: number;
  durationH: number;
  siteId: string;
  siteRadMSvDay?: number | null;
  generations?: number;
  population?: number;
}

export interface OptimizationResult {
  algorithm: string;
  engine: 'fastapi-surrogate-ga' | 'fastapi-genetic' | 'local-genetic';
  generations: number;
  population: number;
  objective: ObjectiveId;
  scenario: ScenarioId;
  second_scenario: '' | ScenarioId;
  intensity: number;
  second_intensity: number;
  duration_h: number;
  site_id: string;
  crew: number;
  best_modules: Record<string, number>;
  evaluation: BaseEvaluation;
  history: OptimizeHistoryStep[];
  pareto: OptimizePoint[];
  candidates: OptimizePoint[];
  ml_meta?: MlOptimizeMeta | null;
}

export const MODULE_KEYS = [
  'living',
  'solar_field',
  'kilopower',
  'battery',
  'shelter',
  'sanitation',
  'greenhouse',
  'workshop',
  'drill',
] as const;

export const MODULE_NAMES: Record<Locale, Record<string, string>> = {
  ru: {
    living: 'Жилой модуль',
    research: 'Лаборатория',
    storage: 'Склад',
    solar_field: 'Солнечная панель',
    kilopower: 'Реактор',
    battery: 'Аккумуляторный блок',
    radiator: 'Радиаторы охлаждения',
    shelter: 'Радиационное убежище',
    sanitation: 'Санитарный блок',
    greenhouse: 'Оранжерея',
    workshop: 'Мастерская',
    gym: 'Спортзал / Отдых',
    junction: 'Узел коридоров',
    drill: 'Буровая ISRU 3-в-1',
    regolith: 'Переработка реголита',
    sabatier: 'Топливный завод (CH₄/LOX)',
    garage: 'Гараж роверов',
    charger: 'Зарядная станция',
    droneport: 'Дрон-порт',
    blast_wall: 'Защитная стена',
    weather: 'Метеостанция',
    telescope: 'Обсерватория',
  },
  kk: {
    living: 'Тұрғын модуль',
    research: 'Зертхана',
    storage: 'Қойма',
    solar_field: 'Күн панелі',
    kilopower: 'Реактор',
    battery: 'Аккумулятор блогы',
    radiator: 'Салқындату радиаторы',
    shelter: 'Радиациялық пана',
    sanitation: 'Санитарлық блок',
    greenhouse: 'Жылыжай',
    workshop: 'Шеберхана',
    gym: 'Спортзал / Демалыс',
    junction: 'Дәліз торабы',
    drill: 'ISRU 3-в-1 бұрғысы',
    regolith: 'Реголит өңдеу',
    sabatier: 'Отын зауыты (CH₄/LOX)',
    garage: 'Ровер гаражы',
    charger: 'Қуаттау бекеті',
    droneport: 'Дрон-порт',
    blast_wall: 'Қорғаныс қабырғасы',
    weather: 'Метеобекет',
    telescope: 'Обсерватория',
  },
  en: {
    living: 'Living Module',
    research: 'Research Lab',
    storage: 'Storage Bunker',
    solar_field: 'Solar Panel',
    kilopower: 'Reactor',
    battery: 'Battery Bank',
    radiator: 'Thermal Radiators',
    shelter: 'Radiation Shelter',
    sanitation: 'Sanitation Block',
    greenhouse: 'Greenhouse',
    workshop: 'Workshop',
    gym: 'Gym & Lounge',
    junction: 'Corridor Hub',
    drill: 'ISRU Drill 3-in-1',
    regolith: 'Regolith Processor',
    sabatier: 'Sabatier Plant (CH₄/LOX)',
    garage: 'Rover Garage',
    charger: 'Charging Pad',
    droneport: 'Droneport',
    blast_wall: 'Blast Wall',
    weather: 'Weather Station',
    telescope: 'Observatory',
  },
};

export const SCENARIO_NAMES: Record<Locale, Record<ScenarioId, string>> = {
  ru: {
    dust: 'Пылевая буря',
    radiation: 'Солнечная вспышка',
    temperature: 'Экстремальный холод',
    power: 'Отказ энергосистемы',
    equipment: 'Отказ оборудования',
  },
  kk: {
    dust: 'Шаңды дауыл',
    radiation: 'Күн жарқылы',
    temperature: 'Қатты аяз',
    power: 'Энергия жүйесінің істен шығуы',
    equipment: 'Жабдықтың істен шығуы',
  },
  en: {
    dust: 'Dust Storm',
    radiation: 'Solar Flare',
    temperature: 'Extreme Cold',
    power: 'Power Failure',
    equipment: 'Equipment Failure',
  },
};

export function pluralPareto(n: number, locale: Locale): string {
  const abs = Math.abs(Number(n) || 0);
  if (locale === 'en') {
    return abs === 1 ? '1 Pareto point' : `${abs} Pareto points`;
  }
  if (locale === 'kk') {
    return `${abs} Парето нүктесі`;
  }
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${abs} точек Парето`;
  if (mod10 === 1) return `${abs} точка Парето`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} точки Парето`;
  return `${abs} точек Парето`;
}

export function readCurrentSavedBaseCounts(): Record<string, number> | null {
  const b = readSavedBase();
  if (!b) return null;
  const counts: Record<string, number> = {
    living: b.modules?.living || 0,
    solar_field: 0,
    kilopower: 0,
    battery: 0,
    shelter: 0,
    sanitation: 0,
    greenhouse: 0,
    workshop: 0,
    drill: 0,
  };
  (b.extras || []).forEach((e) => {
    if (e?.type && e.type in counts) counts[e.type] += 1;
  });
  const total = Object.values(counts).reduce((s, v) => s + v, 0);
  return total > 0 ? counts : null;
}

export function computeParetoFront(points: OptimizePoint[]): OptimizePoint[] {
  const sorted = [...points].sort(
    (a, b) =>
      a.massTonnes - b.massTonnes ||
      b.survivalScore - a.survivalScore ||
      (a.radiationDoseMilliSv ?? 999) - (b.radiationDoseMilliSv ?? 999) ||
      (b.netKW ?? -999) - (a.netKW ?? -999)
  );
  const front: OptimizePoint[] = [];
  let maxSurv = -1;
  for (const pt of sorted) {
    if (pt.survivalScore > maxSurv) {
      front.push(pt);
      maxSurv = pt.survivalScore;
    }
  }
  return front;
}

export function runLocalGenetic(params: OptimizationRunParams): OptimizationResult {
  const {
    crew,
    objective,
    scenario,
    secondScenario,
    intensity,
    secondIntensity,
    durationH,
    siteId,
    siteRadMSvDay = null,
    generations = 35,
    population = 50,
  } = params;

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randInt = (a: number, b: number) => a + Math.floor(rand() * (Math.max(a, b) - a + 1));

  const minLiving = Math.max(1, Math.ceil(crew / 6));
  const minSan = Math.max(1, Math.ceil(crew / 10));
  const secondSc: '' | ScenarioId =
    secondScenario && secondScenario !== scenario ? secondScenario : '';
  const inten = Math.max(0.1, Math.min(1, Number(intensity) || 0.65));
  const inten2 = Math.max(0.1, Math.min(1, Number(secondIntensity ?? inten) || 0.6));

  const kFor = (name: ScenarioId) => (scenario === name ? inten : secondSc === name ? inten2 : 0);
  const kDust = kFor('dust');
  const kRad = kFor('radiation');
  const kTemp = kFor('temperature');
  const kPower = kFor('power');
  const kEquip = kFor('equipment');

  const estBaseLoad = crew * 0.95 + minLiving * 2.2 + minSan * 1.2 + 4.5 * kTemp + 3.0;
  const equipEff = kEquip > 0 ? Math.max(0.45, 1.0 - 0.45 * kEquip) : 1.0;
  const kiloNeeded = Math.ceil(estBaseLoad / (10.0 * equipEff));

  const bounds: Record<string, [number, number]> = {
    living: [minLiving, Math.min(20, minLiving + 2)],
    solar_field: [0, Math.min(25, Math.max(6, Math.ceil(estBaseLoad / 4.5) + 4))],
    kilopower: [0, Math.min(18, Math.max(5, kiloNeeded + 4))],
    battery: [0, Math.min(20, Math.max(6, Math.ceil(crew / 3) + 3))],
    shelter: [0, Math.min(14, Math.max(3, minLiving + 2))],
    sanitation: [0, Math.min(8, Math.max(3, minSan + 1))],
    greenhouse: [0, Math.min(8, Math.max(3, minSan + 1))],
    workshop: [0, 2],
    drill: [0, 2],
  };

  const clampGene = (g: Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const k of MODULE_KEYS) {
      const [lo, hi] = bounds[k];
      out[k] = Math.max(lo, Math.min(hi, Math.round(g[k] || 0)));
    }
    return out;
  };

  const randomGene = (guided = true): Record<string, number> => {
    if (guided) {
      const needKilo = Math.max(kDust > 0 || kPower > 0 ? 1 : 0, kiloNeeded - 1);
      const minSh = kRad > 0 ? minLiving : 0;
      return clampGene({
        living: randInt(minLiving, minLiving + 1),
        solar_field: randInt(0, Math.min(bounds.solar_field[1], Math.max(5, Math.ceil(crew / 3) + 3))),
        kilopower: randInt(Math.max(0, needKilo - 1), Math.min(bounds.kilopower[1], needKilo + 3)),
        battery: randInt(0, Math.min(bounds.battery[1], Math.max(4, Math.ceil(crew / 4) + 2))),
        shelter: randInt(Math.max(0, minSh - 1), Math.min(bounds.shelter[1], Math.max(2, minLiving + 1))),
        sanitation: randInt(minSan, bounds.sanitation[1]),
        greenhouse: randInt(0, Math.min(bounds.greenhouse[1], Math.max(2, minSan))),
        workshop: randInt(0, 1),
        drill: randInt(0, 1),
      });
    }
    const out: Record<string, number> = {};
    for (const k of MODULE_KEYS) {
      out[k] = randInt(bounds[k][0], bounds[k][1]);
    }
    return out;
  };

  const anchorKiloBase = Math.max(
    1,
    Math.ceil((crew * 0.95 + minLiving * 2.2 + minSan * 1.2 + 4.5 * kTemp + 1.8) / (10.0 * equipEff))
  );
  const anchorKiloDust = Math.max(
    anchorKiloBase,
    Math.ceil((crew * 0.95 + minLiving * 2.2 + minSan * 1.2 + 1.8) / 10.0)
  );
  const anchors: Record<string, number>[] = [
    clampGene({
      living: minLiving,
      solar_field: 1,
      kilopower: anchorKiloDust,
      battery: Math.max(1, Math.ceil(crew / 8)),
      shelter: kRad > 0 ? minLiving : 0,
      sanitation: minSan,
      greenhouse: 0,
      workshop: 0,
      drill: 0,
    }),
    clampGene({
      living: minLiving,
      solar_field: Math.max(1, Math.ceil(crew / 6)),
      kilopower: anchorKiloDust + 1,
      battery: Math.max(2, Math.ceil(crew / 6)),
      shelter: kRad > 0 ? Math.max(1, minLiving) : 1,
      sanitation: minSan,
      greenhouse: 1,
      workshop: 0,
      drill: 0,
    }),
    clampGene({
      living: minLiving,
      solar_field: Math.max(2, Math.ceil(crew / 5)),
      kilopower: anchorKiloDust + 2,
      battery: Math.max(3, Math.ceil(crew / 4)),
      shelter: minLiving + 1,
      sanitation: minSan,
      greenhouse: 1,
      workshop: 1,
      drill: 1,
    }),
  ];

  const evalCache = new Map<string, { fit: number; sim: BaseEvaluation }>();

  const evalGene = (g: Record<string, number>) => {
    const cacheKey = MODULE_KEYS.map((k) => g[k]).join(',');
    const cached = evalCache.get(cacheKey);
    if (cached) return cached;

    const sim = evaluateBase(g, {
      crew,
      scenario,
      secondScenario: secondSc,
      intensity: inten,
      secondIntensity: inten2,
      durationH,
      siteId,
      siteRadMSvDay,
    });
    // Baseline dust-storm check (matches Overview default) so Overview never shows critical power deficit
    const baseDust = evaluateBase(g, {
      crew,
      scenario: 'dust',
      secondScenario: '',
      intensity: 0.65,
      secondIntensity: 0.65,
      durationH: 24,
      siteId,
      siteRadMSvDay,
    });

    let penalty = 0;
    if ((g.living || 0) * 6 < crew) {
      penalty += 250 * (crew - (g.living || 0) * 6);
    }
    if (sim.netKW < 0) {
      penalty += 140 + Math.abs(sim.netKW) * 20;
      if (sim.hoursToPowerLoss != null && sim.hoursToPowerLoss < durationH) {
        penalty += 160;
      }
    }
    if (baseDust.netKW < 0) {
      penalty += 65 + Math.abs(baseDust.netKW) * 12;
    }
    if (kDust > 0 && (g.kilopower || 0) === 0) {
      penalty += 95;
    }
    if (kRad > 0 && ((g.shelter || 0) === 0 || (g.shelter || 0) * 6 < crew)) {
      penalty += 110 + Math.max(0, crew - (g.shelter || 0) * 6) * 14;
    }
    if ((g.sanitation || 0) > 0 && crew > (g.sanitation || 0) * 10) {
      penalty += 30;
    }
    if ((g.greenhouse || 0) === 0 && (g.sanitation || 0) === 0 && (g.drill || 0) === 0) {
      penalty += 65;
    }

    let fit: number;
    if (objective === 'mass') {
      if (sim.survivalScore < 85) penalty += (85 - sim.survivalScore) * 24;
      fit = sim.survivalScore * 1.4 - sim.massTonnes * 1.65 - sim.radiationDoseMilliSv * 10 - penalty;
    } else if (objective === 'safety') {
      if (sim.survivalScore < 95) penalty += (95 - sim.survivalScore) * 35;
      fit =
        sim.survivalScore * 3.0 -
        sim.massTonnes * 0.14 -
        sim.radiationDoseMilliSv * 50 +
        Math.min(15, Math.max(0, sim.netKW)) * 0.35 -
        penalty;
    } else {
      if (sim.survivalScore < 92) penalty += (92 - sim.survivalScore) * 28;
      fit = sim.survivalScore * 2.2 - sim.massTonnes * 0.72 - sim.radiationDoseMilliSv * 24 - penalty;
    }

    const res = { fit, sim };
    evalCache.set(cacheKey, res);
    return res;
  };

  let pop = [
    ...anchors,
    ...Array.from({ length: Math.max(10, population - anchors.length) }, (_, idx) =>
      randomGene(idx % 5 < 3)
    ),
  ];
  let bestGene = pop[0];
  let bestEval = evalGene(bestGene);
  const history: OptimizeHistoryStep[] = [];
  const archive = new Map<string, OptimizePoint>();
  const keys = [...MODULE_KEYS];

  for (let gen = 1; gen <= generations; gen++) {
    const scored = pop
      .map((g) => {
        const res = evalGene(g);
        const k = keys.map((key) => g[key]).join(',');
        if (!archive.has(k)) {
          archive.set(k, {
            massTonnes: res.sim.massTonnes,
            survivalScore: res.sim.survivalScore,
            netKW: res.sim.netKW,
            radiationDoseMilliSv: res.sim.radiationDoseMilliSv,
            modules: { ...g },
          });
        }
        return { g, ...res };
      })
      .sort((a, b) => b.fit - a.fit);

    if (scored[0].fit > bestEval.fit) {
      bestEval = { fit: scored[0].fit, sim: scored[0].sim };
      bestGene = { ...scored[0].g };
    }
    history.push({
      generation: gen,
      bestFitness: +bestEval.fit.toFixed(2),
      survivalScore: bestEval.sim.survivalScore,
      massTonnes: bestEval.sim.massTonnes,
    });

    const elites = scored.slice(0, Math.max(6, Math.floor(population / 5))).map((x) => x.g);
    const nextPop = [...elites];
    while (nextPop.length < population) {
      const p1 = elites[randInt(0, elites.length - 1)];
      const p2 = elites[randInt(0, elites.length - 1)];
      const child: Record<string, number> = {};
      keys.forEach((k) => {
        child[k] = rand() < 0.5 ? p1[k] : p2[k];
      });
      const mutCount = rand() < 0.72 ? 1 : 2;
      for (let mIdx = 0; mIdx < mutCount; mIdx++) {
        const mk = keys[randInt(0, keys.length - 1)];
        const delta = rand() < 0.5 ? -1 : 1;
        const [lo, hi] = bounds[mk];
        child[mk] = Math.max(lo, Math.min(hi, child[mk] + delta));
      }
      nextPop.push(child);
    }
    pop = nextPop;
  }

  const allPts = Array.from(archive.values());
  const feasiblePts = allPts.filter((p) => (p.netKW ?? -1) >= 0);
  const pareto = computeParetoFront(feasiblePts.length >= 3 ? feasiblePts : allPts);

  // Guarantee AI solution lies strictly on the Pareto front in balanced/mass modes
  if ((objective === 'balanced' || objective === 'mass') && pareto.length) {
    let bestP: { pt: OptimizePoint; sim: BaseEvaluation; fit: number } | null = null;
    for (const pt of pareto) {
      const { fit, sim } = evalGene(pt.modules);
      if (!bestP || fit > bestP.fit) {
        bestP = { pt, sim, fit };
      }
    }
    if (bestP) {
      bestGene = { ...bestP.pt.modules };
      bestEval = { fit: bestP.fit, sim: bestP.sim };
      if (history.length) {
        history[history.length - 1] = {
          ...history[history.length - 1],
          bestFitness: +bestP.fit.toFixed(2),
          survivalScore: bestP.sim.survivalScore,
          massTonnes: bestP.sim.massTonnes,
        };
      }
    }
  }

  const step = Math.max(1, Math.floor(allPts.length / 65));
  const candidates = allPts.filter((_, i) => i % step === 0).slice(0, 65);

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
    duration_h: durationH,
    site_id: siteId,
    crew,
    best_modules: bestGene,
    evaluation: bestEval.sim,
    history,
    pareto,
    candidates,
    ml_meta: null,
  };
}

export async function executeEvolution(
  params: OptimizationRunParams
): Promise<{ result: OptimizationResult; isRemote: boolean }> {
  const secondSc: '' | ScenarioId =
    params.secondScenario && params.secondScenario !== params.scenario
      ? params.secondScenario
      : '';
  const apiSiteId = ['jezero', 'olympus', 'valles', 'gale'].includes(params.siteId)
    ? params.siteId
    : 'jezero';

  const remote = await optimizeBaseRemote({
    crew: params.crew,
    objective: params.objective,
    scenario: params.scenario,
    second_scenario: secondSc,
    intensity: params.intensity,
    second_intensity: secondSc ? params.secondIntensity : null,
    duration_h: params.durationH,
    generations: params.generations ?? 35,
    population: params.population ?? 40,
    site_id: apiSiteId,
  });

  if (remote && remote.best_modules) {
    let bestModules = { ...remote.best_modules };
    let evaluation = evaluateBase(bestModules, {
      crew: params.crew,
      scenario: params.scenario,
      secondScenario: secondSc,
      intensity: params.intensity,
      secondIntensity: secondSc ? params.secondIntensity : params.intensity,
      durationH: params.durationH,
      siteId: params.siteId,
      siteRadMSvDay: params.siteRadMSvDay ?? null,
    });

    let pareto = Array.isArray(remote.pareto) ? [...remote.pareto] : [];
    let candidates = Array.isArray(remote.candidates) ? [...remote.candidates] : [];

    if (!pareto.length) {
      const localAux = runLocalGenetic(params);
      const bestPt: OptimizePoint = {
        massTonnes: evaluation.massTonnes,
        survivalScore: evaluation.survivalScore,
        netKW: evaluation.netKW,
        radiationDoseMilliSv: evaluation.radiationDoseMilliSv,
        modules: { ...bestModules },
      };
      pareto = computeParetoFront([...localAux.candidates, ...localAux.pareto, bestPt]);
      candidates = localAux.candidates;
    }

    // Ensure star marker lies strictly on the Pareto front in balanced/mass modes
    if (params.objective === 'balanced' || params.objective === 'mass') {
      const onFront = pareto.some(
        (p) =>
          Math.abs(p.massTonnes - evaluation.massTonnes) < 0.05 &&
          p.survivalScore === evaluation.survivalScore
      );
      if (!onFront && pareto.length) {
        const match =
          pareto.find((p) => p.survivalScore >= evaluation.survivalScore) ||
          pareto[pareto.length - 1];
        if (match?.modules) {
          bestModules = { ...match.modules };
          evaluation = evaluateBase(bestModules, {
            crew: params.crew,
            scenario: params.scenario,
            secondScenario: secondSc,
            intensity: params.intensity,
            secondIntensity: secondSc ? params.secondIntensity : params.intensity,
            durationH: params.durationH,
            siteId: params.siteId,
            siteRadMSvDay: params.siteRadMSvDay ?? null,
          });
        }
      }
    }

    return {
      isRemote: true,
      result: {
        algorithm: remote.algorithm || 'surrogate-assisted-genetic',
        engine: remote.ml_meta ? 'fastapi-surrogate-ga' : 'fastapi-genetic',
        generations: remote.generations || 35,
        population: remote.population || 50,
        objective: params.objective,
        scenario: params.scenario,
        second_scenario: secondSc,
        intensity: params.intensity,
        second_intensity: params.secondIntensity,
        duration_h: params.durationH,
        site_id: params.siteId,
        crew: params.crew,
        best_modules: bestModules,
        evaluation,
        history: remote.history || [],
        pareto,
        candidates,
        ml_meta: remote.ml_meta ?? null,
      },
    };
  }

  return {
    isRemote: false,
    result: runLocalGenetic(params),
  };
}

export function buildExplanation(
  result: OptimizationResult,
  userEval: BaseEvaluation | null,
  siteLabel: string,
  locale: Locale
): string[] {
  const m = result.best_modules || {};
  const ev = result.evaluation;
  const sc = result.scenario;
  const sc2 = result.second_scenario && result.second_scenario !== sc ? result.second_scenario : '';
  const inten = result.intensity;
  const inten2 = result.second_intensity;
  const intenPct = Math.round(inten * 100);
  const inten2Pct = Math.round(inten2 * 100);
  const names = SCENARIO_NAMES[locale];
  const scTitle = sc2
    ? `${names[sc]} (${intenPct}%) + ${names[sc2]} (${inten2Pct}%)`
    : `${names[sc]} (${intenPct}%)`;
  const kFor = (s: ScenarioId) => (sc === s ? inten : sc2 === s ? inten2 : 0);

  const reasons: string[] = [];

  if (locale === 'en') {
    if (result.objective === 'mass') {
      reasons.push(
        `Minimum Mass mode (crew ${result.crew}): maintained ${ev.survivalScore}% survival at just ${ev.massTonnes} t — reducing launch fuel via Tsiolkovsky's rocket equation.`
      );
    } else if (result.objective === 'safety') {
      reasons.push(
        `Maximum Protection mode (crew ${result.crew}): prioritized safety margin (${ev.survivalScore}%) and radiation shielding (${ev.radiationDoseMilliSv} mSv over ${result.duration_h} h).`
      );
    } else {
      reasons.push(
        `Balanced (Pareto) mode (crew ${result.crew}): selected a Pareto-optimal trade-off at ${ev.massTonnes} t mass and ${ev.survivalScore}% survival.`
      );
    }

    const parts: string[] = [];
    if (kFor('dust') > 0 || kFor('power') > 0) {
      if ((m.kilopower || 0) > 0)
        parts.push(`${m.kilopower} × Reactor (${m.kilopower * 10} kW) offset solar attenuation`);
      else if ((m.battery || 0) > 0)
        parts.push(`batteries (${ev.totalBattKWh} kWh) cover peak deficit cleanly`);
    }
    if (kFor('radiation') > 0) {
      parts.push(
        `${m.shelter || 0} × Radiation Shelter reduce dose via 0.4^N to ${ev.radiationDoseMilliSv} mSv (${(m.shelter || 0) * 6} seats)`
      );
    }
    if (kFor('temperature') > 0) {
      parts.push(
        `dome heating (+${(4.5 * kFor('temperature')).toFixed(1)} kW) factored into ${ev.netKW >= 0 ? '+' : ''}${ev.netKW} kW balance`
      );
    }
    if (kFor('equipment') > 0) {
      parts.push('redundant generation and life-support margin built in for equipment faults');
    }
    if (parts.length) {
      reasons.push(`Scenario "${scTitle}" (${siteLabel}): ${parts.join('; ')}.`);
    }

    if (userEval) {
      const dm = +(ev.massTonnes - userEval.massTonnes).toFixed(1);
      const ds = ev.survivalScore - userEval.survivalScore;
      if (dm < -0.5 && ds >= 0) {
        reasons.push(
          `Compared to your base, AI saves ${Math.abs(dm)} t${ds > 0 ? ` and gains +${ds}% survival` : ' at equal safety'}.`
        );
      } else if (ds > 0) {
        reasons.push(`Survival improves by +${ds}% (${userEval.survivalScore}% → ${ev.survivalScore}%).`);
      } else if (dm < -0.5) {
        reasons.push(`Your base is safe, and AI cuts delivery mass by ${Math.abs(dm)} t.`);
      } else {
        reasons.push('Your current 3D base is already very close to the Pareto optimum!');
      }
    }
    return reasons.slice(0, 3);
  }

  if (locale === 'kk') {
    if (result.objective === 'mass') {
      reasons.push(
        `«Масса минимумы» режимі (${result.crew} адам): алгоритм небәрі ${ev.massTonnes} т массамен ${ev.survivalScore}% төзімділікті сақтады — Циолковский формуласы бойынша отын үнемделеді.`
      );
    } else if (result.objective === 'safety') {
      reasons.push(
        `«Қорғаныс максимумы» режимі (${result.crew} адам): қауіпсіздік қоры (${ev.survivalScore}%) мен экрандауға басымдық берілді (${result.duration_h} сағ ішінде ${ev.radiationDoseMilliSv} мЗв).`
      );
    } else {
      reasons.push(
        `«Теңгерім (Парето)» режимі (${result.crew} адам): масса (${ev.massTonnes} т) мен төзімділіктің (${ev.survivalScore}%) Парето-оптималды нүктесі таңдалды.`
      );
    }

    const parts: string[] = [];
    if (kFor('dust') > 0 || kFor('power') > 0) {
      if ((m.kilopower || 0) > 0)
        parts.push(`${m.kilopower} × Реактор (${m.kilopower * 10} кВт) күн қуатының төмендеуін жабады`);
      else if ((m.battery || 0) > 0)
        parts.push(`батареялар (${ev.totalBattKWh} кВт·сағ) энергия тапшылығын өтейді`);
    }
    if (kFor('radiation') > 0) {
      parts.push(
        `${m.shelter || 0} × Радиациялық пана дозаны 0.4^N заңымен ${ev.radiationDoseMilliSv} мЗв дейін азайтады`
      );
    }
    if (kFor('temperature') > 0) {
      parts.push(`жылыту (+${(4.5 * kFor('temperature')).toFixed(1)} кВт) ескеріліп, баланс ${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт болды`);
    }
    if (kFor('equipment') > 0) {
      parts.push('жабдық істен шыққанда генерация қоры қарастырылды');
    }
    if (parts.length) {
      reasons.push(`«${scTitle}» сценарийі (${siteLabel}): ${parts.join('; ')}.`);
    }

    if (userEval) {
      const dm = +(ev.massTonnes - userEval.massTonnes).toFixed(1);
      const ds = ev.survivalScore - userEval.survivalScore;
      if (dm < -0.5 && ds >= 0) {
        reasons.push(`Сіздің базаңызбен салыстырғанда ЖИ шешімі ${Math.abs(dm)} т жеңілірек${ds > 0 ? ` және +${ds}% сенімдірек` : ''}.`);
      } else if (ds > 0) {
        reasons.push(`Төзімділік +${ds}% өсті (${userEval.survivalScore}% → ${ev.survivalScore}%).`);
      } else if (dm < -0.5) {
        reasons.push(`ЖИ нұсқасы жеткізу массасынан ${Math.abs(dm)} т үнемдейді.`);
      } else {
        reasons.push('Сіздің қазіргі базаңыз Парето-оптимумға өте жақын!');
      }
    }
    return reasons.slice(0, 3);
  }

  // Russian (default)
  if (result.objective === 'mass') {
    reasons.push(
      `Режим «Минимум массы» (экипаж ${result.crew} чел.): алгоритм удержал выживаемость ${ev.survivalScore}% при массе всего ${ev.massTonnes} т — каждый сэкономленный килограмм снижает стартовую массу топлива по формуле Циолковского.`
    );
  } else if (result.objective === 'safety') {
    reasons.push(
      `Режим «Максимум защиты» (экипаж ${result.crew} чел.): приоритет отдан запасу прочности (${ev.survivalScore}%) и экранированию (доза ${ev.radiationDoseMilliSv} мЗв за ${result.duration_h} ч).`
    );
  } else {
    reasons.push(
      `Режим «Баланс (Парето)» (экипаж ${result.crew} чел.): выбрана точка на Парето-фронте с оптимальным соотношением массы (${ev.massTonnes} т) и выживаемости (${ev.survivalScore}%).`
    );
  }

  const parts: string[] = [];
  if (kFor('dust') > 0 || kFor('power') > 0) {
    if ((m.kilopower || 0) > 0)
      parts.push(`${m.kilopower} × Реактор (${m.kilopower * 10} кВт) компенсируют падение солнечной генерации`);
    else if ((m.battery || 0) > 0)
      parts.push(`батареи (${ev.totalBattKWh} кВт·ч) покрывают энергодефицит без лишних генераторов`);
  }
  if (kFor('radiation') > 0) {
    parts.push(
      `${m.shelter || 0} × Радиационное убежище снижают дозу по закону 0.4^N до ${ev.radiationDoseMilliSv} мЗв (вместимость ${(m.shelter || 0) * 6} чел.)`
    );
  }
  if (kFor('temperature') > 0) {
    parts.push(
      `учтён обогрев куполов (+${(4.5 * kFor('temperature')).toFixed(1)} кВт) с итоговым балансом ${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт`
    );
  }
  if (kFor('equipment') > 0) {
    parts.push('заложен резерв генерации и систем жизнеобеспечения при отказе техники');
  }
  if (parts.length) {
    const prefix = sc2
      ? `Комбинированный сценарий «${scTitle}» (${siteLabel})`
      : `Сценарий «${scTitle}» (${siteLabel})`;
    reasons.push(`${prefix}: ${parts.join('; ')}.`);
  }

  if (userEval) {
    const dm = +(ev.massTonnes - userEval.massTonnes).toFixed(1);
    const ds = ev.survivalScore - userEval.survivalScore;
    if (dm < -0.5 && ds >= 0) {
      reasons.push(
        `По сравнению с вашей базой решение ИИ легче на ${Math.abs(dm)} т${ds > 0 ? ` и надёжнее на +${ds}%` : ' при той же безопасности'}.`
      );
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

export interface StationInfrastructureItem {
  type: string;
  count: number;
}

export interface StationInfrastructurePlan {
  items: StationInfrastructureItem[];
  counts: Record<string, number>;
  totalAdded: number;
}

/**
 * Deterministic mandatory Mars station infrastructure scaled by crew size.
 * Preserves every module count chosen by the ML/GA optimizer and adds
 * authentic mission infrastructure (Lab, Storage, Radiators, Weather, Blast Wall,
 * Droneport, Workshop, Sabatier, Garage + Charger, Gym, Regolith, Observatory, Junction).
 */
export function computeStationInfrastructure(
  bestModules: Record<string, number>,
  crew: number,
  siteId = 'jezero'
): StationInfrastructurePlan {
  const c = Math.max(2, Number(crew) || 6);
  const kilopower = Math.max(0, Number(bestModules.kilopower) || 0);
  const existingWorkshop = Math.max(0, Number(bestModules.workshop) || 0);

  const counts: Record<string, number> = {};
  const add = (type: string, n: number) => {
    if (n > 0) counts[type] = (counts[type] || 0) + n;
  };

  // Tier 1: Mandatory for ANY Mars station (2-6+ crew)
  add('research', c >= 18 ? 2 : 1);
  add('storage', c >= 18 ? 2 : 1);
  if (existingWorkshop === 0) {
    add('workshop', 1);
    // Keep baseline Overview dust-storm power balance >= 0 when adding mandatory workshop (+1.5 kW)
    const testWithWorkshop = evaluateBase(
      { ...bestModules, workshop: 1 },
      { crew: c, scenario: 'dust', intensity: 0.65, durationH: 24, siteId }
    );
    if (testWithWorkshop.netKW < 0) {
      add('solar_field', 1);
    }
  }
  if (kilopower > 0) {
    add('radiator', Math.min(3, Math.max(1, Math.ceil(kilopower / 2))));
  }
  add('weather', 1);
  add('droneport', 1);
  add('blast_wall', c >= 9 ? 3 : 2);

  // Tier 2: Medium & large stations (10+ crew)
  if (c >= 10) {
    add('gym', 1);
    add('garage', 1);
    add('charger', 1);
    add('sabatier', 1);
    add('regolith', 1);
  }

  // Tier 3: Large campuses (18+ crew)
  if (c >= 18) {
    add('telescope', 1);
    add('junction', c >= 25 ? 2 : 1);
  }

  const order = [
    'research',
    'storage',
    'workshop',
    'gym',
    'junction',
    'radiator',
    'sabatier',
    'regolith',
    'garage',
    'charger',
    'droneport',
    'blast_wall',
    'weather',
    'telescope',
    'solar_field',
  ];
  const items: StationInfrastructureItem[] = order
    .filter((k) => (counts[k] || 0) > 0)
    .map((type) => ({ type, count: counts[type] }));

  return {
    items,
    counts,
    totalAdded: items.reduce((s, it) => s + it.count, 0),
  };
}

/**
 * Architectural Mars Station 3D Layout Engine.
 *
 * Builds an authentic, collision-free Martian campus integrating all ML/GA modules
 * plus crew-scaled mandatory station infrastructure:
 *  1. Central Hub-and-Spoke Living Core + flanking Research Lab(s) & Storage Bunker(s)
 *  2. Inner Alcove & North-West Protected Wing (Shelters closest to living domes,
 *     Corridor Junction hub(s), Sanitation, Greenhouse, Gym, Workshop)
 *  3. South-West Curved Solar & Battery Energy Park + Sabatier Propellant Plant
 *  4. South-East Nuclear Safety Exclusion Zone (Kilopower Reactors + Thermal Radiators)
 *  5. West Industrial Extraction (ISRU Drill + Regolith Processor),
 *     East-Northeast Logistics (Rover Garage + Charger, Blast Wall + Droneport),
 *     Open-Flank Weather Station & Quiet-Sky Astronomical Observatory.
 *
 * Enforces strict geometric clearances (0 module overlaps, 0 links slicing through domes)
 * and 100% compatibility with Habitat Constructor validation (`validateHabitatBase`).
 */
export function applyOptimizedBaseToStore(
  bestModules: Record<string, number>,
  crew: number,
  siteId = 'jezero'
) {
  const infra = computeStationInfrastructure(bestModules, crew, siteId).counts;

  const living = Math.max(1, Number(bestModules.living) || 1);
  const research = infra.research || 0;
  const storage = infra.storage || 0;
  let solarField = Math.max(0, Number(bestModules.solar_field) || 0) + (infra.solar_field || 0);
  const kilopower = Math.max(0, Number(bestModules.kilopower) || 0);
  const battery = Math.max(0, Number(bestModules.battery) || 0);
  const radiator = infra.radiator || 0;
  const shelter = Math.max(0, Number(bestModules.shelter) || 0);
  let sanitation = Math.max(0, Number(bestModules.sanitation) || 0);
  const greenhouse = Math.max(0, Number(bestModules.greenhouse) || 0);
  const workshop = Math.max(0, Number(bestModules.workshop) || 0) + (infra.workshop || 0);
  const gym = infra.gym || 0;
  const junction = infra.junction || 0;
  const drill = Math.max(0, Number(bestModules.drill) || 0);
  const regolith = infra.regolith || 0;
  const sabatier = infra.sabatier || 0;
  const garage = infra.garage || 0;
  const charger = infra.charger || 0;
  const weather = infra.weather || 0;
  const telescope = infra.telescope || 0;
  const blastWall = infra.blast_wall || 0;

  if (solarField === 0 && kilopower === 0) solarField = 1;
  if (sanitation === 0 && greenhouse === 0 && drill === 0) sanitation = 1;

  // Physical footprints derived directly from frontend/js/mars-models-3d.js
  const MODULE_RADIUS: Record<string, number> = {
    living_primary: 2.95,
    living: 2.5,
    research: 2.5,
    storage: 2.5,
    shelter: 2.25,
    greenhouse: 2.35,
    sanitation: 1.95,
    workshop: 2.1,
    gym: 2.2,
    junction: 1.9,
    solar_field: 2.45,
    battery: 2.05,
    kilopower: 2.15,
    radiator: 2.15,
    sabatier: 2.2,
    regolith: 2.1,
    drill: 1.85,
    garage: 2.35,
    charger: 1.85,
    droneport: 2.35,
    blast_wall: 2.75,
    weather: 1.35,
    telescope: 1.7,
  };

  const pos: Record<string, { x: number; z: number; ry: number }> = {};
  const radiusByKey: Record<string, number> = {};
  const extras: Array<{ key: string; type: string; x: number; z: number; ry: number }> = [];
  const links: Array<[string, string, string]> = [];
  const linkSet = new Set<string>();

  const snapHalf = (v: number) => Math.round(v * 2) / 2;
  const roundAngle = (a: number) => Math.round(a * 1000) / 1000;
  const faceToward = (fromX: number, fromZ: number, toX: number, toZ: number) =>
    roundAngle(Math.atan2(toX - fromX, toZ - fromZ));
  const faceAway = (fromX: number, fromZ: number, awayX: number, awayZ: number) =>
    roundAngle(Math.atan2(fromX - awayX, fromZ - awayZ));

  const getRadius = (type: string, isPrimary = false) =>
    isPrimary ? MODULE_RADIUS.living_primary : (MODULE_RADIUS[type] ?? 2.2);

  // Strict center-to-center collision check (>= 8.0m and >= r1 + r2 + 3.4m;
  // adjacent blast_wall segments join end-to-end with >= 5.35m pitch for 5.2m walls)
  const typeByKey: Record<string, string> = {};
  const hasCollision = (x: number, z: number, r: number, extraPad = 0, selfType = '') => {
    for (const [k, p] of Object.entries(pos)) {
      const otherR = radiusByKey[k] ?? 2.2;
      const bothWalls = selfType === 'blast_wall' && typeByKey[k] === 'blast_wall';
      const minDist = bothWalls ? 5.35 : Math.max(8.0, r + otherR + 3.4) + extraPad;
      if (Math.hypot(p.x - x, p.z - z) < minDist) return true;
    }
    return false;
  };

  const distPointToSeg = (
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };

  const orthoLinkClearance = (k1: string, k2: string, kind: string): number => {
    const p1 = pos[k1];
    const p2 = pos[k2];
    if (!p1 || !p2) return -999;
    const cx = p2.x;
    const cz = p1.z;
    const halfWidth = kind === 'corridor' ? 0.85 : 0.25;
    let minClear = Infinity;
    for (const [k, m] of Object.entries(pos)) {
      if (k === k1 || k === k2) continue;
      const mr = (radiusByKey[k] ?? 2.2) + halfWidth;
      const d1 = distPointToSeg(m.x, m.z, p1.x, p1.z, cx, cz) - mr;
      const d2 = distPointToSeg(m.x, m.z, cx, cz, p2.x, p2.z) - mr;
      const d = Math.min(d1, d2);
      if (d < minClear) minClear = d;
    }
    return minClear;
  };

  const addSmartLink = (k1: string, k2: string, kind: string) => {
    if (!k1 || !k2 || k1 === k2) return;
    const norm = k1 < k2 ? `${k1}|${k2}|${kind}` : `${k2}|${k1}|${kind}`;
    if (linkSet.has(norm)) return;
    linkSet.add(norm);
    const cForward = orthoLinkClearance(k1, k2, kind);
    const cReverse = orthoLinkClearance(k2, k1, kind);
    if (cReverse > cForward + 0.05) {
      links.push([k2, k1, kind]);
    } else {
      links.push([k1, k2, kind]);
    }
  };

  const bestAnchorFor = (
    targetKey: string,
    candidateKeys: string[],
    kind: string,
    preferSet?: Set<string>
  ): string => {
    const tp = pos[targetKey];
    let best = candidateKeys[0];
    let bestCost = Infinity;
    for (const cand of candidateKeys) {
      if (cand === targetKey) continue;
      const cp = pos[cand];
      if (!cp || !tp) continue;
      const dist = Math.hypot(cp.x - tp.x, cp.z - tp.z);
      const bestClr = Math.max(
        orthoLinkClearance(cand, targetKey, kind),
        orthoLinkClearance(targetKey, cand, kind)
      );
      const obstaclePenalty = bestClr < 0.35 ? 300 + Math.abs(bestClr - 0.35) * 60 : 0;
      const prefBonus = preferSet && preferSet.has(cand) ? -2.2 : 0;
      const cost = dist + obstaclePenalty + prefBonus;
      if (cost < bestCost) {
        bestCost = cost;
        best = cand;
      }
    }
    return best;
  };

  const hasClearLinkFrom = (
    x: number,
    z: number,
    anchorPool: string[],
    kind: string
  ): boolean => {
    const hw = kind === 'corridor' ? 0.85 : 0.25;
    for (const ak of anchorPool) {
      const ap = pos[ak];
      if (!ap) continue;
      let okA = true;
      let okB = true;
      for (const [k, m] of Object.entries(pos)) {
        if (k === ak) continue;
        const mr = (radiusByKey[k] ?? 2.2) + hw + 0.35;
        if (okA) {
          const dA = Math.min(
            distPointToSeg(m.x, m.z, x, z, ap.x, z),
            distPointToSeg(m.x, m.z, ap.x, z, ap.x, ap.z)
          );
          if (dA < mr) okA = false;
        }
        if (okB) {
          const dB = Math.min(
            distPointToSeg(m.x, m.z, ap.x, ap.z, x, ap.z),
            distPointToSeg(m.x, m.z, x, ap.z, x, z)
          );
          if (dB < mr) okB = false;
        }
        if (!okA && !okB) break;
      }
      if (okA || okB) return true;
    }
    return false;
  };

  // Find a collision-free (and ideally link-clear) position near (idealX, idealZ) within a sector
  const findPlacement = (
    type: string,
    idealX: number,
    idealZ: number,
    sectorAngleRad?: number,
    extraPad = 0,
    linkCheck?: { pool: string[]; kind: string }
  ): { x: number; z: number; r: number } => {
    const r = getRadius(type);
    const fits = (x: number, z: number, requireLinkClear: boolean) => {
      if (hasCollision(x, z, r, extraPad, type)) return false;
      if (requireLinkClear && linkCheck && linkCheck.pool.length > 0) {
        return hasClearLinkFrom(x, z, linkCheck.pool, linkCheck.kind);
      }
      return true;
    };

    let fx = snapHalf(idealX);
    let fz = snapHalf(idealZ);
    if (!fits(fx, fz, true)) {
      const baseAngle =
        sectorAngleRad !== undefined ? sectorAngleRad : Math.atan2(idealZ, idealX);
      const baseDist = Math.max(8.5, Math.hypot(idealX, idealZ));
      let placed = false;
      for (const reqClear of [true, false]) {
        if (placed) break;
        for (let ring = 0; ring < 12 && !placed; ring++) {
          const dist = baseDist + ring * 4.0;
          const maxSteps = 14 + ring * 4;
          for (let s = 0; s <= maxSteps && !placed; s++) {
            const sign = s % 2 === 0 ? 1 : -1;
            const stepIdx = Math.ceil(s / 2);
            const ang = baseAngle + sign * stepIdx * 0.15;
            const cx = snapHalf(Math.cos(ang) * dist);
            const cz = snapHalf(Math.sin(ang) * dist);
            if (fits(cx, cz, reqClear)) {
              fx = cx;
              fz = cz;
              placed = true;
            }
          }
        }
      }
    }
    return { x: fx, z: fz, r };
  };

  const placeCore = (
    coreType: 'research' | 'storage',
    index: number,
    idealX: number,
    idealZ: number,
    ryOrFn: number | ((x: number, z: number) => number),
    sectorAngleRad?: number,
    linkCheck?: { pool: string[]; kind: string }
  ) => {
    const { x, z, r } = findPlacement(coreType, idealX, idealZ, sectorAngleRad, 0, linkCheck);
    const ry = typeof ryOrFn === 'function' ? roundAngle(ryOrFn(x, z)) : roundAngle(ryOrFn);
    const key = `${coreType}_${index}`;
    pos[key] = { x, z, ry };
    radiusByKey[key] = r;
    typeByKey[key] = coreType;
    return key;
  };

  const placeExtra = (
    type: string,
    idealX: number,
    idealZ: number,
    ryOrFn: number | ((x: number, z: number) => number),
    sectorAngleRad?: number,
    extraPad = 0,
    linkCheck?: { pool: string[]; kind: string }
  ) => {
    const { x, z, r } = findPlacement(type, idealX, idealZ, sectorAngleRad, extraPad, linkCheck);
    const ry = typeof ryOrFn === 'function' ? roundAngle(ryOrFn(x, z)) : roundAngle(ryOrFn);
    const key = `extra_${type}_${extras.length}`;
    extras.push({ key, type, x, z, ry });
    pos[key] = { x, z, ry };
    radiusByKey[key] = r;
    typeByKey[key] = type;
    return key;
  };

  // =========================================================================
  // 1. CENTRAL LIVING CORE (Architectural Hub-and-Spoke / Star / Campus)
  // =========================================================================
  const livingKeys: string[] = [];
  const livingSlots: Array<{ x: number; z: number; parentIdx: number }> = [];

  if (living === 1) {
    livingSlots.push({ x: 0, z: 0, parentIdx: -1 });
  } else if (living === 2) {
    livingSlots.push({ x: -5, z: 0, parentIdx: -1 });
    livingSlots.push({ x: 5, z: 0, parentIdx: 0 });
  } else if (living === 3) {
    livingSlots.push({ x: 0, z: 2, parentIdx: -1 });
    livingSlots.push({ x: -8.5, z: -4.5, parentIdx: 0 });
    livingSlots.push({ x: 8.5, z: -4.5, parentIdx: 0 });
  } else if (living === 4) {
    livingSlots.push({ x: 0, z: 0, parentIdx: -1 });
    livingSlots.push({ x: -9.5, z: 0, parentIdx: 0 });
    livingSlots.push({ x: 9.5, z: 0, parentIdx: 0 });
    livingSlots.push({ x: 0, z: -9.5, parentIdx: 0 });
  } else {
    livingSlots.push({ x: 0, z: 0, parentIdx: -1 });
    livingSlots.push({ x: -9.5, z: 0, parentIdx: 0 });
    livingSlots.push({ x: 9.5, z: 0, parentIdx: 0 });
    livingSlots.push({ x: 0, z: -9.5, parentIdx: 0 });
    livingSlots.push({ x: 0, z: 9.5, parentIdx: 0 });

    const extraRing: Array<{ x: number; z: number; parentIdx: number }> = [
      { x: -9.5, z: -9.5, parentIdx: 1 },
      { x: 9.5, z: -9.5, parentIdx: 2 },
      { x: -9.5, z: 9.5, parentIdx: 1 },
      { x: 9.5, z: 9.5, parentIdx: 2 },
      { x: -19, z: 0, parentIdx: 1 },
      { x: 19, z: 0, parentIdx: 2 },
      { x: 0, z: -19, parentIdx: 3 },
      { x: 0, z: 19, parentIdx: 4 },
    ];
    for (let i = 5; i < living; i++) {
      if (i - 5 < extraRing.length) {
        livingSlots.push(extraRing[i - 5]);
      } else {
        const ang = ((i - 5) / Math.max(1, living - 5)) * Math.PI * 2;
        livingSlots.push({
          x: snapHalf(Math.cos(ang) * 26),
          z: snapHalf(Math.sin(ang) * 26),
          parentIdx: 0,
        });
      }
    }
  }

  for (let i = 0; i < living; i++) {
    const slot = livingSlots[i];
    const key = `living_${i}`;
    const r = getRadius('living', i === 0);
    let fx = snapHalf(slot.x);
    let fz = snapHalf(slot.z);
    if (hasCollision(fx, fz, r)) {
      const ang = Math.atan2(fz || -1, fx || 1);
      for (let d = 10; d <= 36; d += 3) {
        const cx = snapHalf(Math.cos(ang) * d);
        const cz = snapHalf(Math.sin(ang) * d);
        if (!hasCollision(cx, cz, r)) {
          fx = cx;
          fz = cz;
          break;
        }
      }
    }
    const ry = i === 0 ? 0 : faceToward(fx, fz, 0, 0);
    pos[key] = { x: fx, z: fz, ry };
    radiusByKey[key] = r;
    typeByKey[key] = 'living';
    livingKeys.push(key);

    if (slot.parentIdx >= 0 && livingKeys[slot.parentIdx]) {
      const parentKey = livingKeys[slot.parentIdx];
      addSmartLink(parentKey, key, 'corridor');
      addSmartLink(parentKey, key, 'power');
      addSmartLink(parentKey, key, 'water');
    }
  }

  const coreRadius = Math.max(
    4.5,
    ...livingKeys.map((k) => Math.hypot(pos[k].x, pos[k].z) + (radiusByKey[k] ?? 2.5))
  );

  const livingSet = new Set(livingKeys);
  const pressurizedKeys: string[] = [...livingKeys];
  const waterSourceKeys: string[] = [];

  // 1b. Core Science Lab(s) & Storage Bunker(s) docking straight to the central living hub
  for (let i = 0; i < research; i++) {
    const ang = i === 0 ? -Math.PI * 0.28 : -Math.PI * 0.62; // NNE first, NNW second
    const dist = coreRadius + 6.5 + i * 3.5;
    const key = placeCore(
      'research',
      i,
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', livingSet);
    pos[key].ry = faceToward(pos[key].x, pos[key].z, pos[anchor].x, pos[anchor].z);
    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    pressurizedKeys.push(key);
  }

  for (let i = 0; i < storage; i++) {
    const ang = i === 0 ? Math.PI * 0.96 : -Math.PI * 0.88; // West first, WNW second (near industrial/logistics)
    const dist = coreRadius + 6.5 + i * 3.5;
    const key = placeCore(
      'storage',
      i,
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', livingSet);
    pos[key].ry = faceToward(pos[key].x, pos[key].z, pos[anchor].x, pos[anchor].z);
    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    pressurizedKeys.push(key);
  }

  // 1c. Corridor Junction Hub(s) for large campuses (18+ crew) acting as pressurized distribution nodes
  const junctionKeys: string[] = [];
  for (let i = 0; i < junction; i++) {
    const ang = i === 0 ? -Math.PI * 0.5 : -Math.PI * 0.72; // North gateway, then NW branch
    const dist = coreRadius + 6.8 + i * 2.5;
    const key = placeExtra(
      'junction',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      0,
      ang,
      0,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', livingSet);
    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    junctionKeys.push(key);
    pressurizedKeys.push(key);
  }

  // =========================================================================
  // 2. PROTECTED SAFETY & SCIENCE WING (Inner Alcoves + North-West Arc)
  // =========================================================================
  // 2a. Radiation Shelters: tucked into inner courtyards & close flanks for fastest evacuation
  const shelterCandidates: Array<{ x: number; z: number; anchorIdx: number }> = [];
  if (living === 1) {
    shelterCandidates.push(
      { x: -6.5, z: -7, anchorIdx: 0 },
      { x: 6.5, z: -7, anchorIdx: 0 },
      { x: 0, z: -10, anchorIdx: 0 }
    );
  } else if (living === 2) {
    shelterCandidates.push(
      { x: -5, z: -9, anchorIdx: 0 },
      { x: 5, z: -9, anchorIdx: 1 },
      { x: -14, z: 0, anchorIdx: 0 },
      { x: 14, z: 0, anchorIdx: 1 }
    );
  } else if (living === 3) {
    shelterCandidates.push(
      { x: 0, z: -9.5, anchorIdx: 0 },
      { x: -16.5, z: -4.5, anchorIdx: 1 },
      { x: 16.5, z: -4.5, anchorIdx: 2 },
      { x: -8.5, z: -13.5, anchorIdx: 1 },
      { x: 8.5, z: -13.5, anchorIdx: 2 }
    );
  } else if (living === 4) {
    shelterCandidates.push(
      { x: -9.5, z: -9.5, anchorIdx: 1 },
      { x: 9.5, z: -9.5, anchorIdx: 2 },
      { x: -9.5, z: 9.5, anchorIdx: 1 },
      { x: 0, z: -19, anchorIdx: 3 },
      { x: -19, z: 0, anchorIdx: 1 }
    );
  } else {
    shelterCandidates.push(
      { x: -9.5, z: -9.5, anchorIdx: 3 },
      { x: 9.5, z: -9.5, anchorIdx: 3 },
      { x: -9.5, z: 9.5, anchorIdx: 4 },
      { x: 9.5, z: 9.5, anchorIdx: 4 },
      { x: 0, z: -19, anchorIdx: 3 },
      { x: -19, z: 0, anchorIdx: 1 },
      { x: -18, z: -9.5, anchorIdx: 1 },
      { x: 18, z: -9.5, anchorIdx: 2 }
    );
  }

  for (let i = 0; i < shelter; i++) {
    const slot = shelterCandidates[i];
    let idealX: number;
    let idealZ: number;
    let sectorAng = -Math.PI * 0.5;
    if (slot) {
      idealX = slot.x;
      idealZ = slot.z;
      sectorAng = Math.atan2(idealZ, idealX);
    } else {
      const ang = -Math.PI * 0.78 + (i - shelterCandidates.length + 1) * 0.34;
      const dist = coreRadius + 8.5;
      idealX = Math.cos(ang) * dist;
      idealZ = Math.sin(ang) * dist;
      sectorAng = ang;
    }

    const prefAnchorKey =
      slot && livingKeys[slot.anchorIdx] ? livingKeys[slot.anchorIdx] : livingKeys[0];
    const prefPos = pos[prefAnchorKey];
    const key = placeExtra(
      'shelter',
      idealX,
      idealZ,
      (x, z) => faceToward(x, z, prefPos.x, prefPos.z),
      sectorAng,
      0,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', livingSet);
    pos[key].ry = faceToward(pos[key].x, pos[key].z, pos[anchor].x, pos[anchor].z);
    extras[extras.length - 1].ry = pos[key].ry;

    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    pressurizedKeys.push(key);
  }

  // 2b. Life-Support, Habitation Amenities & Workshop Wing fanned across North & NW sector
  const scienceWingList: string[] = [
    ...Array(sanitation).fill('sanitation'),
    ...Array(greenhouse).fill('greenhouse'),
    ...Array(gym).fill('gym'),
    ...Array(workshop).fill('workshop'),
  ];
  const northStartAng = -Math.PI * 0.84; // ~ -151° (WNW)
  const northEndAng = -Math.PI * 0.24; // ~ -43° (NNE)
  const northArcRadius = coreRadius + 7.8;
  const hubPreferSet = new Set([...livingKeys, ...junctionKeys]);

  scienceWingList.forEach((type, idx) => {
    const perRing = Math.max(
      4,
      Math.min(7, Math.ceil((northArcRadius * (northEndAng - northStartAng)) / 9.4))
    );
    const ring = Math.floor(idx / perRing);
    const inRingIdx = idx % perRing;
    const inRingCount = Math.min(perRing, scienceWingList.length - ring * perRing);
    const frac = inRingCount === 1 ? 0.5 : inRingIdx / (inRingCount - 1);
    const ang = northStartAng + frac * (northEndAng - northStartAng);
    const dist = northArcRadius + ring * 9.4;
    const idealX = Math.cos(ang) * dist;
    const idealZ = Math.sin(ang) * dist;

    const key = placeExtra(
      type,
      idealX,
      idealZ,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', hubPreferSet);
    pos[key].ry = faceToward(pos[key].x, pos[key].z, pos[anchor].x, pos[anchor].z);
    extras[extras.length - 1].ry = pos[key].ry;

    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    if (type === 'sanitation' || type === 'greenhouse') {
      addSmartLink(anchor, key, 'water');
      waterSourceKeys.push(key);
    }
    pressurizedKeys.push(key);
  });

  // =========================================================================
  // 3. SOUTH-WEST SOLAR & BATTERY ENERGY PARK (+ SABATIER PROPELLANT PLANT)
  // =========================================================================
  const powerSourceKeys: string[] = [];
  const swStartAng = Math.PI * 0.58; // +104° (SSW)
  const swEndAng = Math.PI * 0.90; // +162° (WSW)
  const battRadius = coreRadius + 7.8;
  const solarBaseRadius = battery > 0 ? coreRadius + 15.2 : coreRadius + 9.4;

  // 3a. Battery Substation along the inner Southwest chord
  const batteryKeys: string[] = [];
  for (let i = 0; i < battery; i++) {
    const perRing = Math.max(3, Math.floor((battRadius * (swEndAng - swStartAng)) / 9.0));
    const ring = Math.floor(i / perRing);
    const inRingIdx = i % perRing;
    const inRingCount = Math.min(perRing, battery - ring * perRing);
    const frac = inRingCount === 1 ? 0.5 : inRingIdx / (inRingCount - 1);
    const ang = swStartAng + frac * (swEndAng - swStartAng);
    const dist = battRadius + ring * 8.8;
    const battFeedPool = ring === 0 ? pressurizedKeys : batteryKeys;
    const key = placeExtra(
      'battery',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0,
      { pool: battFeedPool, kind: 'power' }
    );
    batteryKeys.push(key);
    powerSourceKeys.push(key);

    const anchor = bestAnchorFor(
      key,
      ring === 0 ? pressurizedKeys : batteryKeys.slice(0, -1),
      'power',
      livingSet
    );
    addSmartLink(anchor, key, 'power');
  }

  // 3b. Curved Sunward Solar Farm (panels gently fanned toward Martian South +Z)
  const solarKeys: string[] = [];
  for (let i = 0; i < solarField; i++) {
    const perRing = Math.max(4, Math.floor((solarBaseRadius * (swEndAng - swStartAng)) / 9.4));
    const ring = Math.floor(i / perRing);
    const inRingIdx = i % perRing;
    const inRingCount = Math.min(perRing, solarField - ring * perRing);
    const frac = inRingCount === 1 ? 0.45 : inRingIdx / (inRingCount - 1);
    const ang = swStartAng + frac * (swEndAng - swStartAng);
    const dist = solarBaseRadius + ring * 9.2;
    const sunFanRy = (frac - 0.5) * 0.32;
    const solarLinkPool =
      solarKeys.length > 0 ? solarKeys : batteryKeys.length > 0 ? batteryKeys : pressurizedKeys;
    const key = placeExtra(
      'solar_field',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      sunFanRy,
      ang,
      0,
      { pool: solarLinkPool, kind: 'power' }
    );
    solarKeys.push(key);
    powerSourceKeys.push(key);

    if (solarKeys.length > 1) {
      const prevSolar = solarKeys.slice(0, -1);
      const feedPool =
        inRingIdx === 0 && batteryKeys.length > 0 ? [...batteryKeys, ...prevSolar] : prevSolar;
      const anchor = bestAnchorFor(key, feedPool, 'power');
      addSmartLink(anchor, key, 'power');
    } else {
      const feedPool = batteryKeys.length > 0 ? batteryKeys : pressurizedKeys;
      const anchor = bestAnchorFor(key, feedPool, 'power', livingSet);
      addSmartLink(anchor, key, 'power');
    }
  }

  // 3c. Sabatier Propellant Plant (CH4/LOX) in the South industrial-energy transition zone
  for (let i = 0; i < sabatier; i++) {
    const ang = Math.PI * 0.50 + i * 0.16; // Due South (+90°), between Solar Park & Nuclear Zone
    const dist = coreRadius + 13.5 + i * 9.0;
    const feedPool = [...powerSourceKeys, ...pressurizedKeys];
    const key = placeExtra(
      'sabatier',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0.4,
      { pool: feedPool, kind: 'power' }
    );
    const anchor = bestAnchorFor(key, feedPool, 'power', livingSet);
    addSmartLink(anchor, key, 'power');
  }

  // =========================================================================
  // 4. SOUTH-EAST NUCLEAR SAFETY ZONE (Kilopower Reactors + Thermal Radiators)
  // =========================================================================
  const reactorKeys: string[] = [];
  if (kilopower > 0) {
    const seStartAng = Math.PI * 0.14; // +25° (ESE)
    const seEndAng = Math.PI * 0.40; // +72° (SSE)
    const reactorBaseDist = coreRadius + 14.0;

    for (let i = 0; i < kilopower; i++) {
      const perRing = Math.max(3, Math.floor((reactorBaseDist * (seEndAng - seStartAng)) / 9.4));
      const ring = Math.floor(i / perRing);
      const inRingIdx = i % perRing;
      const inRingCount = Math.min(perRing, kilopower - ring * perRing);
      const frac = inRingCount === 1 ? 0.5 : inRingIdx / (inRingCount - 1);
      const ang = seStartAng + frac * (seEndAng - seStartAng);
      const dist = reactorBaseDist + ring * 9.4;
      const linkPool = reactorKeys.length > 0 ? reactorKeys : pressurizedKeys;
      const key = placeExtra(
        'kilopower',
        Math.cos(ang) * dist,
        Math.sin(ang) * dist,
        (x, z) => faceToward(x, z, 0, 0),
        ang,
        0.6,
        { pool: linkPool, kind: 'power' }
      );
      reactorKeys.push(key);
      powerSourceKeys.push(key);
      if (reactorKeys.length > 1) {
        const rNeighbor = bestAnchorFor(key, reactorKeys.slice(0, -1), 'power');
        addSmartLink(rNeighbor, key, 'power');
      }
    }

    // High-voltage trunk from nearest unobstructed reactor to pressurized core
    let bestReactor = reactorKeys[0];
    let bestTarget = livingKeys[0];
    let bestCost = Infinity;
    for (const rk of reactorKeys) {
      const tk = bestAnchorFor(rk, pressurizedKeys, 'power', livingSet);
      const clr = Math.max(
        orthoLinkClearance(rk, tk, 'power'),
        orthoLinkClearance(tk, rk, 'power')
      );
      const cost =
        Math.hypot(pos[rk].x - pos[tk].x, pos[rk].z - pos[tk].z) +
        (clr < 0.35 ? 300 : 0) +
        (livingSet.has(tk) ? -2.0 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        bestReactor = rk;
        bestTarget = tk;
      }
    }
    addSmartLink(bestReactor, bestTarget, 'power');

    // 4b. Thermal Radiators flanking the reactor exclusion zone for heat rejection
    for (let i = 0; i < radiator; i++) {
      const frac = radiator === 1 ? 0.5 : i / (radiator - 1);
      const ang = seStartAng - 0.08 + frac * (seEndAng - seStartAng + 0.14);
      const dist = reactorBaseDist - 6.8 + (i % 2) * 2.0;
      const key = placeExtra(
        'radiator',
        Math.cos(ang) * dist,
        Math.sin(ang) * dist,
        (x, z) => faceToward(x, z, 0, 0) + Math.PI / 2,
        ang,
        0,
        { pool: reactorKeys, kind: 'power' }
      );
      const anchor = bestAnchorFor(key, reactorKeys, 'power');
      addSmartLink(anchor, key, 'power');
    }
  }

  // =========================================================================
  // 5. WEST INDUSTRIAL EXTRACTION (ISRU Drill + Regolith Processor)
  // =========================================================================
  const industrialKeys: string[] = [];
  for (let i = 0; i < drill; i++) {
    const ang = Math.PI * 0.98 + (i - (drill - 1) / 2) * 0.22; // ~176° (West)
    const dist = coreRadius + 13.5;
    const key = placeExtra(
      'drill',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0,
      { pool: pressurizedKeys, kind: 'power' }
    );
    const pAnchor = bestAnchorFor(key, pressurizedKeys, 'power', livingSet);
    addSmartLink(pAnchor, key, 'power');
    const wPool = waterSourceKeys.length ? waterSourceKeys : pressurizedKeys;
    const wAnchor = bestAnchorFor(key, wPool, 'water');
    addSmartLink(wAnchor, key, 'water');
    waterSourceKeys.push(key);
    industrialKeys.push(key);
  }

  for (let i = 0; i < regolith; i++) {
    const ang = -Math.PI * 0.94 - i * 0.18; // ~ -169° (WNW, right beside drill & storage)
    const dist = coreRadius + 14.0 + i * 8.5;
    const feedPool = industrialKeys.length ? [...industrialKeys, ...pressurizedKeys] : pressurizedKeys;
    const key = placeExtra(
      'regolith',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0,
      { pool: feedPool, kind: 'power' }
    );
    const anchor = bestAnchorFor(key, feedPool, 'power', livingSet);
    addSmartLink(anchor, key, 'power');
    industrialKeys.push(key);
  }

  // =========================================================================
  // 6. EAST-NORTHEAST LOGISTICS (Rover Garage + Charger, Blast Wall + Droneport)
  // =========================================================================
  // 6a. Pressurized Rover Garage (door facing OUTWARD for surface excursions) + Charger pad
  const garageKeys: string[] = [];
  for (let i = 0; i < garage; i++) {
    const ang = Math.PI * 0.02 + i * 0.16; // Due East (~ +4°), open rover egress
    const dist = coreRadius + 8.8;
    const key = placeExtra(
      'garage',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceAway(x, z, 0, 0),
      ang,
      0,
      { pool: pressurizedKeys, kind: 'corridor' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'corridor', livingSet);
    // Keep rover bay door (+Z) facing outward away from connected dome
    pos[key].ry = faceAway(pos[key].x, pos[key].z, pos[anchor].x, pos[anchor].z);
    extras[extras.length - 1].ry = pos[key].ry;
    addSmartLink(anchor, key, 'corridor');
    addSmartLink(anchor, key, 'power');
    garageKeys.push(key);
    pressurizedKeys.push(key);
  }

  for (let i = 0; i < charger; i++) {
    const gPos = garageKeys[0] ? pos[garageKeys[0]] : null;
    const ang = gPos ? Math.atan2(gPos.z, gPos.x) + 0.14 : Math.PI * 0.06;
    const dist = gPos ? Math.hypot(gPos.x, gPos.z) + 8.8 : coreRadius + 13.0;
    const feedPool = garageKeys.length ? garageKeys : pressurizedKeys;
    const key = placeExtra(
      'charger',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceToward(x, z, 0, 0),
      ang,
      0,
      { pool: feedPool, kind: 'power' }
    );
    const anchor = bestAnchorFor(key, feedPool, 'power');
    addSmartLink(anchor, key, 'power');
  }

  // 6b. Multi-segment curved Blast Barrier (2-3 blast_wall sections) + Unobstructed Droneport Pad
  // Find a clean North-East landing zone where BOTH the droneport and its entire curved blast berm fit
  // as one cohesive unit with zero collisions and a clean 90° cable path around the barrier flank.
  const dpBaseAng = -Math.PI * 0.16; // ~ -29° (ENE)
  const dpBaseDist = coreRadius + 21.5;
  const wallArcRadius = 8.6; // > 2.35 + 2.75 + 3.4 = 8.5m clearance from droneport
  const wallOffsets =
    blastWall >= 3 ? [-0.66, 0, 0.66] : blastWall === 2 ? [-0.34, 0.34] : blastWall === 1 ? [0] : [];

  const dpRadius = getRadius('droneport');
  const bwRadius = getRadius('blast_wall');

  let chosenDpX = snapHalf(Math.cos(dpBaseAng) * dpBaseDist);
  let chosenDpZ = snapHalf(Math.sin(dpBaseAng) * dpBaseDist);
  let chosenWalls: Array<{ x: number; z: number; ry: number }> = [];

  const computeWallsFor = (dx: number, dz: number) => {
    const towardBaseAng = Math.atan2(-dz, -dx);
    return wallOffsets.map((off) => {
      const a = towardBaseAng + off;
      const wx = snapHalf(dx + Math.cos(a) * wallArcRadius);
      const wz = snapHalf(dz + Math.sin(a) * wallArcRadius);
      return { x: wx, z: wz, ry: faceToward(wx, wz, dx, dz) };
    });
  };

  let foundLandingCluster = false;
  for (let dStep = 0; dStep <= 6 && !foundLandingCluster; dStep++) {
    const dist = dpBaseDist + dStep * 3.5;
    for (let aStep = 0; aStep <= 8 && !foundLandingCluster; aStep++) {
      const sign = aStep % 2 === 0 ? 1 : -1;
      const ang = dpBaseAng + sign * Math.ceil(aStep / 2) * 0.08;
      const dx = snapHalf(Math.cos(ang) * dist);
      const dz = snapHalf(Math.sin(ang) * dist);
      if (hasCollision(dx, dz, dpRadius, 0.6, 'droneport')) continue;

      const walls = computeWallsFor(dx, dz);
      const allWallsClear = walls.every((w) => {
        if (Math.hypot(w.x - dx, w.z - dz) < Math.max(8.0, dpRadius + bwRadius + 3.2)) return false;
        return !hasCollision(w.x, w.z, bwRadius, 0.2, 'blast_wall');
      });
      if (!allWallsClear) continue;

      // Ensure pairwise wall pitch stays >= 5.35m (5.2m physical width -> clean hairline joint, no overlap)
      let pairwiseOk = true;
      for (let wi = 0; wi < walls.length; wi++) {
        for (let wj = wi + 1; wj < walls.length; wj++) {
          if (Math.hypot(walls[wi].x - walls[wj].x, walls[wi].z - walls[wj].z) < 5.35) {
            pairwiseOk = false;
          }
        }
      }
      if (!pairwiseOk) continue;

      // Verify at least one anchor has an unobstructed 90° cable path AROUND all blast_wall segments
      const dpAnchors = [...pressurizedKeys, ...garageKeys];
      let hasCleanCable = false;
      for (const ak of dpAnchors) {
        const ap = pos[ak];
        if (!ap) continue;
        let okA = true;
        let okB = true;
        // Check against existing modules
        for (const [k, m] of Object.entries(pos)) {
          if (k === ak) continue;
          const mr = (radiusByKey[k] ?? 2.2) + 0.6;
          if (okA && Math.min(distPointToSeg(m.x, m.z, dx, dz, ap.x, dz), distPointToSeg(m.x, m.z, ap.x, dz, ap.x, ap.z)) < mr) okA = false;
          if (okB && Math.min(distPointToSeg(m.x, m.z, ap.x, ap.z, dx, ap.z), distPointToSeg(m.x, m.z, dx, ap.z, dx, dz)) < mr) okB = false;
          if (!okA && !okB) break;
        }
        // Check against the candidate blast_wall segments
        if (okA || okB) {
          const wMr = bwRadius + 0.65;
          for (const w of walls) {
            if (okA && Math.min(distPointToSeg(w.x, w.z, dx, dz, ap.x, dz), distPointToSeg(w.x, w.z, ap.x, dz, ap.x, ap.z)) < wMr) okA = false;
            if (okB && Math.min(distPointToSeg(w.x, w.z, ap.x, ap.z, dx, ap.z), distPointToSeg(w.x, w.z, dx, ap.z, dx, dz)) < wMr) okB = false;
            if (!okA && !okB) break;
          }
        }
        if (okA || okB) {
          hasCleanCable = true;
          break;
        }
      }
      if (!hasCleanCable) continue;

      chosenDpX = dx;
      chosenDpZ = dz;
      chosenWalls = walls;
      foundLandingCluster = true;
    }
  }

  // Place Droneport at the validated coordinates
  const dpKey = `extra_droneport_${extras.length}`;
  const dpRy = faceToward(chosenDpX, chosenDpZ, 0, 0);
  extras.push({ key: dpKey, type: 'droneport', x: chosenDpX, z: chosenDpZ, ry: dpRy });
  pos[dpKey] = { x: chosenDpX, z: chosenDpZ, ry: dpRy };
  radiusByKey[dpKey] = dpRadius;
  typeByKey[dpKey] = 'droneport';

  // Place the cohesive 2-3 section Blast Wall arc facing the Droneport
  const wallsToPlace = chosenWalls.length ? chosenWalls : computeWallsFor(chosenDpX, chosenDpZ);
  for (const w of wallsToPlace) {
    const bwKey = `extra_blast_wall_${extras.length}`;
    extras.push({ key: bwKey, type: 'blast_wall', x: w.x, z: w.z, ry: w.ry });
    pos[bwKey] = { x: w.x, z: w.z, ry: w.ry };
    radiusByKey[bwKey] = bwRadius;
    typeByKey[bwKey] = 'blast_wall';
  }

  // Wire Droneport power cleanly AROUND the multi-section Blast Wall
  const dpAnchor = bestAnchorFor(dpKey, [...pressurizedKeys, ...garageKeys], 'power', livingSet);
  addSmartLink(dpAnchor, dpKey, 'power');

  // =========================================================================
  // 7. OPEN-FLANK WEATHER STATION & QUIET-SKY OBSERVATORY (18+ crew)
  // =========================================================================
  for (let i = 0; i < weather; i++) {
    const ang = -Math.PI * 0.36; // Open NNE clear wind exposure
    const dist = coreRadius + 15.5;
    const key = placeExtra(
      'weather',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      0,
      ang,
      0,
      { pool: pressurizedKeys, kind: 'power' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'power');
    addSmartLink(anchor, key, 'power');
  }

  for (let i = 0; i < telescope; i++) {
    const ang = -Math.PI * 0.72; // Far NNW dark-sky quiet flank (opposite Droneport & Reactors)
    const dist = coreRadius + 19.5;
    const key = placeExtra(
      'telescope',
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      (x, z) => faceAway(x, z, 0, 0),
      ang,
      0.6,
      { pool: pressurizedKeys, kind: 'power' }
    );
    const anchor = bestAnchorFor(key, pressurizedKeys, 'power');
    addSmartLink(anchor, key, 'power');
  }

  // Guarantee primary living hub always has direct water & power links for Constructor validation
  if (powerSourceKeys.length) {
    const hasPowerOn0 = links.some(
      ([a, b, k]) => k === 'power' && (a === 'living_0' || b === 'living_0')
    );
    if (!hasPowerOn0) {
      const pHub = bestAnchorFor('living_0', powerSourceKeys, 'power');
      addSmartLink(pHub, 'living_0', 'power');
    }
  }
  if (waterSourceKeys.length) {
    const hasWaterOn0 = links.some(
      ([a, b, k]) => k === 'water' && (a === 'living_0' || b === 'living_0')
    );
    if (!hasWaterOn0) {
      const wHub = bestAnchorFor('living_0', waterSourceKeys, 'water');
      addSmartLink(wHub, 'living_0', 'water');
    }
  }

  // Final post-placement pass: re-orient any link's 90° elbow (or reroute a leaf endpoint without detaching it)
  const allPoweredKeys = [...pressurizedKeys, ...powerSourceKeys, ...industrialKeys];
  const degreeOf = (key: string, kind: string) =>
    links.reduce((acc, [a, b, k]) => acc + (k === kind && (a === key || b === key) ? 1 : 0), 0);

  for (let i = 0; i < links.length; i++) {
    const [k1, k2, kind] = links[i];
    const cFwd = orthoLinkClearance(k1, k2, kind);
    const cRev = orthoLinkClearance(k2, k1, kind);
    if (Math.max(cFwd, cRev) < 0) {
      const d1 = degreeOf(k1, kind);
      const d2 = degreeOf(k2, kind);
      // Always keep a degree-1 leaf attached (reroute the leaf to a clear neighbor, never drop it)
      const outer =
        d1 === 1 && d2 > 1
          ? k1
          : d2 === 1 && d1 > 1
            ? k2
            : !livingSet.has(k2) && d1 > 1
              ? k2
              : !livingSet.has(k1) && d2 > 1
                ? k1
                : null;
      if (outer) {
        const pool =
          kind === 'corridor'
            ? pressurizedKeys
            : kind === 'water'
              ? [...livingKeys, ...waterSourceKeys]
              : allPoweredKeys;
        const alt = bestAnchorFor(outer, pool, kind, livingSet);
        if (alt && alt !== outer) {
          const altFwd = orthoLinkClearance(alt, outer, kind);
          const altRev = orthoLinkClearance(outer, alt, kind);
          if (Math.max(altFwd, altRev) > Math.max(cFwd, cRev) + 0.2) {
            links[i] = altRev > altFwd + 0.05 ? [outer, alt, kind] : [alt, outer, kind];
            continue;
          }
        }
      }
    }
    if (cRev > cFwd + 0.05) {
      links[i] = [k2, k1, kind];
    }
  }

  const corridorCount = links.filter((l) => l[2] === 'corridor').length;

  // Save unified 3D base to base-store.js (`aresplan_saved_base`)
  writeSavedBase({
    savedAt: new Date().toISOString(),
    modules: { living, research, storage },
    extras,
    links,
    pos,
  });

  // Sync shared project state (`aresplan-project-v2`)
  const proj = readProjectState();
  proj.habitat.crew = crew;
  proj.resources.crew = crew;
  proj.habitat.modules = { living, research, storage, corridor: corridorCount };
  proj.habitat.panels = solarField;
  proj.habitat.batteryKWh = 120 + battery * 100;
  writeProjectState(proj);
}
