import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  Minus,
  Plus,
  Scale,
  Shield,
  Sparkles,
} from 'lucide-react';
import { evaluateBase, type BaseEvaluation } from '@legacy/models.js';
import {
  fetchMlStatus,
  type MlStatusResponse,
} from '@/lib/api';
import type { Locale, RouteId } from '@/lib/i18n';
import { fixedRightChartTooltip, hideChartTooltip } from '@/lib/chart-tooltip';
import {
  applyOptimizedBaseToStore,
  buildExplanation,
  computeStationInfrastructure,
  executeEvolution,
  MODULE_KEYS,
  MODULE_NAMES,
  pluralPareto,
  readCurrentSavedBaseCounts,
  SCENARIO_NAMES,
  type ObjectiveId,
  type OptimizationResult,
  type ScenarioId,
} from '@/lib/optimizer-engine';
import {
  readProjectState,
  writeProjectState,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import { LiquidSelect } from './LiquidSelect';

interface AiOptimizerViewProps {
  locale: Locale;
  context: TutorContextSnapshot;
  onBaseApplied: (toastMessage: string) => void;
  onBackendStatus: (online: boolean) => void;
  onContextChange?: () => void;
  onOpenTutor?: () => void;
  onNavigate: (route: RouteId) => void;
}

const SCENARIO_LIST: ScenarioId[] = [
  'dust',
  'radiation',
  'temperature',
  'power',
  'equipment',
];

const FEATURE_LABELS: Record<Locale, Record<string, string>> = {
  ru: {
    crew: 'Численность экипажа',
    living: 'Жилые модули',
    solar_field: 'Солнечные панели',
    kilopower: 'Ядерные реакторы',
    battery: 'Аккумуляторы',
    shelter: 'Радиац. убежища',
    sanitation: 'Санитарный блок',
    greenhouse: 'Оранжереи',
    workshop: 'Мастерские',
    drill: 'Буровые ISRU',
    k_dust: 'Пылевая буря',
    k_radiation: 'Солнечная вспышка',
    k_temperature: 'Экстремальный холод',
    k_power: 'Отказ энергосистемы',
    k_equipment: 'Отказ оборудования',
    duration_h: 'Длительность ЧС (ч)',
    site_elevation_m: 'Высота MOLA (м)',
    site_rad_msv_day: 'Фон радиации участка',
  },
  kk: {
    crew: 'Экипаж саны',
    living: 'Тұрғын модульдер',
    solar_field: 'Күн панельдері',
    kilopower: 'Ядролық реакторлар',
    battery: 'Аккумуляторлар',
    shelter: 'Радиациялық пана',
    sanitation: 'Санитарлық блок',
    greenhouse: 'Жылыжайлар',
    workshop: 'Шеберханалар',
    drill: 'ISRU бұрғылары',
    k_dust: 'Шаңды дауыл',
    k_radiation: 'Күн жарқылы',
    k_temperature: 'Қатты аяз',
    k_power: 'Энергия апаты',
    k_equipment: 'Жабдық істен шығуы',
    duration_h: 'ТЖ ұзақтығы (сағ)',
    site_elevation_m: 'MOLA биіктігі (м)',
    site_rad_msv_day: 'Аймақ радиациясы',
  },
  en: {
    crew: 'Crew Size',
    living: 'Living Modules',
    solar_field: 'Solar Panels',
    kilopower: 'Nuclear Reactors',
    battery: 'Battery Banks',
    shelter: 'Radiation Shelters',
    sanitation: 'Sanitation Blocks',
    greenhouse: 'Greenhouses',
    workshop: 'Workshops',
    drill: 'ISRU Drills',
    k_dust: 'Dust Storm',
    k_radiation: 'Solar Flare',
    k_temperature: 'Extreme Cold',
    k_power: 'Power Failure',
    k_equipment: 'Equipment Failure',
    duration_h: 'Event Duration (h)',
    site_elevation_m: 'MOLA Elevation (m)',
    site_rad_msv_day: 'Site Radiation Background',
  },
};

const OPT_COPY = {
  ru: {
    eyebrow: 'QYZYL · SURROGATE ML + ЭВОЛЮЦИЯ',
    title: 'Гибридная ИИ-оптимизация (ML-суррогат + Генетический алгоритм)',
    subtitle:
      'Этап 1: ML-модель scikit-learn просеивает 2 000 вариантов за миллисекунды в топ-50. Этап 2: 35 поколений генетической доводки с жёсткими инженерными ограничениями.',
    mlCardTitle: 'ML-модель (Surrogate AI)',
    mlTrained: 'Обучена',
    mlOffline: 'Офлайн',
    mlOfflineModel: 'Офлайн-режим (локальный ГА на JS)',
    mlOfflineHint:
      'Бэкенд FastAPI недоступен — сейчас работает локальный генетический алгоритм. Запустите backend, чтобы подключить scikit-learn ML-суррогат.',
    mlMetricR2: 'Точность R²',
    mlMetricMae: 'Ошибка MAE',
    mlMetricDataset: 'Датасет',
    mlMetricScreening: 'ML-скрининг',
    mlCvPrefix: '5-fold CV',
    mlSamplesUnit: 'сэмплов',
    mlScreenedFmt: (n: number, ms: number) => `${n.toLocaleString('ru-RU')} за ${ms} мс`,
    mlFeatTitle: 'Важность признаков (влияние на выживаемость)',
    objectives: {
      mass: { title: 'Минимум массы', sub: 'Экономия топлива по формуле Циолковского' },
      safety: { title: 'Максимум защиты', sub: 'Максимальная выживаемость и экранирование' },
      balanced: { title: 'Баланс (Парето)', sub: 'Компромисс массы и безопасности' },
    },
    scenario1: 'Стресс-сценарий',
    intensity1: 'Интенсивность',
    duration: 'Длительность',
    durLabels: { 24: '24 ч (1 сутки)', 48: '48 ч (2 суток)', 72: '72 ч (3 суток)' },
    scenario2: 'Второе событие',
    none: 'Нет',
    intensity2: 'Интенсивность второго события',
    crew: 'Экипаж',
    crewUnit: 'чел.',
    runBtn: 'Запустить эволюцию',
    runningBtn: 'Эволюция поколений…',
    convTitle: 'Сходимость поколений',
    convSub: (g: number) => `Как по поколениям (1 → ${g}) растёт выживаемость и снижается масса базы`,
    genPrefix: 'Пок.',
    paretoTitle: 'Парето-фронт: масса и выживаемость',
    paretoSub: 'Ось X — масса (т), ось Y — выживаемость (%) · варианты эволюции и ваша база',
    legendSurv: 'Выживаемость (%)',
    legendMass: 'Масса базы (т)',
    legendCand: 'Варианты эволюции',
    legendPareto: 'Парето-фронт',
    legendAi: 'Решение ИИ',
    legendUser: 'Моя база',
    tooltipMass: 'масса',
    tooltipSurv: 'выживаемость',
    compareTitle: 'Моя база vs Решение ИИ',
    compareSubHas: 'Сравнение вашей 3D-базы с оптимальной конфигурацией в тех же условиях',
    compareSubEmpty: 'Соберите базу или примените решение ИИ, чтобы видеть дельту сравнения',
    colMetric: 'ПОКАЗАТЕЛЬ',
    colMine: 'МОЯ БАЗА',
    colAi: 'РЕШЕНИЕ ИИ',
    colDelta: 'ДЕЛЬТА',
    mMass: 'Масса базы',
    mPower: 'Энергобаланс',
    mAutonomy: 'Автономность батарей',
    mRad: 'Доза радиации',
    mSurv: 'Выживаемость',
    surplus: '∞ (профицит)',
    reserveTag: 'Запас',
    modulesTitle: 'Состав модулей (расчёт ML + ГА)',
    infraTitle: 'Обязательная инфраструктура станции',
    infraSub: 'Автоматически достраивается при применении в 3D под масштаб экипажа',
    pcs: 'шт.',
    whyTitle: 'Почему ИИ выбрал именно так',
    whySub: 'Физическое обоснование под локацию, сценарий и выбранную цель',
    statGen: 'Выработка',
    statLoad: 'Нагрузка',
    statBatt: 'Батареи',
    applyBtn: 'Применить в 3D-базу →',
    applyHint:
      'Сохранит зональную 3D-раскладку (шаг 9 м, выделенная зона реакторов и дрон-порта без наложений) и сразу обновит «Обзор» и «Конструктор».',
    appliedToast: 'Оптимальная база ИИ применена в 3D-хранилище',
    appliedMissionClearedToast: (code: string) =>
      `База ИИ применена в 3D · активная миссия ${code} снята`,
    missionWarnTitle: (code: string) => `Активна миссия ${code} — режим ручной сборки`,
    missionWarnDesc:
      'Авто-сборка перезапишет вашу 3D-базу и отменит честное ручное прохождение миссии. Изучите Парето-фронт и соберите конфигурацию вручную в Конструкторе.',
    missionConfirmTitle: (code: string) =>
      `Применить решение ИИ и отменить активную миссию ${code}?`,
    missionConfirmYes: 'Да, применить (снять миссию)',
    missionConfirmCancel: 'Отмена',
    askHintBtn: 'Попросить подсказку',
    openOverview: 'Открыть 3D-обзор',
    unitT: 'т',
    unitKW: 'кВт',
    unitKWh: 'кВт·ч',
    unitH: 'ч',
    unitMSv: 'мЗв',
  },
  kk: {
    eyebrow: 'QYZYL · SURROGATE ML + ЭВОЛЮЦИЯ',
    title: 'Гибридті ЖИ-оңтайландыру (ML-суррогат + Генетикалық алгоритм)',
    subtitle:
      '1-кезең: scikit-learn ML-моделі 2 000 нұсқаны миллисекундта іріктеп топ-50 таңдайды. 2-кезең: қатаң инженерлік шектеулермен 35 ұрпақ эволюциясы.',
    mlCardTitle: 'ML-модель (Surrogate AI)',
    mlTrained: 'Оқытылды',
    mlOffline: 'Офлайн',
    mlOfflineModel: 'Офлайн режим (жергілікті JS ГА)',
    mlOfflineHint:
      'FastAPI сервері қосылмаған — қазір жергілікті генетикалық алгоритм жұмыс істеп тұр. scikit-learn ML-суррогатын қосу үшін бэкендті іске қосыңыз.',
    mlMetricR2: 'Дәлдік R²',
    mlMetricMae: 'Қателік MAE',
    mlMetricDataset: 'Датасет',
    mlMetricScreening: 'ML-скрининг',
    mlCvPrefix: '5-fold CV',
    mlSamplesUnit: 'үлгі',
    mlScreenedFmt: (n: number, ms: number) => `${n.toLocaleString('ru-RU')} · ${ms} мс`,
    mlFeatTitle: 'Белгілер маңыздылығы (төзімділікке әсері)',
    objectives: {
      mass: { title: 'Масса минимумы', sub: 'Циолковский формуласы бойынша отын үнемдеу' },
      safety: { title: 'Қорғаныс максимумы', sub: 'Максималды төзімділік және экрандау' },
      balanced: { title: 'Теңгерім (Парето)', sub: 'Масса мен қауіпсіздік ымырасы' },
    },
    scenario1: 'Стресс-сценарий',
    intensity1: 'Қарқындылық',
    duration: 'Ұзақтығы',
    durLabels: { 24: '24 сағ (1 тәулік)', 48: '48 сағ (2 тәулік)', 72: '72 сағ (3 тәулік)' },
    scenario2: 'Екінші оқиға',
    none: 'Жоқ',
    intensity2: 'Екінші оқиға қарқындылығы',
    crew: 'Экипаж',
    crewUnit: 'адам',
    runBtn: 'Эволюцияны бастау',
    runningBtn: 'Ұрпақтар эволюциясы…',
    convTitle: 'Ұрпақтардың жинақталуы',
    convSub: (g: number) => `Ұрпақтар бойынша (1 → ${g}) төзімділіктің өсуі мен массаның азаюы`,
    genPrefix: 'Ұрп.',
    paretoTitle: 'Парето-фронт: масса және төзімділік',
    paretoSub: 'X осі — масса (т), Y осі — төзімділік (%) · нұсқалар мен сіздің базаңыз',
    legendSurv: 'Төзімділік (%)',
    legendMass: 'База массасы (т)',
    legendCand: 'Эволюция нұсқалары',
    legendPareto: 'Парето-фронт',
    legendAi: 'ЖИ шешімі',
    legendUser: 'Менің базам',
    tooltipMass: 'масса',
    tooltipSurv: 'төзімділік',
    compareTitle: 'Менің базам vs ЖИ шешімі',
    compareSubHas: '3D-базаңызды дәл сол жағдайдағы оптималды конфигурациямен салыстыру',
    compareSubEmpty: 'Салыстыру үшін база құрастырыңыз немесе ЖИ шешімін қолданыңыз',
    colMetric: 'КӨРСЕТКІШ',
    colMine: 'МЕНІҢ БАЗАМ',
    colAi: 'ЖИ ШЕШІМІ',
    colDelta: 'АЙЫРМА',
    mMass: 'База массасы',
    mPower: 'Энергия теңгерімі',
    mAutonomy: 'Батарея автономдылығы',
    mRad: 'Радиация дозасы',
    mSurv: 'Төзімділік',
    surplus: '∞ (артық қор)',
    reserveTag: 'Қор',
    modulesTitle: 'Модульдер құрамы (ML + ГА есебі)',
    infraTitle: 'Станцияның міндетті инфрақұрылымы',
    infraSub: '3D-ге қолданғанда экипаж санына сай автоматты түрде толықтырылады',
    pcs: 'дана',
    whyTitle: 'ЖИ неге дәл осылай таңдады',
    whySub: 'Локация, сценарий және таңдалған мақсат бойынша физикалық негіздеме',
    statGen: 'Өндіру',
    statLoad: 'Жүктеме',
    statBatt: 'Батареялар',
    applyBtn: '3D-базаға қолдану →',
    applyHint:
      'Аймақтық 3D-орналасуды (9 м қадам, реакторлар мен дрон-порттың бөлек аймақтары) сақтап, «Шолу» мен «Конструкторды» бірден жаңартады.',
    appliedToast: 'Оптималды ЖИ базасы 3D-қоймаға қолданылды',
    appliedMissionClearedToast: (code: string) =>
      `ЖИ базасы 3D-ге қолданылды · ${code} белсенді миссиясы алынды`,
    missionWarnTitle: (code: string) => `${code} миссиясы белсенді — қолмен құрастыру режимі`,
    missionWarnDesc:
      'Авто-құрастыру 3D-базаңызды ауыстырып, миссияны дербес орындауды тоқтатады. Парето-фронтты зерттеп, базаны Конструкторда қолмен жинаған дұрыс.',
    missionConfirmTitle: (code: string) =>
      `ЖИ шешімін қолданып, ${code} белсенді миссиясын тоқтату керек пе?`,
    missionConfirmYes: 'Иә, қолдану (миссияны алу)',
    missionConfirmCancel: 'Болдырмау',
    askHintBtn: 'Кеңес сұрау',
    openOverview: '3D-шолуды ашу',
    unitT: 'т',
    unitKW: 'кВт',
    unitKWh: 'кВт·сағ',
    unitH: 'сағ',
    unitMSv: 'мЗв',
  },
  en: {
    eyebrow: 'QYZYL · SURROGATE ML + EVOLUTION',
    title: 'Hybrid AI Optimization (ML Surrogate + Genetic Algorithm)',
    subtitle:
      'Stage 1: scikit-learn ML surrogate screens 2,000 candidates in milliseconds into the top 50. Stage 2: 35 generations of constrained evolutionary refinement.',
    mlCardTitle: 'ML Model (Surrogate AI)',
    mlTrained: 'Trained',
    mlOffline: 'Offline',
    mlOfflineModel: 'Offline Mode (Local JS GA)',
    mlOfflineHint:
      'FastAPI backend is offline — running the local JS genetic algorithm. Start the backend to enable the scikit-learn ML surrogate.',
    mlMetricR2: 'Test R²',
    mlMetricMae: 'Test MAE',
    mlMetricDataset: 'Dataset',
    mlMetricScreening: 'ML Screening',
    mlCvPrefix: '5-fold CV',
    mlSamplesUnit: 'samples',
    mlScreenedFmt: (n: number, ms: number) => `${n.toLocaleString('en-US')} in ${ms} ms`,
    mlFeatTitle: 'Feature Importance (Impact on Survival)',
    objectives: {
      mass: { title: 'Minimum Mass', sub: 'Fuel savings via Tsiolkovsky equation' },
      safety: { title: 'Maximum Protection', sub: 'Peak survival & radiation shielding' },
      balanced: { title: 'Balanced (Pareto)', sub: 'Mass vs safety trade-off' },
    },
    scenario1: 'Stress Scenario',
    intensity1: 'Intensity',
    duration: 'Duration',
    durLabels: { 24: '24 h (1 sol)', 48: '48 h (2 sols)', 72: '72 h (3 sols)' },
    scenario2: 'Second Event',
    none: 'None',
    intensity2: 'Second Event Intensity',
    crew: 'Crew',
    crewUnit: 'crew',
    runBtn: 'Run Evolution',
    runningBtn: 'Evolving generations…',
    convTitle: 'Generation Convergence',
    convSub: (g: number) => `Survival growth and mass reduction across generations (1 → ${g})`,
    genPrefix: 'Gen',
    paretoTitle: 'Pareto Front: Mass vs Survival',
    paretoSub: 'X axis — mass (t), Y axis — survival (%) · candidates vs your base',
    legendSurv: 'Survival (%)',
    legendMass: 'Base Mass (t)',
    legendCand: 'Evolution candidates',
    legendPareto: 'Pareto front',
    legendAi: 'AI Solution',
    legendUser: 'My Base',
    tooltipMass: 'mass',
    tooltipSurv: 'survival',
    compareTitle: 'My Base vs AI Solution',
    compareSubHas: 'Side-by-side comparison of your 3D base against the evolved optimum',
    compareSubEmpty: 'Build a base or apply the AI solution to inspect comparison deltas',
    colMetric: 'METRIC',
    colMine: 'MY BASE',
    colAi: 'AI SOLUTION',
    colDelta: 'DELTA',
    mMass: 'Base Mass',
    mPower: 'Power Balance',
    mAutonomy: 'Battery Autonomy',
    mRad: 'Radiation Dose',
    mSurv: 'Survival Score',
    surplus: '∞ (surplus)',
    reserveTag: 'Margin',
    modulesTitle: 'Module Composition (ML + GA)',
    infraTitle: 'Mandatory Station Infrastructure',
    infraSub: 'Automatically scaled and added when applying to 3D for this crew size',
    pcs: 'pcs',
    whyTitle: 'Why AI Chose This Design',
    whySub: 'Physics-grounded rationale for site, scenario(s), and objective',
    statGen: 'Generation',
    statLoad: 'Load',
    statBatt: 'Batteries',
    applyBtn: 'Apply to 3D Base →',
    applyHint:
      'Saves a collision-free 8 m zoned 3D layout to base-store.js and immediately refreshes the 3D preview & KPIs on Overview.',
    appliedToast: 'AI-optimized base applied to 3D store',
    appliedMissionClearedToast: (code: string) =>
      `AI base applied to 3D · active mission ${code} cleared`,
    missionWarnTitle: (code: string) => `Mission ${code} Active — Manual Assembly Mode`,
    missionWarnDesc:
      'Auto-applying will overwrite your 3D base and cancel honest hands-on completion of this mission. Study the Pareto front and assemble it manually in the Designer.',
    missionConfirmTitle: (code: string) =>
      `Apply AI solution and cancel active mission ${code}?`,
    missionConfirmYes: 'Yes, apply (clear mission)',
    missionConfirmCancel: 'Cancel',
    askHintBtn: 'Ask for a Hint',
    openOverview: 'Open 3D Overview',
    unitT: 't',
    unitKW: 'kW',
    unitKWh: 'kWh',
    unitH: 'h',
    unitMSv: 'mSv',
  },
} as const;

const f1 = (v: number | null | undefined) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : String(Math.round(v * 10) / 10);

function DeltaPill({
  val,
  baseVal,
  unit,
  lowerIsBetter = false,
}: {
  val: number | null | undefined;
  baseVal: number | null | undefined;
  unit: string;
  lowerIsBetter?: boolean;
}) {
  if (val == null || baseVal == null) return <span className="text-white/35">—</span>;
  const diff = +(val - baseVal).toFixed(2);
  if (Math.abs(diff) < 0.05) {
    return (
      <span className="inline-block rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] text-white/55">
        0
      </span>
    );
  }
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? '+' : '';
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
        good
          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
          : 'border-rose-400/35 bg-rose-500/15 text-rose-300'
      }`}
    >
      {sign}
      {diff} {unit}
    </span>
  );
}

export function AiOptimizerView({
  locale,
  context,
  onBaseApplied,
  onBackendStatus,
  onContextChange,
  onOpenTutor,
  onNavigate,
}: AiOptimizerViewProps) {
  const t = OPT_COPY[locale];
  const scNames = SCENARIO_NAMES[locale];
  const modNames = MODULE_NAMES[locale];

  const [objective, setObjective] = useState<ObjectiveId>('balanced');
  const [scenario, setScenario] = useState<ScenarioId>(() => {
    const sc = context.scenario as ScenarioId;
    return SCENARIO_LIST.includes(sc) ? sc : 'dust';
  });
  const [secondScenario, setSecondScenario] = useState<'' | ScenarioId>('');
  const [intensityPct, setIntensityPct] = useState<number>(() =>
    Math.round(Math.max(10, Math.min(100, (context.intensity || 0.65) * 100)) / 5) * 5
  );
  const [secondIntensityPct, setSecondIntensityPct] = useState<number>(60);
  const [durationH, setDurationH] = useState<24 | 48 | 72>(() =>
    context.durationH === 48 || context.durationH === 72 ? context.durationH : 24
  );
  const [crew, setCrew] = useState<number>(() => Math.max(2, Math.min(30, context.crew || 6)));

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<OptimizationResult | null>(null);
  const [justApplied, setJustApplied] = useState(false);
  const [confirmApplyMission, setConfirmApplyMission] = useState(false);
  const [mlStatus, setMlStatus] = useState<MlStatusResponse | null>(null);

  const convCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paretoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const convChartRef = useRef<Chart | null>(null);
  const paretoChartRef = useRef<Chart | null>(null);

  const customRadMSvDay = useMemo(() => {
    if (!context.site.isCustom || context.site.elevationM == null) return null;
    return Math.max(0.45, Math.min(1.05, +(0.64 + (context.site.elevationM / 1000) * 0.012).toFixed(2)));
  }, [context.site.isCustom, context.site.elevationM]);

  const runGa = useCallback(
    async (overrideObj?: ObjectiveId) => {
      const obj = overrideObj ?? objective;
      setRunning(true);
      setJustApplied(false);

      // Persist selected params in shared project state
      const proj = readProjectState();
      proj.habitat.crew = crew;
      proj.resources.crew = crew;
      proj.stress.scenario = scenario;
      proj.stress.intensity = intensityPct / 100;
      proj.stress.durationH = durationH;
      writeProjectState(proj);

      const { result: nextRes, isRemote } = await executeEvolution({
        crew,
        objective: obj,
        scenario,
        secondScenario,
        intensity: intensityPct / 100,
        secondIntensity: secondIntensityPct / 100,
        durationH,
        siteId: context.siteId,
        siteRadMSvDay: customRadMSvDay,
        generations: 35,
        population: 50,
      });

      onBackendStatus(isRemote);
      setResult(nextRes);
      if (nextRes.ml_meta) {
        setMlStatus((prev) => ({
          ready: true,
          model_name: nextRes.ml_meta!.model_name,
          r2: nextRes.ml_meta!.r2,
          mae: nextRes.ml_meta!.mae,
          rmse: nextRes.ml_meta!.rmse ?? prev?.rmse,
          cv_mae: nextRes.ml_meta!.cv_mae ?? prev?.cv_mae ?? null,
          samples: nextRes.ml_meta!.samples,
          train_time_ms: nextRes.ml_meta!.train_time_ms ?? prev?.train_time_ms,
          feature_importance: nextRes.ml_meta!.feature_importance,
        }));
      }
      setRunning(false);
    },
    [
      objective,
      crew,
      scenario,
      secondScenario,
      intensityPct,
      secondIntensityPct,
      durationH,
      context.siteId,
      customRadMSvDay,
      onBackendStatus,
    ]
  );

  // Initial evolution run + ML status fetch on mount
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    void fetchMlStatus().then((st) => {
      if (st) {
        setMlStatus(st);
        onBackendStatus(true);
      }
    });
    void runGa();
  }, [runGa, onBackendStatus]);

  const userMods = useMemo(
    () => readCurrentSavedBaseCounts(),
    // re-evaluate whenever context.savedBase changes
    [context.savedBase]
  );

  const userEval: BaseEvaluation | null = useMemo(() => {
    if (!userMods || !result) return null;
    return evaluateBase(userMods, {
      crew: result.crew,
      scenario: result.scenario,
      secondScenario: result.second_scenario,
      intensity: result.intensity,
      secondIntensity: result.second_intensity,
      durationH: result.duration_h,
      siteId: result.site_id,
      siteRadMSvDay: customRadMSvDay,
    });
  }, [userMods, result, customRadMSvDay]);

  const reasons = useMemo(() => {
    if (!result) return [];
    return buildExplanation(result, userEval, context.siteHeaderLabel, locale);
  }, [result, userEval, context.siteHeaderLabel, locale]);

  // Mount & update both Chart.js charts cleanly
  useEffect(() => {
    if (!result) return;

    if (convChartRef.current) {
      convChartRef.current.destroy();
      convChartRef.current = null;
    }
    if (paretoChartRef.current) {
      paretoChartRef.current.destroy();
      paretoChartRef.current = null;
    }

    const hist = result.history || [];
    if (convCanvasRef.current && hist.length) {
      convChartRef.current = new Chart(convCanvasRef.current, {
        type: 'line',
        data: {
          labels: hist.map((h) => `${t.genPrefix} ${h.generation}`),
          datasets: [
            {
              label: t.legendSurv,
              data: hist.map((h) => h.survivalScore),
              borderColor: '#4ade80',
              backgroundColor: 'rgba(74, 222, 128, 0.12)',
              pointBackgroundColor: '#4ade80',
              pointStyle: 'circle',
              yAxisID: 'y',
              fill: true,
              tension: 0.3,
              borderWidth: 2.2,
              pointRadius: 0,
            },
            {
              label: t.legendMass,
              data: hist.map((h) => h.massTonnes),
              borderColor: '#FF682D',
              backgroundColor: 'rgba(255, 104, 45, 0.10)',
              pointBackgroundColor: '#FF682D',
              pointStyle: 'circle',
              yAxisID: 'y1',
              fill: false,
              tension: 0.3,
              borderWidth: 2.2,
              borderDash: [5, 4],
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              labels: {
                color: '#e6ddd9',
                font: { size: 11 },
                usePointStyle: true,
                pointStyle: 'circle',
                boxWidth: 7,
                boxHeight: 7,
                padding: 16,
              },
            },
            tooltip: {
              enabled: false,
              external: fixedRightChartTooltip,
            },
          },
          scales: {
            x: {
              ticks: { color: '#8a807c', maxTicksLimit: 7, font: { size: 10 } },
              grid: { color: 'rgba(255, 255, 255, 0.04)' },
            },
            y: {
              position: 'left',
              min: 0,
              max: 105,
              title: { display: true, text: '%', color: '#4ade80', font: { size: 10 } },
              ticks: { color: '#86efac', font: { size: 10 } },
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
            },
            y1: {
              position: 'right',
              title: { display: true, text: t.unitT, color: '#FF682D', font: { size: 10 } },
              ticks: { color: '#ff966b', font: { size: 10 } },
              grid: { drawOnChartArea: false },
            },
          },
        },
      });
    }

    if (paretoCanvasRef.current) {
      const candidates = (result.candidates || []).map((p) => ({
        x: p.massTonnes,
        y: p.survivalScore,
      }));
      const paretoPts = (result.pareto || []).map((p) => ({
        x: p.massTonnes,
        y: p.survivalScore,
      }));
      const bestPt = [
        { x: result.evaluation.massTonnes, y: result.evaluation.survivalScore },
      ];

      const datasets: Array<Record<string, unknown>> = [
        {
          label: t.legendCand,
          data: candidates,
          backgroundColor: 'rgba(148, 163, 184, 0.38)',
          borderColor: 'rgba(148, 163, 184, 0.55)',
          pointRadius: 3.5,
          pointHoverRadius: 5,
          order: 3,
        },
        {
          label: t.legendPareto,
          data: paretoPts,
          showLine: true,
          borderColor: '#FF682D',
          backgroundColor: '#FF682D',
          borderWidth: 2.5,
          tension: 0.12,
          pointRadius: 5.5,
          pointHoverRadius: 7,
          order: 2,
        },
        {
          label: t.legendAi,
          data: bestPt,
          backgroundColor: '#4ade80',
          borderColor: '#ffffff',
          borderWidth: 2,
          pointRadius: 8.5,
          pointHoverRadius: 10,
          pointStyle: 'star',
          order: 1,
        },
      ];

      if (userEval) {
        datasets.push({
          label: t.legendUser,
          data: [{ x: userEval.massTonnes, y: userEval.survivalScore }],
          backgroundColor: '#38bdf8',
          borderColor: '#ffffff',
          borderWidth: 2,
          pointRadius: 7,
          pointHoverRadius: 9,
          pointStyle: 'rectRot',
        });
      }

      paretoChartRef.current = new Chart(paretoCanvasRef.current, {
        type: 'scatter',
        data: { datasets: datasets as never },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              labels: {
                color: '#e6ddd9',
                font: { size: 11 },
                usePointStyle: true,
                boxWidth: 7,
                boxHeight: 7,
                padding: 14,
              },
            },
            tooltip: {
              enabled: false,
              external: fixedRightChartTooltip,
              callbacks: {
                label: (ctx) =>
                  `${ctx.dataset.label}: ${t.tooltipMass} ${ctx.parsed.x} ${t.unitT} · ${t.tooltipSurv} ${ctx.parsed.y}%`,
              },
            },
          },
          scales: {
            x: {
              title: { display: true, text: t.legendMass, color: '#a89f9b', font: { size: 11 } },
              ticks: { color: '#9c928e', font: { size: 10 } },
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
            },
            y: {
              min: 0,
              max: 105,
              title: { display: true, text: t.legendSurv, color: '#a89f9b', font: { size: 11 } },
              ticks: { color: '#9c928e', font: { size: 10 } },
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
            },
          },
        },
      });
    }

    return () => {
      hideChartTooltip();
      convChartRef.current?.destroy();
      convChartRef.current = null;
      paretoChartRef.current?.destroy();
      paretoChartRef.current = null;
    };
  }, [result, userEval, t]);

  const commitApplyTo3D = (clearActiveMission: boolean) => {
    if (!result) return;
    const prevCode = context.activeMission?.code;
    if (clearActiveMission) {
      try {
        const raw = JSON.parse(localStorage.getItem('qyzyl-academy-v1') || 'null');
        if (raw && typeof raw === 'object') {
          raw.activeMission = null;
          localStorage.setItem('qyzyl-academy-v1', JSON.stringify(raw));
        }
      } catch {
        // ignore storage errors
      }
    }
    applyOptimizedBaseToStore(result.best_modules, crew, context.siteId);
    setConfirmApplyMission(false);
    setJustApplied(true);
    onBaseApplied(
      clearActiveMission && prevCode
        ? t.appliedMissionClearedToast(prevCode)
        : t.appliedToast
    );
  };

  const handleApplyTo3D = () => {
    if (!result) return;
    if (context.activeMission) {
      setConfirmApplyMission(true);
      return;
    }
    commitApplyTo3D(false);
  };

  const scenarioOptions = SCENARIO_LIST.map((id) => ({ value: id, label: scNames[id] }));
  const secondScenarioOptions = [
    { value: '', label: t.none },
    ...SCENARIO_LIST.map((id) => ({
      value: id,
      label: scNames[id],
      disabled: id === scenario,
    })),
  ];
  const durationOptions = ([24, 48, 72] as const).map((h) => ({
    value: String(h),
    label: t.durLabels[h],
  }));

  const activeSummary = secondScenario
    ? `📍 ${context.siteHeaderLabel} · ${scNames[scenario]} (${intensityPct}%) + ${scNames[secondScenario]} (${secondIntensityPct}%)`
    : `📍 ${context.siteHeaderLabel} · ${scNames[scenario]} (${intensityPct}%)`;

  const visibleModKeys = useMemo(() => {
    if (!result) return [];
    return MODULE_KEYS.filter(
      (k) => (result.best_modules[k] || 0) > 0 || (userMods?.[k] || 0) > 0
    );
  }, [result, userMods]);

  const infraPlan = useMemo(() => {
    if (!result) return null;
    return computeStationInfrastructure(result.best_modules, result.crew, result.site_id);
  }, [result]);

  // Sync latest optimization & ML surrogate metrics to project-store for QYZYL AI Mentor
  const lastOptSigRef = useRef('');
  useEffect(() => {
    if (!result) return;
    const ml = mlStatus?.ready
      ? {
          modelName: mlStatus.model_name,
          r2: mlStatus.r2,
          mae: mlStatus.mae,
          cvMae: mlStatus.cv_mae,
          samples: mlStatus.samples,
          screenedCandidates: result.ml_meta?.screened_candidates ?? null,
          inferenceMs: result.ml_meta?.inference_ms ?? null,
          topFeatures: (mlStatus.feature_importance || []).slice(0, 6).map((fi) => ({
            feature: fi.feature,
            importancePct: fi.importance_pct,
          })),
        }
      : null;
    const sig = `${result.objective}|${result.scenario}|${result.second_scenario}|${result.intensity}|${result.second_intensity}|${result.duration_h}|${result.crew}|${result.evaluation.massTonnes}|${result.evaluation.survivalScore}|${ml?.r2 ?? 'off'}`;
    if (sig === lastOptSigRef.current) return;
    lastOptSigRef.current = sig;

    const proj = readProjectState();
    proj.lastOptimization = {
      objective: result.objective,
      scenario: result.scenario,
      secondScenario: result.second_scenario,
      intensity: result.intensity,
      secondIntensity: result.second_intensity,
      durationH: result.duration_h,
      crew: result.crew,
      engine: result.engine,
      paretoCount: (result.pareto || []).length,
      bestMassTonnes: result.evaluation.massTonnes,
      bestSurvivalScore: result.evaluation.survivalScore,
      bestNetKW: result.evaluation.netKW,
      bestRadMSv: result.evaluation.radiationDoseMilliSv,
      bestModules: result.best_modules,
      addedInfrastructure: infraPlan?.items || [],
      mlMeta: ml,
      updatedAt: new Date().toISOString(),
    };
    writeProjectState(proj);
    onContextChange?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, mlStatus, infraPlan]);

  const fmtAutonomy = (ev: BaseEvaluation | null) => {
    if (!ev) return '—';
    if (ev.netKW >= 0 || ev.hoursToPowerLoss == null) return t.surplus;
    return `${f1(ev.hoursToPowerLoss)} ${t.unitH}`;
  };

  const sliderBg = (pct: number, active = true) =>
    active
      ? `linear-gradient(90deg, #FF682D 0%, #FF682D ${((pct - 10) / 90) * 100}%, rgba(255,255,255,0.12) ${((pct - 10) / 90) * 100}%, rgba(255,255,255,0.12) 100%)`
      : 'rgba(255,255,255,0.08)';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <div className="font-mono text-[10.5px] tracking-[0.14em] text-[#FF682D] uppercase">
          {t.eyebrow}
        </div>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-[#fff5f2]">{t.title}</h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-white/55">{t.subtitle}</p>
      </div>

      {/* Controls Liquid Glass Card */}
      <section className="qyzyl-glass-card rounded-3xl p-5">
        {/* 3 Objective Presets */}
        <div
          data-tutor-target="opt-objectives"
          className="grid grid-cols-1 gap-3 rounded-2xl md:grid-cols-3"
          role="radiogroup"
          aria-label="Optimization objective"
        >
          {(
            [
              { id: 'mass' as const, icon: <Scale className="size-4" /> },
              { id: 'safety' as const, icon: <Shield className="size-4" /> },
              { id: 'balanced' as const, icon: <Sparkles className="size-4" /> },
            ] as const
          ).map((item) => {
            const active = objective === item.id;
            const meta = t.objectives[item.id];
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setObjective(item.id);
                  void runGa(item.id);
                }}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 outline-none ${
                  active
                    ? 'border-white/24 bg-gradient-to-b from-white/[0.16] via-[#FF682D]/[0.16] to-[#FF682D]/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_8px_22px_rgba(255,104,45,0.18)]'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-xl border ${
                    active
                      ? 'border-[#FF682D]/45 bg-[#FF682D]/20 text-[#FF682D] shadow-[0_0_14px_rgba(255,104,45,0.35)]'
                      : 'border-white/10 bg-white/[0.04] text-white/55'
                  }`}
                >
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-bold text-[#fff5f2]">
                    {meta.title}
                  </span>
                  <span className="block truncate text-[11px] text-white/50">{meta.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* 6 Parameters Grid */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* 1. Primary Scenario */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-white/60">{t.scenario1}</label>
            <LiquidSelect
              ariaLabel={t.scenario1}
              value={scenario}
              options={scenarioOptions}
              onChange={(val) => {
                const next = val as ScenarioId;
                setScenario(next);
                if (secondScenario === next) setSecondScenario('');
              }}
            />
          </div>

          {/* 2. Primary Intensity */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="opt-v2-int1" className="font-medium text-white/60">
                {t.intensity1}
              </label>
              <span className="rounded-full border border-[#FF682D]/35 bg-[#FF682D]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#ffd8c8]">
                {intensityPct}%
              </span>
            </div>
            <div className="flex h-10 items-center rounded-xl border border-white/10 bg-[#12141e]/75 px-3.5">
              <input
                id="opt-v2-int1"
                type="range"
                min={10}
                max={100}
                step={5}
                value={intensityPct}
                onChange={(e) => setIntensityPct(Number(e.target.value))}
                style={{ background: sliderBg(intensityPct, true) }}
                className="qyzyl-slider"
              />
            </div>
          </div>

          {/* 3. Duration */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-white/60">{t.duration}</label>
            <LiquidSelect
              ariaLabel={t.duration}
              value={String(durationH)}
              options={durationOptions}
              onChange={(v) => setDurationH((Number(v) as 24 | 48 | 72) || 24)}
            />
          </div>

          {/* 4. Second Event */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-white/60">{t.scenario2}</label>
            <LiquidSelect
              ariaLabel={t.scenario2}
              value={secondScenario}
              options={secondScenarioOptions}
              onChange={(val) => setSecondScenario(val === scenario ? '' : (val as '' | ScenarioId))}
            />
          </div>

          {/* 5. Second Event Intensity */}
          <div className={`space-y-1.5 transition-opacity ${secondScenario ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="opt-v2-int2" className="font-medium text-white/60">
                {t.intensity2}
              </label>
              <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] font-semibold text-white/75">
                {secondScenario ? `${secondIntensityPct}%` : '—'}
              </span>
            </div>
            <div className="flex h-10 items-center rounded-xl border border-white/10 bg-[#12141e]/75 px-3.5">
              <input
                id="opt-v2-int2"
                type="range"
                min={10}
                max={100}
                step={5}
                disabled={!secondScenario}
                value={secondIntensityPct}
                onChange={(e) => setSecondIntensityPct(Number(e.target.value))}
                style={{ background: sliderBg(secondIntensityPct, Boolean(secondScenario)) }}
                className="qyzyl-slider"
              />
            </div>
          </div>

          {/* 6. Crew Stepper (2-24) */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-white/60">{t.crew}</label>
            <div
              role="group"
              aria-label={t.crew}
              className="flex h-10 items-center justify-between rounded-xl border border-white/12 bg-[#12141e]/85 px-1.5"
            >
              <button
                type="button"
                disabled={crew <= 2}
                onClick={() => setCrew((c) => Math.max(2, c - 1))}
                aria-label="Decrease crew"
                className="grid size-7 cursor-pointer place-items-center rounded-lg border border-white/10 bg-white/[0.05] text-white/80 transition hover:border-[#FF682D]/50 hover:bg-[#FF682D]/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Minus className="size-3.5" />
              </button>
              <span className="font-mono text-sm font-bold text-[#fff5f2]">
                {crew}{' '}
                <span className="text-[11px] font-normal text-white/50">{t.crewUnit}</span>
              </span>
              <button
                type="button"
                disabled={crew >= 30}
                onClick={() => setCrew((c) => Math.min(30, c + 1))}
                aria-label="Increase crew"
                className="grid size-7 cursor-pointer place-items-center rounded-lg border border-white/10 bg-white/[0.05] text-white/80 transition hover:border-[#FF682D]/50 hover:bg-[#FF682D]/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
          <div className="truncate font-mono text-xs text-white/65">{activeSummary}</div>
          <button
            type="button"
            data-tutor-target="opt-run"
            disabled={running}
            onClick={() => void runGa()}
            className="lg-btn-accent h-10 rounded-full px-5 text-[13px] disabled:cursor-wait disabled:opacity-60"
          >
            <Cpu className={`relative z-10 size-4 ${running ? 'animate-spin' : ''}`} />
            <span className="relative z-10">{running ? t.runningBtn : t.runBtn}</span>
          </button>
        </div>
      </section>

      {/* Compact Surrogate ML Model Card */}
      <section data-tutor-target="opt-ml-card" className="qyzyl-glass-card rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-[#FF682D]/35 bg-[#FF682D]/14 text-[#FF682D] shadow-[0_0_16px_rgba(255,104,45,0.22)]">
              <Brain className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[#fff5f2]">{t.mlCardTitle}</h3>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    mlStatus?.ready
                      ? 'border-emerald-400/35 bg-emerald-500/14 text-emerald-300'
                      : 'border-amber-400/35 bg-amber-500/14 text-amber-300'
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      mlStatus?.ready
                        ? 'bg-emerald-400 shadow-[0_0_8px_#4ade80]'
                        : 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                    }`}
                  />
                  {mlStatus?.ready ? t.mlTrained : t.mlOffline}
                </span>
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-white/55">
                {mlStatus?.ready ? mlStatus.model_name : t.mlOfflineModel}
              </p>
            </div>
          </div>
        </div>

        {mlStatus?.ready ? (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            {/* 4 Key ML Metrics */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/8 bg-black/25 px-3.5 py-2.5">
                <div className="text-[10.5px] text-white/50">{t.mlMetricR2}</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-300">
                  {mlStatus.r2 != null ? mlStatus.r2.toFixed(3) : '—'}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/25 px-3.5 py-2.5">
                <div className="text-[10.5px] text-white/50">{t.mlMetricMae}</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#fff5f2]">
                  {mlStatus.mae != null ? `±${mlStatus.mae.toFixed(2)}%` : '—'}
                </div>
                {mlStatus.cv_mae != null && (
                  <div className="font-mono text-[10px] text-white/45">
                    {t.mlCvPrefix}: ±{mlStatus.cv_mae.toFixed(2)}%
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/25 px-3.5 py-2.5">
                <div className="text-[10.5px] text-white/50">{t.mlMetricDataset}</div>
                <div className="mt-1 font-mono text-base font-bold text-sky-300">
                  {mlStatus.samples.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')}{' '}
                  <span className="text-[11px] font-normal text-white/45">{t.mlSamplesUnit}</span>
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/25 px-3.5 py-2.5">
                <div className="text-[10.5px] text-white/50">{t.mlMetricScreening}</div>
                <div className="mt-1 font-mono text-sm font-bold text-[#ffd8c8]">
                  {result?.ml_meta
                    ? t.mlScreenedFmt(result.ml_meta.screened_candidates, result.ml_meta.inference_ms)
                    : '—'}
                </div>
              </div>
            </div>

            {/* Top-6 Feature Importance Horizontal Bars */}
            <div
              data-tutor-target="opt-ml-features"
              className="rounded-2xl border border-white/8 bg-black/25 p-3.5"
            >
              <div className="mb-2.5 font-mono text-[10.5px] tracking-wider text-white/50 uppercase">
                {t.mlFeatTitle}
              </div>
              <div className="space-y-2">
                {(mlStatus.feature_importance || []).slice(0, 6).map((fi) => {
                  const maxPct = Math.max(
                    1,
                    ...(mlStatus.feature_importance || []).map((x) => x.importance_pct)
                  );
                  const widthPct = Math.max(6, Math.round((fi.importance_pct / maxPct) * 100));
                  const label = FEATURE_LABELS[locale][fi.feature] || fi.feature;
                  return (
                    <div key={fi.feature} className="grid grid-cols-[minmax(120px,1.05fr)_minmax(0,1.4fr)_44px] items-center gap-2.5 text-xs">
                      <span className="truncate text-white/80">{label}</span>
                      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FF682D] to-[#ff9b6e] shadow-[0_0_10px_rgba(255,104,45,0.45)] transition-all duration-500"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="text-right font-mono text-[11px] font-semibold text-[#ffd8c8]">
                        {fi.importance_pct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs leading-relaxed text-white/55">{t.mlOfflineHint}</p>
        )}
      </section>

      {/* Results: 2 Charts + Comparison & Reasons */}
      {result && (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section
              data-tutor-target="opt-convergence"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <div className="mb-3">
                <h3 className="text-sm font-bold text-[#fff5f2]">{t.convTitle}</h3>
                <p className="mt-0.5 text-xs text-white/50">{t.convSub(result.generations)}</p>
              </div>
              <div className="relative h-[250px] w-full">
                <canvas ref={convCanvasRef} />
              </div>
            </section>

            <section data-tutor-target="opt-pareto" className="qyzyl-glass-card rounded-3xl p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#fff5f2]">{t.paretoTitle}</h3>
                  <p className="mt-0.5 text-xs text-white/50">{t.paretoSub}</p>
                </div>
                <span className="shrink-0 rounded-full border border-[#FF682D]/35 bg-[#FF682D]/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#ffd8c8]">
                  {pluralPareto((result.pareto || []).length, locale)}
                </span>
              </div>
              <div className="relative h-[250px] w-full">
                <canvas ref={paretoCanvasRef} />
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.95fr)]">
            {/* Comparison Table & Module Composition */}
            <section className="qyzyl-glass-card rounded-3xl p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-[#fff5f2]">{t.compareTitle}</h3>
                <p className="mt-0.5 text-xs text-white/50">
                  {userEval ? t.compareSubHas : t.compareSubEmpty}
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 font-mono text-[10px] tracking-wider text-white/45">
                      <th className="py-2 pr-3">{t.colMetric}</th>
                      <th className="px-2 py-2">{t.colMine}</th>
                      <th className="px-2 py-2">{t.colAi}</th>
                      <th className="py-2 pl-2 text-right">{t.colDelta}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-[12.5px]">
                    <tr>
                      <td className="py-2.5 pr-3 text-white/75">{t.mMass}</td>
                      <td className="px-2 py-2.5 font-mono text-white/60">
                        {userEval ? `${f1(userEval.massTonnes)} ${t.unitT}` : '—'}
                      </td>
                      <td className="px-2 py-2.5 font-mono font-bold text-[#fff5f2]">
                        {f1(result.evaluation.massTonnes)} {t.unitT}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <DeltaPill
                          val={result.evaluation.massTonnes}
                          baseVal={userEval?.massTonnes}
                          unit={t.unitT}
                          lowerIsBetter
                        />
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 pr-3 text-white/75">{t.mPower}</td>
                      <td className="px-2 py-2.5 font-mono text-white/60">
                        {userEval
                          ? `${userEval.netKW >= 0 ? '+' : ''}${f1(userEval.netKW)} ${t.unitKW}`
                          : '—'}
                      </td>
                      <td
                        className={`px-2 py-2.5 font-mono font-bold ${
                          result.evaluation.netKW >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {result.evaluation.netKW >= 0 ? '+' : ''}
                        {f1(result.evaluation.netKW)} {t.unitKW}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <DeltaPill
                          val={result.evaluation.netKW}
                          baseVal={userEval?.netKW}
                          unit={t.unitKW}
                        />
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 pr-3 text-white/75">{t.mAutonomy}</td>
                      <td className="px-2 py-2.5 font-mono text-white/60">
                        {fmtAutonomy(userEval)}
                      </td>
                      <td className="px-2 py-2.5 font-mono font-bold text-[#fff5f2]">
                        {fmtAutonomy(result.evaluation)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        {result.evaluation.netKW >= 0 ? (
                          <span className="inline-block rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                            {t.reserveTag}
                          </span>
                        ) : (
                          <DeltaPill
                            val={result.evaluation.hoursToPowerLoss}
                            baseVal={userEval?.hoursToPowerLoss}
                            unit={t.unitH}
                          />
                        )}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 pr-3 text-white/75">{t.mRad}</td>
                      <td className="px-2 py-2.5 font-mono text-white/60">
                        {userEval ? `${userEval.radiationDoseMilliSv} ${t.unitMSv}` : '—'}
                      </td>
                      <td className="px-2 py-2.5 font-mono font-bold text-[#fff5f2]">
                        {result.evaluation.radiationDoseMilliSv} {t.unitMSv}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <DeltaPill
                          val={result.evaluation.radiationDoseMilliSv}
                          baseVal={userEval?.radiationDoseMilliSv}
                          unit={t.unitMSv}
                          lowerIsBetter
                        />
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 pr-3 text-white/75">{t.mSurv}</td>
                      <td className="px-2 py-2.5 font-mono text-white/60">
                        {userEval ? `${userEval.survivalScore}%` : '—'}
                      </td>
                      <td
                        className={`px-2 py-2.5 font-mono font-bold ${
                          result.evaluation.survivalScore >= 85
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {result.evaluation.survivalScore}%
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <DeltaPill
                          val={result.evaluation.survivalScore}
                          baseVal={userEval?.survivalScore}
                          unit="%"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-5">
                <div className="mb-2.5 font-mono text-[10.5px] tracking-wider text-white/45 uppercase">
                  {t.modulesTitle}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {visibleModKeys.map((k) => {
                    const u = userMods?.[k] || 0;
                    const ai = result.best_modules[k] || 0;
                    const changed = Boolean(userMods && u !== ai);
                    return (
                      <div
                        key={k}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                          changed
                            ? 'border-[#FF682D]/35 bg-[#FF682D]/10 text-[#fff5f2]'
                            : 'border-white/8 bg-white/[0.03] text-white/75'
                        }`}
                      >
                        <span className="truncate">{modNames[k] || k}</span>
                        <span className="shrink-0 font-mono font-bold">
                          {userMods ? `${u} → ` : ''}
                          {ai} {t.pcs}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {infraPlan && infraPlan.items.length > 0 && (
                <div className="mt-4 border-t border-white/8 pt-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono text-[10.5px] tracking-wider text-white/45 uppercase">
                      {t.infraTitle}
                    </span>
                    <span className="text-[10.5px] text-white/40">{t.infraSub}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {infraPlan.items.map((item) => (
                      <span
                        key={item.type}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/80"
                      >
                        <span>{modNames[item.type] || item.type}</span>
                        <span className="font-mono text-[10.5px] font-bold text-[#ffd8c8]">
                          +{item.count}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Explanation + Summary + Apply to 3D Base */}
            <section className="qyzyl-glass-card flex flex-col justify-between rounded-3xl p-5">
              <div>
                <h3 className="text-sm font-bold text-[#fff5f2]">{t.whyTitle}</h3>
                <p className="mt-0.5 text-xs text-white/50">{t.whySub}</p>

                <ul className="mt-4 space-y-2.5">
                  {reasons.map((reason, idx) => (
                    <li
                      key={idx}
                      className="rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#ece3df]"
                    >
                      {reason}
                    </li>
                  ))}
                </ul>

                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-white/8 bg-black/25 px-3 py-2.5">
                    <div className="text-[10.5px] text-white/45">{t.statGen}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-emerald-300">
                      {f1(result.evaluation.generationKW)} {t.unitKW}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-black/25 px-3 py-2.5">
                    <div className="text-[10.5px] text-white/45">{t.statLoad}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-[#fff5f2]">
                      {f1(result.evaluation.loadKW)} {t.unitKW}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-black/25 px-3 py-2.5">
                    <div className="text-[10.5px] text-white/45">{t.statBatt}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-sky-300">
                      {result.evaluation.totalBattKWh} {t.unitKWh}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-white/8 pt-4">
                {context.activeMission && (
                  <div className="mb-3.5 rounded-2xl border border-amber-400/35 bg-amber-500/12 p-3.5 text-xs">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-amber-200">
                          {t.missionWarnTitle(context.activeMission.code)}
                        </div>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-amber-100/80">
                          {t.missionWarnDesc}
                        </p>
                      </div>
                    </div>

                    {confirmApplyMission && (
                      <div className="mt-3 border-t border-amber-400/20 pt-3">
                        <div className="text-[11.5px] font-semibold text-[#fff5f2]">
                          {t.missionConfirmTitle(context.activeMission.code)}
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => commitApplyTo3D(true)}
                            className="lg-btn-accent h-8 rounded-full px-3.5 text-[11.5px]"
                          >
                            <span className="relative z-10">{t.missionConfirmYes}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmApplyMission(false)}
                            className="lg-btn h-8 rounded-full px-3.5 text-[11.5px]"
                          >
                            <span className="relative z-10">{t.missionConfirmCancel}</span>
                          </button>
                          {onOpenTutor && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmApplyMission(false);
                                onOpenTutor();
                              }}
                              className="lg-btn h-8 rounded-full px-3.5 text-[11.5px]"
                            >
                              <Sparkles className="relative z-10 size-3 text-[#FF682D]" />
                              <span className="relative z-10">{t.askHintBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-tutor-target="opt-apply-3d"
                    onClick={handleApplyTo3D}
                    className={`${
                      context.activeMission ? 'lg-btn' : 'lg-btn-accent'
                    } h-11 flex-1 rounded-full px-5 text-[13.5px]`}
                  >
                    {justApplied && <CheckCircle2 className="relative z-10 size-4" />}
                    <span className="relative z-10">{t.applyBtn}</span>
                  </button>

                  {justApplied && (
                    <button
                      type="button"
                      onClick={() => onNavigate('dashboard')}
                      className="lg-btn h-11 rounded-full px-4 text-xs"
                    >
                      <span className="relative z-10">{t.openOverview}</span>
                      <ArrowRight className="relative z-10 size-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-white/45">{t.applyHint}</p>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
