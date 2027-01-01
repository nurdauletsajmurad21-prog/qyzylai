import { writeSavedBase, type SavedBase } from '@legacy/base-store.js';
import { evaluateBase, type BaseEvaluation } from '@legacy/models.js';
import type { Locale } from './i18n';

export type StressScenarioId = 'dust' | 'radiation' | 'temperature' | 'power' | 'equipment';

export const STRESS_SCENARIOS: StressScenarioId[] = [
  'dust',
  'radiation',
  'temperature',
  'power',
  'equipment',
];

export const STRESS_SCENARIO_LABELS: Record<Locale, Record<StressScenarioId, string>> = {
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
    temperature: 'Төтенше аяз',
    power: 'Энергожүйе ақауы',
    equipment: 'Жабдық ақауы',
  },
  en: {
    dust: 'Dust Storm',
    radiation: 'Solar Flare',
    temperature: 'Extreme Cold',
    power: 'Power Outage',
    equipment: 'Equipment Failure',
  },
};

export interface StressFixRecommendation {
  text: string;
  fixType: 'living' | 'kilopower' | 'battery' | 'shelter' | 'sanitation';
  fixCount: number;
  fixLabel: string;
}

export interface StressLogEvent {
  hour: number;
  level: 'info' | 'warn' | 'critical';
  message: string;
}

export interface StressSimulationResult {
  evaluation: BaseEvaluation;
  equipmentAvailablePct: number;
  survivalScore: number;
  issues: string[];
  recommendations: StressFixRecommendation[];
  events: StressLogEvent[];
  timeline: {
    hours: string[];
    battSeries: number[];
    genSeries: number[];
    loadSeries: number[];
    netSeries: number[];
    radSeries: number[];
  };
  resourcesDays: {
    water: number;
    oxygen: number;
    food: number;
  };
  scenarioLabel: string;
  durationH: number;
  powerSave: boolean;
}

export function countsFromBase(base: SavedBase | null): Record<string, number> {
  const counts: Record<string, number> = {
    living: base?.modules?.living || 0,
    research: base?.modules?.research || 0,
    storage: base?.modules?.storage || 0,
    solar_field: 0,
    kilopower: 0,
    battery: 0,
    shelter: 0,
    sanitation: 0,
    greenhouse: 0,
    workshop: 0,
    drill: 0,
  };
  (base?.extras || []).forEach((e) => {
    if (e?.type && e.type in counts) counts[e.type] += 1;
  });
  return counts;
}

export function runStressSimulation(params: {
  base: SavedBase;
  crew: number;
  scenario: StressScenarioId;
  secondScenario: '' | StressScenarioId;
  intensity: number;
  secondIntensity: number;
  durationH: number;
  siteId: string;
  siteRadMSvDay: number | null;
  powerSave: boolean;
  locale: Locale;
}): StressSimulationResult {
  const {
    base,
    crew,
    scenario,
    secondScenario,
    intensity,
    secondIntensity,
    durationH,
    siteId,
    siteRadMSvDay,
    powerSave,
    locale,
  } = params;

  const sc2 = secondScenario && secondScenario !== scenario ? secondScenario : '';
  const counts = countsFromBase(base);

  const ev = evaluateBase(counts, {
    crew,
    scenario,
    secondScenario: sc2,
    intensity,
    secondIntensity,
    durationH,
    siteId,
    siteRadMSvDay,
    powerSave,
  });

  const kFor = (s: StressScenarioId) =>
    scenario === s ? intensity : sc2 === s ? secondIntensity : 0;

  const kDust = kFor('dust');
  const kRad = kFor('radiation');
  const kTemp = kFor('temperature');
  const kEquip = kFor('equipment');

  const equipmentAvailablePct = Math.round(kEquip > 0 ? Math.max(15, 100 - 40 * kEquip) : 100);
  const livingCap = ev.capacities.living;
  const shelterCap = ev.capacities.shelter;
  const sanCap = ev.capacities.sanitation;
  const greenCap = (counts.greenhouse || 0) * 8;

  const issues: string[] = [];
  const recs: StressFixRecommendation[] = [];

  if (crew > livingCap) {
    const need = Math.ceil((crew - livingCap) / 6);
    issues.push(
      locale === 'en'
        ? `Living deficit: crew ${crew}, habitat seats ${livingCap} (add ${need} × Living Dome).`
        : locale === 'kk'
          ? `Тұрғын орын жетпейді: экипаж ${crew}, сыйымдылық ${livingCap} (тағы ${need} × Тұрғын модуль қажет).`
          : `Нехватка жилых мест: экипаж ${crew} чел., вместимость ${livingCap} чел. (нужно ещё ${need} × Жилой модуль).`
    );
    recs.push({
      text:
        locale === 'en'
          ? `Living deficit (${livingCap}/${crew}) — add ${need} × Living Dome.`
          : locale === 'kk'
            ? `Тұрғын орын тапшылығы (${livingCap}/${crew}) — ${need} × Тұрғын модуль қосыңыз.`
            : `Нехватка жилых мест (${livingCap}/${crew} чел.) — добавьте ${need} × Жилой модуль.`,
      fixType: 'living',
      fixCount: need,
      fixLabel:
        locale === 'en' ? `+${need} Living` : locale === 'kk' ? `+${need} Тұрғын` : `+${need} Жилой`,
    });
  }

  if (kRad > 0 && counts.shelter === 0) {
    issues.push(
      locale === 'en'
        ? 'High radiation risk: no Radiation Shelter in base.'
        : locale === 'kk'
          ? 'Жоғары радиация қаупі: базада радиациялық пана жоқ.'
          : 'Высокий риск радиации: отсутствует радиационное убежище.'
    );
    recs.push({
      text:
        locale === 'en'
          ? 'No solar flare protection — add a Radiation Shelter (−60% dose).'
          : locale === 'kk'
            ? 'Күн жарқылынан қорғаныс жоқ — Радиациялық пана қосыңыз (−60% доза).'
            : 'Нет защиты от вспышки — добавьте Радиац. убежище (−60% к дозе).',
      fixType: 'shelter',
      fixCount: 1,
      fixLabel: locale === 'en' ? '+1 Shelter' : locale === 'kk' ? '+1 Пана' : '+1 Убежище',
    });
  } else if (kRad > 0 && counts.shelter > 0 && crew > shelterCap) {
    const need = Math.ceil((crew - shelterCap) / 6);
    issues.push(
      locale === 'en'
        ? `Insufficient shelter seats: ${shelterCap}/${crew}.`
        : locale === 'kk'
          ? `Панада орын жетпейді: ${shelterCap}/${crew}.`
          : `Нехватка мест в радиац. убежище: ${shelterCap}/${crew} чел.`
    );
    recs.push({
      text:
        locale === 'en'
          ? `Add ${need} × Radiation Shelter to cover all ${crew} crew.`
          : locale === 'kk'
            ? `Барлық ${crew} адамға жету үшін ${need} × Пана қосыңыз.`
            : `Добавьте ${need} × Убежище для всего экипажа (${crew} чел.).`,
      fixType: 'shelter',
      fixCount: need,
      fixLabel:
        locale === 'en' ? `+${need} Shelter` : locale === 'kk' ? `+${need} Пана` : `+${need} Убежище`,
    });
  }

  if (counts.sanitation > 0 && crew > sanCap) {
    issues.push(
      locale === 'en'
        ? `Sanitation overloaded: crew ${crew}, unit capacity ${sanCap}.`
        : locale === 'kk'
          ? `Санитарлық блок шамадан тыс жүктелген: ${crew}/${sanCap}.`
          : `Перегрузка санитарного блока: экипаж ${crew} чел., очистка на ${sanCap} чел.`
    );
    recs.push({
      text:
        locale === 'en'
          ? `Sanitation overloaded (${sanCap}/${crew}) — add a Sanitation Unit.`
          : locale === 'kk'
            ? `Санитарлық блок жүктемесі (${sanCap}/${crew}) — тағы 1 блок қосыңыз.`
            : `Санитарный блок перегружен (${sanCap}/${crew} чел.) — добавьте ещё 1.`,
      fixType: 'sanitation',
      fixCount: 1,
      fixLabel: locale === 'en' ? '+1 Sanitation' : locale === 'kk' ? '+1 Санит.' : '+1 Санблок',
    });
  }

  if (counts.greenhouse > 0 && crew > greenCap) {
    issues.push(
      locale === 'en'
        ? `Greenhouse food/O₂ output below full crew demand (${greenCap}/${crew}).`
        : locale === 'kk'
          ? `Жылыжай қуаты толық экипажға жетпейді (${greenCap}/${crew}).`
          : `Мощности оранжереи не хватает на весь экипаж (${greenCap}/${crew} чел.).`
    );
  }

  if (ev.netKW < 0) {
    const deficit = Math.abs(ev.netKW);
    issues.push(
      locale === 'en'
        ? `Power deficit ${deficit.toFixed(1)} kW; battery autonomy ${ev.hoursToPowerLoss?.toFixed(1)} h.`
        : locale === 'kk'
          ? `Қуат тапшылығы ${deficit.toFixed(1)} кВт; батарея қоры ${ev.hoursToPowerLoss?.toFixed(1)} сағ.`
          : `Дефицит мощности ${deficit.toFixed(1)} кВт; автономность аккумулятора ${ev.hoursToPowerLoss?.toFixed(1)} ч.`
    );
    const needReac = Math.max(1, Math.ceil(deficit / 10));
    recs.push({
      text:
        locale === 'en'
          ? `Deficit ${deficit.toFixed(1)} kW — add ${needReac} × Reactor (+10 kW 24/7).`
          : locale === 'kk'
            ? `${deficit.toFixed(1)} кВт тапшылық — ${needReac} × Реактор қосыңыз.`
            : `Дефицит ${deficit.toFixed(1)} кВт — добавьте ${needReac} × Реактор (+10 кВт).`,
      fixType: 'kilopower',
      fixCount: needReac,
      fixLabel:
        locale === 'en'
          ? `+${needReac} Reactor`
          : locale === 'kk'
            ? `+${needReac} Реактор`
            : `+${needReac} Реактор`,
    });
  }

  if (ev.hoursToPowerLoss !== null && ev.hoursToPowerLoss < durationH) {
    recs.push({
      text:
        locale === 'en'
          ? `Batteries (${ev.totalBattKWh} kWh) run out after ${ev.hoursToPowerLoss} h of ${durationH} h — add a Battery Bank.`
          : locale === 'kk'
            ? `Батарея (${ev.totalBattKWh} кВт·сағ) ${durationH} сағ ішінде ${ev.hoursToPowerLoss} сағ-қа ғана жетеді — Аккумулятор қосыңыз.`
            : `Батарей (${ev.totalBattKWh} кВт·ч) хватит на ${ev.hoursToPowerLoss} ч из ${durationH} ч — добавьте Аккумулятор.`,
      fixType: 'battery',
      fixCount: 1,
      fixLabel:
        locale === 'en' ? '+1 Battery' : locale === 'kk' ? '+1 Батарея' : '+1 Аккумулятор',
    });
  }

  if (kDust > 0 && counts.kilopower === 0) {
    issues.push(
      locale === 'en'
        ? 'No sunlight-independent nuclear reactor during dust storm.'
        : locale === 'kk'
          ? 'Шаңды дауыл кезінде күнге тәуелсіз реактор жоқ.'
          : 'Во время пылевой бури нет независимого источника энергии (реактор).'
    );
  }
  if (counts.greenhouse === 0 && counts.sanitation === 0 && counts.drill === 0) {
    issues.push(
      locale === 'en'
        ? 'No water recycling or ISRU water extraction module.'
        : locale === 'kk'
          ? 'Суды тазарту немесе өндіру модулі жоқ.'
          : 'Нет системы очистки или добычи воды (Санитарный блок / Буровая / Оранжерея).'
    );
    recs.push({
      text:
        locale === 'en'
          ? 'Add a Sanitation Unit to close the water loop.'
          : locale === 'kk'
            ? 'Су циклін тұйықтау үшін Санитарлық блок қосыңыз.'
            : 'Для замкнутого цикла воды добавьте Санитарный блок.',
      fixType: 'sanitation',
      fixCount: 1,
      fixLabel: locale === 'en' ? '+1 Sanitation' : locale === 'kk' ? '+1 Санит.' : '+1 Санблок',
    });
  }
  if (kTemp > 0) {
    issues.push(
      locale === 'en'
        ? `Elevated dome heating demand (+${(4.5 * kTemp).toFixed(1)} kW).`
        : locale === 'kk'
          ? `Күмбездерді жылыту жүктемесі артты (+${(4.5 * kTemp).toFixed(1)} кВт).`
          : `Повышенная нагрузка на обогрев куполов (+${(4.5 * kTemp).toFixed(1)} кВт).`
    );
  }
  if (kEquip > 0) {
    issues.push(
      locale === 'en'
        ? `Equipment degradation: only ${equipmentAvailablePct}% of systems nominal.`
        : locale === 'kk'
          ? `Жабдық ақауы: жүйелердің тек ${equipmentAvailablePct}% қолжетімді.`
          : `Отказ оборудования: доступно только ${equipmentAvailablePct}% систем.`
    );
  }

  // Hourly timeline series
  const hours: string[] = [];
  const battSeries: number[] = [];
  const genSeries: number[] = [];
  const loadSeries: number[] = [];
  const netSeries: number[] = [];
  const radSeries: number[] = [];

  const hUnit = locale === 'en' ? 'h' : locale === 'kk' ? 'сағ' : 'ч';
  let battNow = ev.totalBattKWh;
  const totalRad = Math.max(0.05, Number(ev.radiationDoseMilliSv || 0.2));
  const events: StressLogEvent[] = [];

  const scNames = STRESS_SCENARIO_LABELS[locale];
  const scenarioLabel = sc2 ? `${scNames[scenario]} + ${scNames[sc2]}` : scNames[scenario];

  events.push({
    hour: 0,
    level: 'info',
    message:
      locale === 'en'
        ? `Alert triggered: ${scenarioLabel} (${Math.round(intensity * 100)}%, ${durationH} h)`
        : locale === 'kk'
          ? `Сценарий іске қосылды: ${scenarioLabel} (${Math.round(intensity * 100)}%, ${durationH} сағ)`
          : `Запуск сценария: ${scenarioLabel} (${Math.round(intensity * 100)}%, ${durationH} ч)`,
  });

  if (powerSave) {
    events.push({
      hour: 0,
      level: 'info',
      message:
        locale === 'en'
          ? 'Power-save protocol active: non-critical loads shed.'
          : locale === 'kk'
            ? 'Энергия үнемдеу белсенді: қосалқы жүктеме ажыратылды.'
            : 'Режим энергосбережения активен: второстепенная нагрузка отключена.',
    });
  }

  let loggedBattLow = false;
  let loggedBattEmpty = false;
  let loggedRadWarn = false;

  for (let h = 0; h <= durationH; h++) {
    hours.push(`${h} ${hUnit}`);
    const wave =
      kDust > 0 ? 1 - 0.18 * kDust * Math.sin((h / Math.max(1, durationH)) * Math.PI) : 1;
    const genH = +(ev.generationKW * wave).toFixed(1);
    const loadH = +ev.loadKW.toFixed(1);
    const netH = +(genH - loadH).toFixed(1);
    if (h > 0) {
      battNow = Math.max(0, Math.min(ev.totalBattKWh, battNow + netH));
    }
    const battPct = Math.round((battNow / Math.max(1, ev.totalBattKWh)) * 100);
    const cumRad = +((totalRad * h) / Math.max(1, durationH)).toFixed(3);

    genSeries.push(genH);
    loadSeries.push(loadH);
    netSeries.push(netH);
    battSeries.push(battPct);
    radSeries.push(cumRad);

    if (!loggedBattLow && battPct <= 25 && battPct > 0) {
      loggedBattLow = true;
      events.push({
        hour: h,
        level: 'warn',
        message:
          locale === 'en'
            ? `Battery reserve dropped below 25% (${battPct}%).`
            : locale === 'kk'
              ? `Батарея қоры 25%-дан төмен түсті (${battPct}%).`
              : `Заряд аккумуляторов опустился ниже 25% (${battPct}%).`,
      });
    }
    if (!loggedBattEmpty && battPct === 0) {
      loggedBattEmpty = true;
      events.push({
        hour: h,
        level: 'critical',
        message:
          locale === 'en'
            ? 'CRITICAL: Batteries depleted — habitat power blackout!'
            : locale === 'kk'
              ? 'ҚАУІПТІ: Батарея таусылды — базада қуат өшті!'
              : 'КРИТИЧНО: Аккумуляторы разряжены — отключение питания базы!',
      });
    }
    if (!loggedRadWarn && cumRad >= 2.0) {
      loggedRadWarn = true;
      events.push({
        hour: h,
        level: 'critical',
        message:
          locale === 'en'
            ? `CRITICAL: Cumulative dose exceeded 2.0 mSv (${cumRad} mSv).`
            : locale === 'kk'
              ? `ҚАУІПТІ: Радиация дозасы 2.0 мЗв шегінен асты (${cumRad} мЗв).`
              : `КРИТИЧНО: Накопленная доза превысила порог 2.0 мЗв (${cumRad} мЗв).`,
      });
    }
  }

  if (events.length <= 2) {
    events.push({
      hour: durationH,
      level: 'info',
      message:
        locale === 'en'
          ? `Simulation complete: base remained stable (${ev.survivalScore}% survival).`
          : locale === 'kk'
            ? `Симуляция аяқталды: база тұрақты сақталды (төзімділік ${ev.survivalScore}%).`
            : `Симуляция завершена: база выдержала событие (выживаемость ${ev.survivalScore}%).`,
    });
  }

  // Resource autonomy estimate (days)
  const crewScale = Math.max(0.45, Math.min(1.6, 12 / Math.max(1, crew)));
  const waterBonus = (counts.sanitation > 0 ? 1.5 : 1.0) * (counts.drill > 0 ? 1.7 : 1.0);
  const ghBonus = counts.greenhouse > 0 ? 1.45 : 1.0;
  const o2Bonus = ghBonus * (counts.drill > 0 ? 1.25 : 1.0);

  return {
    evaluation: ev,
    equipmentAvailablePct,
    survivalScore: ev.survivalScore,
    issues,
    recommendations: recs,
    events,
    timeline: { hours, battSeries, genSeries, loadSeries, netSeries, radSeries },
    resourcesDays: {
      water: Math.round(30 * crewScale * waterBonus),
      oxygen: Math.round(40 * crewScale * o2Bonus),
      food: Math.round(35 * crewScale * ghBonus),
    },
    scenarioLabel,
    durationH,
    powerSave,
  };
}

/**
 * Smart architectural auto-integrator for one-click "Исправить" buttons:
 * places the needed module(s) collision-free and auto-wires orthogonal corridors/power/water links.
 */
export function applyAutoFixToBase(
  currentBase: SavedBase,
  fix: Pick<StressFixRecommendation, 'fixType' | 'fixCount'>
): SavedBase | null {
  const base = structuredClone(currentBase);
  base.extras = Array.isArray(base.extras) ? base.extras : [];
  base.links = Array.isArray(base.links) ? base.links : [];
  base.pos = base.pos || {};

  const allPos = () => Object.values(base.pos).filter(Boolean);
  const findNearestKey = (fromPos: { x: number; z: number }, filterFn: (k: string) => boolean) => {
    let bestK: string | null = null;
    let bestD = Infinity;
    Object.entries(base.pos).forEach(([k, p]) => {
      if (!p || !filterFn(k)) return;
      const d = Math.hypot((p.x || 0) - fromPos.x, (p.z || 0) - fromPos.z);
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
    });
    return bestK;
  };

  const addLink = (k1: string | null, k2: string | null, kind: 'corridor' | 'power' | 'water') => {
    if (!k1 || !k2 || k1 === k2) return;
    const exists = base.links.some(
      ([a, b, t = 'corridor']) => t === kind && ((a === k1 && b === k2) || (a === k2 && b === k1))
    );
    if (!exists) base.links.push([k1, k2, kind]);
  };

  const pickFreeSpot = (anchorX: number, anchorZ: number, minR: number, maxR: number) => {
    const pts = allPos();
    for (let r = minR; r <= maxR; r += 2) {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const cx = Math.round(anchorX + Math.cos(ang) * r);
        const cz = Math.round(anchorZ + Math.sin(ang) * r);
        const free = pts.every((p) => Math.hypot((p.x || 0) - cx, (p.z || 0) - cz) >= 6.5);
        if (free) return { x: cx, z: cz };
      }
    }
    return { x: Math.round(anchorX + minR), z: Math.round(anchorZ + minR) };
  };

  const livingKey =
    findNearestKey({ x: 0, z: 0 }, (k) => k.startsWith('living_')) || Object.keys(base.pos)[0] || null;
  const livingPos = livingKey ? base.pos[livingKey] : { x: 0, z: 0 };
  const battKey = findNearestKey(livingPos, (k) => k.includes('battery'));
  const battPos = battKey ? base.pos[battKey] : livingPos;
  const powerHubKey = battKey || livingKey;

  for (let i = 0; i < (fix.fixCount || 1); i++) {
    const t = fix.fixType;
    if (t === 'living') {
      const curLiving = Object.keys(base.pos).filter((k) => k.startsWith('living_')).length;
      const key = `living_${curLiving}`;
      const spot = pickFreeSpot(livingPos.x || 0, livingPos.z || 0, 8, 20);
      base.pos[key] = { x: spot.x, z: spot.z, ry: 0 };
      base.modules.living = curLiving + 1;
      if (livingKey && livingKey !== key) addLink(livingKey, key, 'corridor');
      addLink(powerHubKey, key, 'power');
      const sanK = findNearestKey(spot, (k) => k.includes('sanitation'));
      if (sanK) addLink(sanK, key, 'water');
      continue;
    }

    const key = `extra_${t}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const anchor = t === 'kilopower' ? battPos : livingPos;
    const spot = pickFreeSpot(anchor.x || 0, anchor.z || 0, 8, 22);
    base.extras.push({ key, type: t, x: spot.x, z: spot.z, ry: 0 });
    base.pos[key] = { x: spot.x, z: spot.z, ry: 0 };

    if (t === 'kilopower') {
      addLink(key, powerHubKey, 'power');
    } else if (t === 'battery') {
      addLink(key, livingKey, 'power');
      const genK = findNearestKey(spot, (k) => k.includes('solar_field') || k.includes('kilopower'));
      if (genK) addLink(genK, key, 'power');
    } else if (t === 'sanitation') {
      addLink(livingKey, key, 'corridor');
      addLink(key, livingKey, 'water');
      addLink(powerHubKey, key, 'power');
    } else if (t === 'shelter') {
      addLink(livingKey, key, 'corridor');
      addLink(powerHubKey, key, 'power');
    }
  }

  return writeSavedBase(base);
}

// ============================================================================
// Localized UI Copy for StressTestView (RU / ҚАЗ / EN)
// ============================================================================
export interface StressUiCopy {
  configTitle: string;
  configSub: string;
  intensity1: string;
  duration: string;
  crew: string;
  crewUnit: string;
  hourUnit: string;
  powerSave: string;
  secondEvent: string;
  none: string;
  intensity2: string;
  btnPlay: string;
  btnPause: string;
  btnReset: string;
  speedLabel: string;
  sceneTitle: string;
  sceneSub: string;
  fullscreenTitle: string;
  emptyTitle: string;
  emptyDesc: string;
  btnDesigner: string;
  btnOptimizer: string;
  btnAskAi: string;
  survivalTitle: string;
  statusStable: string;
  statusRisk: string;
  statusCritical: string;
  allClearRec: string;
  fixBtn: string;
  fixedToast: (label: string) => string;
  kpiGen: string;
  kpiLoad: string;
  kpiNet: string;
  kpiEquip: string;
  kpiRad: string;
  chartTlTitle: string;
  chartTlSub: string;
  chartBarTitle: string;
  chartBarSub: string;
  barGenLabel: string;
  barLoadLabel: string;
  barSurplus: (net: number) => string;
  barDeficit: (net: number) => string;
  barReactorNote: string;
  barSiteNote: (site: string) => string;
  chartBattTitle: string;
  chartBattSub: (dur: number) => string;
  chartEnergyTitle: string;
  chartEnergySub: string;
  chartRadTitle: string;
  chartRadSub: string;
  chartResTitle: string;
  chartResSub: string;
  legendBatt: string;
  legendGen: string;
  legendLoad: string;
  legendRad: string;
  legendRadLimit: string;
  resWater: string;
  resO2: string;
  resFood: string;
  daysUnit: string;
  logTitle: string;
  logSub: string;
  issuesTitle: string;
  noIssuesTitle: string;
  noIssuesDesc: string;
  tlInfo: (h: number, maxH: number, batt: number, net: number) => string;
}

export const STRESS_UI: Record<Locale, StressUiCopy> = {
  ru: {
    configTitle: 'Сценарий и параметры катастрофы',
    configSub: 'Выберите основное и (при желании) второе событие · расчёт в реальном времени по evaluateBase()',
    intensity1: 'Интенсивность',
    duration: 'Длительность',
    crew: 'Экипаж',
    crewUnit: 'чел.',
    hourUnit: 'ч',
    powerSave: 'Энергосбережение (откл. мастерской)',
    secondEvent: 'Второе событие',
    none: 'Нет',
    intensity2: 'Интенсивность 2-го события',
    btnPlay: 'Запустить таймлайн',
    btnPause: 'Пауза',
    btnReset: 'Сброс',
    speedLabel: 'Скорость',
    sceneTitle: '3D-симуляция катастрофы на марсианском рельефе',
    sceneSub: 'Детализированные модели mars-models-3d.js · живые статус-кольца, частицы бури, радиация и свет',
    fullscreenTitle: 'На весь экран (F)',
    emptyTitle: 'Нет сохранённой 3D-базы для стресс-теста',
    emptyDesc: 'Соберите базу в 3D-конструкторе или сгенерируйте оптимальную раскладку в ИИ-оптимизации.',
    btnDesigner: 'Открыть Конструктор',
    btnOptimizer: 'Собрать в ИИ-оптимизации',
    btnAskAi: 'Разобрать отказы с QYZYL AI',
    survivalTitle: 'Индекс выживаемости базы',
    statusStable: 'УСТОЙЧИВА',
    statusRisk: 'РИСК',
    statusCritical: 'КРИТИЧНО',
    allClearRec: 'Отличная конфигурация: база стабильно переживает этот сценарий без критических отказов.',
    fixBtn: 'Исправить',
    fixedToast: (l) => `Добавлено и подключено: ${l}`,
    kpiGen: 'Выработка',
    kpiLoad: 'Нагрузка',
    kpiNet: 'Баланс мощности',
    kpiEquip: 'Доступно систем',
    kpiRad: 'Доза радиации',
    chartTlTitle: 'Сводный таймлайн: Батарея + Выработка + Радиация',
    chartTlSub: '3-осевой график с живым маркером текущего часа симуляции',
    chartBarTitle: 'Выработка vs Нагрузка (кВт)',
    chartBarSub: 'Сравнение генерации модулей и суммарного потребления базы',
    barGenLabel: 'Выработка',
    barLoadLabel: 'Нагрузка',
    barSurplus: (n) => `Профицит +${n} кВт — база заряжает батареи.`,
    barDeficit: (n) => `Дефицит ${n} кВт — нехватку покрывают аккумуляторы.`,
    barReactorNote: 'Учтён реактор (стабильный поток 24/7).',
    barSiteNote: (s) => `Участок: ${s}`,
    chartBattTitle: 'Заряд батареи во времени (%)',
    chartBattSub: (d) => `Динамика заряда аккумуляторов за ${d} ч`,
    chartEnergyTitle: 'Энергобаланс по часам',
    chartEnergySub: 'Выработка vs потребление (кВт)',
    chartRadTitle: 'Накопленная доза радиации',
    chartRadSub: 'С учётом высоты MOLA и убежищ · порог 2.0 мЗв',
    chartResTitle: 'Запас ресурсов экипажа',
    chartResSub: 'Расчётная автономность (дней)',
    legendBatt: 'Батарея (%)',
    legendGen: 'Выработка (кВт)',
    legendLoad: 'Нагрузка (кВт)',
    legendRad: 'Доза (мЗв)',
    legendRadLimit: 'Порог 2.0 мЗв',
    resWater: 'Вода',
    resO2: 'Кислород',
    resFood: 'Еда',
    daysUnit: 'дн.',
    logTitle: 'Журнал событий симуляции',
    logSub: 'Хронология критических порогов и срабатываний защиты',
    issuesTitle: 'Выявленные уязвимости',
    noIssuesTitle: 'Критических нарушений не обнаружено',
    noIssuesDesc: 'Инженерная модель не фиксирует превышения порогов по энергии, радиации и вместимости.',
    tlInfo: (h, maxH, b, n) => `Час ${h}/${maxH} · Батарея: ${b}% · Баланс: ${n >= 0 ? '+' : ''}${n} кВт`,
  },
  kk: {
    configTitle: 'Апат сценарийі және параметрлері',
    configSub: 'Негізгі және қосымша оқиғаны таңдаңыз · evaluateBase() бойынша нақты уақыттағы есеп',
    intensity1: 'Қарқындылық',
    duration: 'Ұзақтығы',
    crew: 'Экипаж',
    crewUnit: 'адам',
    hourUnit: 'сағ',
    powerSave: 'Энергия үнемдеу (қосалқы жүктемені өшіру)',
    secondEvent: 'Екінші оқиға',
    none: 'Жоқ',
    intensity2: '2-оқиға қарқындылығы',
    btnPlay: 'Таймлайнды іске қосу',
    btnPause: 'Кідірту',
    btnReset: 'Қалпына келтіру',
    speedLabel: 'Жылдамдық',
    sceneTitle: 'Марс бедеріндегі 3D-апат симуляциясы',
    sceneSub: 'mars-models-3d.js модельдері · статус-сақиналар, дауыл бөлшектері және радиация',
    fullscreenTitle: 'Толық экран (F)',
    emptyTitle: 'Стресс-тест үшін сақталған 3D-база жоқ',
    emptyDesc: '3D-конструкторда база құрастырыңыз немесе AI-оңтайландыруда дайын шешім қолданыңыз.',
    btnDesigner: 'Конструкторды ашу',
    btnOptimizer: 'AI-оңтайландырумен жинау',
    btnAskAi: 'Ақауларды QYZYL AI-мен талдау',
    survivalTitle: 'Базаның төзімділік индексі',
    statusStable: 'ТҰРАҚТЫ',
    statusRisk: 'ТӘУЕКЕЛ',
    statusCritical: 'ҚАУІПТІ',
    allClearRec: 'Тамаша конфигурация: база бұл сценарийді сыни ақаусыз көтереді.',
    fixBtn: 'Түзету',
    fixedToast: (l) => `Қосылды және жалғанды: ${l}`,
    kpiGen: 'Өндіру',
    kpiLoad: 'Жүктеме',
    kpiNet: 'Қуат теңгерімі',
    kpiEquip: 'Жүйе қолжетімділігі',
    kpiRad: 'Радиация дозасы',
    chartTlTitle: 'Жиынтық таймлайн: Батарея + Өндіру + Радиация',
    chartTlSub: 'Ағымдағы сағат маркері бар 3-өсті график',
    chartBarTitle: 'Өндіру vs Жүктеме (кВт)',
    chartBarSub: 'Модульдер генерациясы мен база тұтынуын салыстыру',
    barGenLabel: 'Өндіру',
    barLoadLabel: 'Жүктеме',
    barSurplus: (n) => `Профицит +${n} кВт — база батареяларды зарядтайды.`,
    barDeficit: (n) => `Тапшылық ${n} кВт — жетіспейтін қуат батареядан алынады.`,
    barReactorNote: 'Реактор ескерілген (тұрақты 24/7 ағын).',
    barSiteNote: (s) => `Аймақ: ${s}`,
    chartBattTitle: 'Батарея зарядының динамикасы (%)',
    chartBattSub: (d) => `${d} сағ ішіндегі аккумулятор заряды`,
    chartEnergyTitle: 'Сағат бойынша энергия теңгерімі',
    chartEnergySub: 'Өндіру және тұтыну (кВт)',
    chartRadTitle: 'Жинақталған радиация дозасы',
    chartRadSub: 'MOLA биіктігі мен паналар ескерілген · шек 2.0 мЗв',
    chartResTitle: 'Экипаж ресурстарының қоры',
    chartResSub: 'Есептік дербестік (күн)',
    legendBatt: 'Батарея (%)',
    legendGen: 'Өндіру (кВт)',
    legendLoad: 'Жүктеме (кВт)',
    legendRad: 'Доза (мЗв)',
    legendRadLimit: 'Шек 2.0 мЗв',
    resWater: 'Су',
    resO2: 'Оттегі',
    resFood: 'Азық',
    daysUnit: 'күн',
    logTitle: 'Симуляция оқиғалар журналы',
    logSub: 'Сыни шектер мен қорғаныс жүйесінің хронологиясы',
    issuesTitle: 'Анықталған әлсіз тұстар',
    noIssuesTitle: 'Сыни бұзушылықтар анықталған жоқ',
    noIssuesDesc: 'Энергия, радиация және сыйымдылық шектері сақталған.',
    tlInfo: (h, maxH, b, n) => `Сағат ${h}/${maxH} · Батарея: ${b}% · Теңгерім: ${n >= 0 ? '+' : ''}${n} кВт`,
  },
  en: {
    configTitle: 'Disaster Scenario & Parameters',
    configSub: 'Choose primary and optional secondary event · real-time evaluateBase() physics',
    intensity1: 'Intensity',
    duration: 'Duration',
    crew: 'Crew',
    crewUnit: 'crew',
    hourUnit: 'h',
    powerSave: 'Power-save mode (shed non-critical workshop load)',
    secondEvent: 'Second Event',
    none: 'None',
    intensity2: 'Second Event Intensity',
    btnPlay: 'Play Timeline',
    btnPause: 'Pause',
    btnReset: 'Reset',
    speedLabel: 'Speed',
    sceneTitle: '3D Mars Disaster Simulation',
    sceneSub: 'Shared mars-models-3d.js meshes · live status rings, storm particles, radiation & flicker',
    fullscreenTitle: 'Fullscreen (F)',
    emptyTitle: 'No saved 3D base to stress-test',
    emptyDesc: 'Build a base in the 3D Designer or apply an evolved layout from AI Optimization.',
    btnDesigner: 'Open Designer',
    btnOptimizer: 'Build in AI Optimizer',
    btnAskAi: 'Diagnose with QYZYL AI',
    survivalTitle: 'Base Survival Index',
    statusStable: 'RESILIENT',
    statusRisk: 'AT RISK',
    statusCritical: 'CRITICAL',
    allClearRec: 'Solid design: your base withstands this disaster scenario without critical failures.',
    fixBtn: 'Auto-fix',
    fixedToast: (l) => `Added & wired: ${l}`,
    kpiGen: 'Generation',
    kpiLoad: 'Load',
    kpiNet: 'Power Balance',
    kpiEquip: 'Systems Nominal',
    kpiRad: 'Radiation Dose',
    chartTlTitle: 'Combined Timeline: Battery + Generation + Radiation',
    chartTlSub: '3-axis telemetry chart with live active-hour marker',
    chartBarTitle: 'Generation vs Load (kW)',
    chartBarSub: 'Direct comparison of module output and total habitat demand',
    barGenLabel: 'Generation',
    barLoadLabel: 'Load',
    barSurplus: (n) => `Surplus +${n} kW — base is charging batteries.`,
    barDeficit: (n) => `Deficit ${n} kW — shortfall covered by batteries.`,
    barReactorNote: 'Nuclear reactor included (steady 24/7 output).',
    barSiteNote: (s) => `Site: ${s}`,
    chartBattTitle: 'Battery Charge Over Time (%)',
    chartBattSub: (d) => `Battery discharge curve across ${d} h`,
    chartEnergyTitle: 'Hourly Power Balance',
    chartEnergySub: 'Generation vs demand (kW)',
    chartRadTitle: 'Cumulative Radiation Dose',
    chartRadSub: 'Adjusted for MOLA altitude & shelters · 2.0 mSv limit',
    chartResTitle: 'Crew Resource Autonomy',
    chartResSub: 'Estimated endurance (days)',
    legendBatt: 'Battery (%)',
    legendGen: 'Generation (kW)',
    legendLoad: 'Load (kW)',
    legendRad: 'Dose (mSv)',
    legendRadLimit: '2.0 mSv limit',
    resWater: 'Water',
    resO2: 'Oxygen',
    resFood: 'Food',
    daysUnit: 'd',
    logTitle: 'Simulation Event Log',
    logSub: 'Timeline of threshold breaches and system alerts',
    issuesTitle: 'Detected Vulnerabilities',
    noIssuesTitle: 'No Critical Thresholds Breached',
    noIssuesDesc: 'Power, radiation, and crew capacity constraints remain within safe bounds.',
    tlInfo: (h, maxH, b, n) => `Hour ${h}/${maxH} · Battery: ${b}% · Net: ${n >= 0 ? '+' : ''}${n} kW`,
  },
};
