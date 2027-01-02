import { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import {
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  Box,
  CheckCircle2,
  Compass,
  Radiation,
  ShieldCheck,
  Sparkles,
  Users,
  Weight,
} from 'lucide-react';
import type { Locale, RouteId } from '@/lib/i18n';
import { COPY } from '@/lib/i18n';
import { fixedRightChartTooltip, hideChartTooltip } from '@/lib/chart-tooltip';
import type { TutorContextSnapshot } from '@/lib/project-store';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import { MarsPreviewCanvas } from './MarsPreviewCanvas';
import { ROUTE_ICONS } from './Sidebar';

interface OverviewShellProps {
  locale: Locale;
  context: TutorContextSnapshot;
  onNavigate: (route: RouteId) => void;
  onOpenTutor: () => void;
}

const OTHER_TABS: RouteId[] = ['academy', 'atlas', 'ares', 'argus', 'optimization'];

interface RecommendationItem {
  level: 'critical' | 'warn' | 'good';
  title: string;
  detail: string;
}

const OV_COPY = {
  ru: {
    massLabel: 'Масса базы',
    powerLabel: 'Энергобаланс',
    radLabel: 'Радиация',
    survLabel: 'Выживаемость',
    siteCrewStrip: 'Точка посадки и экипаж',
    crewUnit: 'чел.',
    modulesUnit: 'мод.',
    unitT: 'т',
    unitKW: 'кВт',
    unitKWh: 'кВт·ч',
    unitMSvDay: 'мЗв/день',
    genShort: 'ген.',
    loadShort: 'потр.',
    sheltersShort: 'убежища',
    noBase: 'Нет базы',
    previewTitle: '3D-обзор сохранённой базы',
    previewSub: 'Общий Three.js движок (mars-models-3d.js) · мгновенная синхронизация с базой',
    askAi: 'Разобрать с QYZYL AI',
    emptyTitle: '3D-база ещё не собрана',
    emptyDesc:
      'Сгенерируй оптимальную марсианскую базу за 1 клик в «ИИ-оптимизации» или собери её вручную в 3D-конструкторе.',
    emptyMissionDesc: (code: string) =>
      `Активна миссия ${code}: собери базу вручную в 3D-конструкторе из каталога модулей, чтобы честно выполнить задание.`,
    buildWithAi: 'Собрать с ИИ',
    askHint: 'Попросить подсказку',
    energyTitle: 'Энергобаланс за сутки (24 ч)',
    energySub: 'Генерация (реактор + солнечные панели) против нагрузки базы',
    energyGen: 'Генерация (кВт)',
    energyLoad: 'Потребление (кВт)',
    energyEmpty: 'Соберите или примените 3D-базу, чтобы увидеть суточный график генерации и нагрузки.',
    insightsTitle: 'Умные рекомендации',
    insightsSub: 'Анализ текущей базы в реальном времени по формулам evaluateBase()',
    openDesigner: 'Открыть конструктор',
    openOptimizer: 'Открыть ИИ-оптимизацию',
    modulesTitle: 'Модули платформы',
    modulesSub: 'Единое состояние проекта и общее хранилище 3D-базы',
  },
  kk: {
    massLabel: 'База массасы',
    powerLabel: 'Энергия теңгерімі',
    radLabel: 'Радиация',
    survLabel: 'Төзімділік',
    siteCrewStrip: 'Қону нүктесі және экипаж',
    crewUnit: 'адам',
    modulesUnit: 'мод.',
    unitT: 'т',
    unitKW: 'кВт',
    unitKWh: 'кВт·сағ',
    unitMSvDay: 'мЗв/күн',
    genShort: 'өнд.',
    loadShort: 'тұт.',
    sheltersShort: 'пана',
    noBase: 'База жоқ',
    previewTitle: 'Сақталған базаның 3D-шолуы',
    previewSub: 'Ортақ Three.js қозғалтқышы (mars-models-3d.js) · нақты уақыттағы синхрондау',
    askAi: 'QYZYL AI-мен талдау',
    emptyTitle: '3D-база әлі құрастырылмаған',
    emptyDesc:
      '«AI-оңтайландыру» арқылы 1 басумен оптималды база жасаңыз немесе 3D-конструкторда қолмен құрыңыз.',
    emptyMissionDesc: (code: string) =>
      `${code} миссиясы белсенді: тапсырманы адал орындау үшін базаны 3D-конструкторда қолмен құрастырыңыз.`,
    buildWithAi: 'ЖИ-мен құрастыру',
    askHint: 'Кеңес сұрау',
    energyTitle: 'Тәуліктік энергия теңгерімі (24 сағ)',
    energySub: 'Өндіру (реактор + күн панельдері) және база жүктемесі',
    energyGen: 'Өндіру (кВт)',
    energyLoad: 'Тұтыну (кВт)',
    energyEmpty: 'Тәуліктік энергия графигін көру үшін 3D-база құрастырыңыз немесе ЖИ шешімін қолданыңыз.',
    insightsTitle: 'Ақылды ұсыныстар',
    insightsSub: 'evaluateBase() формулалары бойынша нақты уақыттағы талдау',
    openDesigner: 'Конструкторды ашу',
    openOptimizer: 'AI-оңтайландыруды ашу',
    modulesTitle: 'Платформа модульдері',
    modulesSub: 'Ортақ жоба күйі және бірыңғай 3D-база қоймасы',
  },
  en: {
    massLabel: 'Base Mass',
    powerLabel: 'Power Balance',
    radLabel: 'Radiation',
    survLabel: 'Survival Score',
    siteCrewStrip: 'Landing Site & Crew',
    crewUnit: 'crew',
    modulesUnit: 'mod.',
    unitT: 't',
    unitKW: 'kW',
    unitKWh: 'kWh',
    unitMSvDay: 'mSv/day',
    genShort: 'gen',
    loadShort: 'load',
    sheltersShort: 'shelters',
    noBase: 'No base',
    previewTitle: 'Saved 3D Base Preview',
    previewSub: 'Shared Three.js engine (mars-models-3d.js) · live sync with base store',
    askAi: 'Review with QYZYL AI',
    emptyTitle: 'No 3D Base Built Yet',
    emptyDesc:
      'Generate a Pareto-optimal Mars habitat in one click with AI Optimization, or assemble it manually in the Designer.',
    emptyMissionDesc: (code: string) =>
      `Mission ${code} active: assemble your habitat manually in the 3D Designer to complete the practical challenge honestly.`,
    buildWithAi: 'Build with AI',
    askHint: 'Ask for a Hint',
    energyTitle: '24-Hour Energy Balance',
    energySub: 'Generation (reactor + solar panels) vs habitat power load',
    energyGen: 'Generation (kW)',
    energyLoad: 'Consumption (kW)',
    energyEmpty: 'Build or apply a 3D base to plot its 24-hour Martian power generation and load curve.',
    insightsTitle: 'Smart Recommendations',
    insightsSub: 'Real-time diagnostics computed directly from evaluateBase()',
    openDesigner: 'Open Designer',
    openOptimizer: 'Open AI Optimization',
    modulesTitle: 'Platform Modules',
    modulesSub: 'Shared project state and single-source-of-truth 3D base store',
  },
} as const;

function buildRecommendations(
  context: TutorContextSnapshot,
  locale: Locale
): RecommendationItem[] {
  const ev = context.evaluation;
  const m = context.modules;
  const items: RecommendationItem[] = [];

  if (!context.hasBase || !ev) {
    const mc = context.activeMission?.code;
    if (locale === 'en') {
      return [
        {
          level: 'warn',
          title: mc ? `Mission ${mc}: base not built yet` : 'No saved 3D configuration yet',
          detail: mc
            ? 'Open the 3D Designer and assemble your habitat manually from the catalog, or ask QYZYL AI for a physics hint.'
            : 'Run AI Optimization and click "Apply to 3D Base" to generate a balanced, collision-free Mars base.',
        },
      ];
    }
    if (locale === 'kk') {
      return [
        {
          level: 'warn',
          title: mc ? `${mc} миссиясы: база әлі жиналмаған` : 'Сақталған 3D-база әлі жоқ',
          detail: mc
            ? '3D-конструкторды ашып, базаны каталогтан қолмен құрастырыңыз немесе QYZYL AI-дан кеңес сұраңыз.'
            : '«AI-оңтайландыру» бөлімінде эволюцияны іске қосып, «3D-базаға қолдану» батырмасын басыңыз.',
        },
      ];
    }
    return [
      {
        level: 'warn',
        title: mc ? `Миссия ${mc}: база ещё не собрана` : 'База ещё не создана',
        detail: mc
          ? 'Открой 3D-конструктор и собери базу вручную из каталога модулей справа, либо попроси подсказку у QYZYL AI.'
          : 'Запусти «ИИ-оптимизацию» и нажми «Применить в 3D-базу», чтобы мгновенно получить сбалансированную раскладку.',
      },
    ];
  }

  const livingCap = (m.living || 0) * 6;
  const shelterCap = (m.shelter || 0) * 6;
  const dailyRadMSv = +(ev.radiationDoseMilliSv / Math.max(0.25, context.durationH / 24)).toFixed(3);

  if (context.crew > livingCap) {
    items.push(
      locale === 'en'
        ? {
            level: 'critical',
            title: `Living capacity deficit (${livingCap}/${context.crew} seats)`,
            detail: `Add at least ${Math.ceil((context.crew - livingCap) / 6)} more living module(s) to house the entire crew.`,
          }
        : locale === 'kk'
          ? {
              level: 'critical',
              title: `Тұрғын орын жетпейді (${livingCap}/${context.crew} орын)`,
              detail: `Экипажды толық орналастыру үшін кемінде ${Math.ceil((context.crew - livingCap) / 6)} тұрғын модуль қосыңыз.`,
            }
          : {
              level: 'critical',
              title: `Нехватка жилых мест (${livingCap}/${context.crew} чел.)`,
              detail: `Добавь минимум ${Math.ceil((context.crew - livingCap) / 6)} жилой модуль (1 купол = 6 мест), чтобы разместить экипаж.`,
            }
    );
  }

  if (ev.netKW < 0) {
    items.push(
      locale === 'en'
        ? {
            level: 'critical',
            title: `Power deficit ${ev.netKW} kW (${ev.generationKW} / ${ev.loadKW} kW)`,
            detail: `Batteries (${ev.totalBattKWh} kWh) last ~${ev.hoursToPowerLoss ?? 0} h. Add a Reactor (+10 kW) or Solar Panel.`,
          }
        : locale === 'kk'
          ? {
              level: 'critical',
              title: `Қуат тапшылығы ${ev.netKW} кВт (${ev.generationKW} / ${ev.loadKW} кВт)`,
              detail: `Батареялар (${ev.totalBattKWh} кВт·сағ) шамамен ${ev.hoursToPowerLoss ?? 0} сағ жетеді. Реактор (+10 кВт) немесе күн панелін қосыңыз.`,
            }
          : {
              level: 'critical',
              title: `Дефицит энергии ${ev.netKW} кВт (${ev.generationKW} / ${ev.loadKW} кВт)`,
              detail: `Запаса батарей (${ev.totalBattKWh} кВт·ч) хватит на ~${ev.hoursToPowerLoss ?? 0} ч. Добавь Реактор (+10 кВт) или Солнечную панель.`,
            }
    );
  }

  if ((m.kilopower || 0) === 0 && (context.scenario === 'dust' || context.scenario === 'power')) {
    items.push(
      locale === 'en'
        ? {
            level: 'warn',
            title: 'No nuclear baseload for dust storms',
            detail: 'Solar panels drop sharply during dust storms; adding a Reactor guarantees steady 10 kW power.',
          }
        : locale === 'kk'
          ? {
              level: 'warn',
              title: 'Шаңды дауылға арналған реактор жоқ',
              detail: 'Шаң күн панельдерін қатты әлсіретеді; 1 Реактор тұрақты 10 кВт қуат береді.',
            }
          : {
              level: 'warn',
              title: 'Зависимость от Солнца в пылевую бурю',
              detail: 'Пыль резко снижает выработку солнечных панелей — 1 Реактор даст независимые 10 кВт.',
            }
    );
  }

  if (shelterCap < context.crew || dailyRadMSv > 0.55) {
    items.push(
      locale === 'en'
        ? {
            level: dailyRadMSv > 0.85 ? 'critical' : 'warn',
            title: `Radiation protection (${dailyRadMSv} mSv/day · ${shelterCap}/${context.crew} seats)`,
            detail: 'Each Radiation Shelter cuts dose by ×0.4 and protects 6 crew members.',
          }
        : locale === 'kk'
          ? {
              level: dailyRadMSv > 0.85 ? 'critical' : 'warn',
              title: `Радиациялық қорғаныс (${dailyRadMSv} мЗв/күн · ${shelterCap}/${context.crew} орын)`,
              detail: 'Әр радиациялық пана дозаны ×0.4 есе азайтады және 6 адамды қорғайды.',
            }
          : {
              level: dailyRadMSv > 0.85 ? 'critical' : 'warn',
              title: `Радиационная защита (${dailyRadMSv} мЗв/день · ${shelterCap}/${context.crew} мест)`,
              detail: 'Каждое убежище снижает дозу в 2.5 раза (×0.4) и вмещает 6 человек.',
            }
    );
  }

  if ((m.sanitation || 0) === 0 && (m.greenhouse || 0) === 0 && (m.drill || 0) === 0) {
    items.push(
      locale === 'en'
        ? {
            level: 'warn',
            title: 'No water / life-support loop',
            detail: 'Add a Sanitation Block, Greenhouse, or ISRU Drill to sustain the crew.',
          }
        : locale === 'kk'
          ? {
              level: 'warn',
              title: 'Су және тіршілік жүйесі жоқ',
              detail: 'Санитарлық блок, жылыжай немесе ISRU бұрғысын қосыңыз.',
            }
          : {
              level: 'warn',
              title: 'Нет контура воды и жизнеобеспечения',
              detail: 'Добавь Санитарный блок, Оранжерею или Буровую ISRU 3-в-1.',
            }
    );
  }

  if (!items.length) {
    items.push(
      locale === 'en'
        ? {
            level: 'good',
            title: `Base is well balanced (${ev.survivalScore}% survival · ${ev.massTonnes} t)`,
            detail: 'Power, radiation shielding, crew seats, and water loop meet current Mars conditions. Try Pareto optimization to trim extra launch mass.',
          }
        : locale === 'kk'
          ? {
              level: 'good',
              title: `База теңгерімді (${ev.survivalScore}% төзімділік · ${ev.massTonnes} т)`,
              detail: 'Қуат, радиациялық қорғаныс, орындар және су контуры нормада. Массаны одан әрі азайту үшін Парето оңтайландыруын тексеріңіз.',
            }
          : {
              level: 'good',
              title: `База сбалансирована (${ev.survivalScore}% выживаемость · ${ev.massTonnes} т)`,
              detail: 'Энергобаланс, радиационная защита, жилые места и контур воды в норме. Можно попробовать снизить массу доставки в «ИИ-оптимизации».',
            }
    );
  }

  return items.slice(0, 4);
}

export function OverviewShell({
  locale,
  context,
  onNavigate,
  onOpenTutor,
}: OverviewShellProps) {
  const t = COPY[locale];
  const ov = OV_COPY[locale];
  const ev = context.evaluation;

  const energyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyChartRef = useRef<Chart | null>(null);

  const dailyRadMSv = useMemo(() => {
    if (!ev) return null;
    const days = Math.max(0.25, (context.durationH || 24) / 24);
    return +(ev.radiationDoseMilliSv / days).toFixed(3);
  }, [ev, context.durationH]);

  const recommendations = useMemo(
    () => buildRecommendations(context, locale),
    [context, locale]
  );

  // Build real 24-hour Martian energy profile from current saved base
  useEffect(() => {
    if (energyChartRef.current) {
      energyChartRef.current.destroy();
      energyChartRef.current = null;
    }
    if (!context.hasBase || !ev || !energyCanvasRef.current) return;

    const hours = Array.from({ length: 25 }, (_, i) => i);
    const solarFields = context.modules.solar_field || 0;
    const reactors = context.modules.kilopower || 0;
    const dustFactor =
      context.scenario === 'dust' ? Math.max(0.15, 1 - 0.8 * context.intensity) : 1;
    const powerFactor =
      context.scenario === 'power' ? Math.max(0.2, 1 - 0.65 * context.intensity) : 1;
    const equipFactor =
      context.scenario === 'equipment' ? Math.max(0.45, 1 - 0.45 * context.intensity) : 1;

    const reactorKW = reactors * 10 * equipFactor;
    const peakSolarKW = solarFields * 12 * dustFactor * powerFactor;

    const genSeries = hours.map((h) => {
      const daylight = h >= 6 && h <= 18 ? Math.sin(((h - 6) / 12) * Math.PI) : 0;
      return +(reactorKW + peakSolarKW * daylight).toFixed(1);
    });
    const loadSeries = hours.map(() => ev.loadKW);
    const maxY = Math.max(20, Math.ceil((Math.max(...genSeries, ev.loadKW) * 1.2) / 5) * 5);

    energyChartRef.current = new Chart(energyCanvasRef.current, {
      type: 'line',
      data: {
        labels: hours.map((h) => `${String(h).padStart(2, '0')}:00`),
        datasets: [
          {
            label: ov.energyGen,
            data: genSeries,
            borderColor: '#4ade80',
            backgroundColor: 'rgba(74, 222, 128, 0.14)',
            pointBackgroundColor: '#4ade80',
            fill: true,
            tension: 0.35,
            borderWidth: 2.3,
            pointRadius: 0,
            pointHoverRadius: 4,
          },
          {
            label: ov.energyLoad,
            data: loadSeries,
            borderColor: '#FF682D',
            backgroundColor: 'rgba(255, 104, 45, 0.10)',
            pointBackgroundColor: '#FF682D',
            fill: false,
            borderWidth: 2.2,
            borderDash: [6, 4],
            pointRadius: 0,
            pointHoverRadius: 4,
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
              boxWidth: 9,
              padding: 14,
            },
          },
          tooltip: {
            enabled: false,
            external: fixedRightChartTooltip,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y} ${ov.unitKW}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#8f8581', maxTicksLimit: 7, font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.04)' },
          },
          y: {
            min: 0,
            max: maxY,
            title: { display: true, text: ov.unitKW, color: '#a89f9b', font: { size: 10 } },
            ticks: { color: '#9c928e', font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
          },
        },
      },
    });

    return () => {
      hideChartTooltip();
      energyChartRef.current?.destroy();
      energyChartRef.current = null;
    };
  }, [context.hasBase, context.modules, context.scenario, context.intensity, ev, ov]);

  const shelterSeats = (context.modules.shelter || 0) * 6;

  return (
    <div className="space-y-5">
      {/* Live Site & Crew Context Strip */}
      <div className="qyzyl-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2 text-[#fff5f2]">
            <Compass className="size-4 text-[#FF682D]" />
            <span className="font-semibold">
              {context.site.isCustom ? context.site.coordsLabel : context.site.name}
            </span>
            {context.site.elevationM != null && (
              <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 font-mono text-[10.5px] text-white/65">
                MOLA {context.site.elevationM > 0 ? '+' : ''}
                {context.site.elevationM} {locale === 'en' ? 'm' : 'м'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 font-mono text-white/70">
            <Users className="size-3.5 text-sky-400" />
            <span>
              {context.crew} {ov.crewUnit}
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-white/70">
            <Box className="size-3.5 text-[#FF682D]" />
            <span>
              {context.totalModules} {ov.modulesUnit}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenTutor}
          className="lg-btn-accent h-8 rounded-full px-4 text-xs"
        >
          <Sparkles className="relative z-10 size-3.5" />
          <span className="relative z-10">{ov.askAi}</span>
        </button>
      </div>

      {/* 4 Live KPI Liquid Glass Cards */}
      <div
        data-tutor-target="overview-kpis"
        className="grid grid-cols-1 gap-4 rounded-3xl sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="qyzyl-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-white/55">
            <span>{ov.massLabel}</span>
            <Weight className="size-4 text-[#FF682D]" />
          </div>
          <div className="mt-2.5 text-xl font-bold text-[#fff5f2]">
            {ev ? `${ev.massTonnes} ${ov.unitT}` : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-white/50">
            {context.hasBase
              ? `${context.totalModules} ${ov.modulesUnit}`
              : ov.noBase}
          </div>
        </div>

        <div className="qyzyl-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-white/55">
            <span>{ov.powerLabel}</span>
            <BatteryCharging className="size-4 text-emerald-400" />
          </div>
          <div
            className={`mt-2.5 text-xl font-bold ${
              !ev
                ? 'text-white/60'
                : ev.netKW >= 0
                  ? 'text-emerald-300'
                  : 'text-rose-300'
            }`}
          >
            {ev ? `${ev.netKW >= 0 ? '+' : ''}${ev.netKW} ${ov.unitKW}` : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-white/50">
            {ev
              ? `${ov.genShort} ${ev.generationKW} / ${ov.loadShort} ${ev.loadKW} ${ov.unitKW} · ${ev.totalBattKWh} ${ov.unitKWh}`
              : ov.noBase}
          </div>
        </div>

        <div className="qyzyl-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-white/55">
            <span>{ov.radLabel}</span>
            <Radiation className="size-4 text-amber-400" />
          </div>
          <div
            className={`mt-2.5 text-xl font-bold ${
              dailyRadMSv == null
                ? 'text-white/60'
                : dailyRadMSv <= 0.4
                  ? 'text-emerald-300'
                  : dailyRadMSv <= 0.75
                    ? 'text-amber-300'
                    : 'text-rose-300'
            }`}
          >
            {dailyRadMSv != null ? `${dailyRadMSv} ${ov.unitMSvDay}` : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-white/50">
            {context.hasBase
              ? `${ov.sheltersShort}: ${shelterSeats}/${context.crew} ${ov.crewUnit}`
              : ov.noBase}
          </div>
        </div>

        <div className="qyzyl-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-white/55">
            <span>{ov.survLabel}</span>
            <ShieldCheck className="size-4 text-[#FF682D]" />
          </div>
          <div
            className={`mt-2.5 text-xl font-bold ${
              !ev
                ? 'text-white/60'
                : ev.survivalScore >= 85
                  ? 'text-emerald-300'
                  : ev.survivalScore >= 60
                    ? 'text-amber-300'
                    : 'text-rose-300'
            }`}
          >
            {ev ? `${ev.survivalScore}%` : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-white/50">
            {ev
              ? `${context.crew} ${ov.crewUnit} · ${context.durationH} ${
                  locale === 'en' ? 'h' : locale === 'kk' ? 'сағ' : 'ч'
                }`
              : ov.noBase}
          </div>
        </div>
      </div>

      {/* Main Split: 3D Base Preview + Smart Recommendations */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.95fr)]">
        <section
          data-tutor-target="overview-3d"
          className="qyzyl-glass-card flex flex-col rounded-3xl p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#fff5f2]">{ov.previewTitle}</h2>
              <p className="text-xs text-white/50">{ov.previewSub}</p>
            </div>
          </div>

          <div className="relative h-[320px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#08090e]/85">
            {context.hasBase ? (
              <CanvasErrorBoundary>
                <MarsPreviewCanvas savedBase={context.savedBase} />
              </CanvasErrorBoundary>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                <div className="mb-3 grid size-14 place-items-center rounded-2xl border border-[#FF682D]/35 bg-[#FF682D]/14 text-[#FF682D] shadow-[0_0_26px_rgba(255,104,45,0.28)]">
                  <Box className="size-7" />
                </div>
                <h3 className="text-base font-bold text-[#fff5f2]">{ov.emptyTitle}</h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-white/55">
                  {context.activeMission
                    ? ov.emptyMissionDesc(context.activeMission.code)
                    : ov.emptyDesc}
                </p>
                {context.activeMission ? (
                  <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('ares')}
                      className="lg-btn-accent h-10 rounded-full px-5 text-xs"
                    >
                      <Box className="relative z-10 size-4" />
                      <span className="relative z-10">{ov.openDesigner}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenTutor}
                      className="lg-btn h-10 rounded-full px-4 text-xs"
                    >
                      <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
                      <span className="relative z-10">{ov.askHint}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('optimization')}
                    className="lg-btn-accent mt-4 h-10 rounded-full px-5 text-sm"
                  >
                    <Sparkles className="relative z-10 size-4" />
                    <span className="relative z-10">{ov.buildWithAi}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Smart Real-Time Recommendations */}
        <section className="qyzyl-glass-card flex flex-col justify-between rounded-3xl p-5">
          <div>
            <h2 className="text-sm font-bold text-[#fff5f2]">{ov.insightsTitle}</h2>
            <p className="mt-0.5 text-xs text-white/50">{ov.insightsSub}</p>

            <div className="mt-4 space-y-2.5">
              {recommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border p-3.5 ${
                    rec.level === 'critical'
                      ? 'border-rose-400/30 bg-rose-500/[0.09]'
                      : rec.level === 'warn'
                        ? 'border-amber-400/30 bg-amber-500/[0.08]'
                        : 'border-emerald-400/30 bg-emerald-500/[0.08]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {rec.level === 'good' ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle
                        className={`mt-0.5 size-4 shrink-0 ${
                          rec.level === 'critical' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#fff5f2]">{rec.title}</div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-white/65">
                        {rec.detail}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-white/8 pt-4">
            <button
              type="button"
              data-tutor-target="overview-open-designer"
              onClick={() => onNavigate('ares')}
              className="lg-btn h-10 w-full rounded-full px-5 text-[13px]"
            >
              <Box className="relative z-10 size-4 text-[#FF682D]" />
              <span className="relative z-10">{ov.openDesigner}</span>
              <ArrowRight className="relative z-10 size-4 text-white/60" />
            </button>
            <button
              type="button"
              data-tutor-target="overview-open-optimizer"
              onClick={() => onNavigate('optimization')}
              className="lg-btn-accent h-10 w-full rounded-full px-5 text-[13px]"
            >
              <Sparkles className="relative z-10 size-4" />
              <span className="relative z-10">{ov.openOptimizer}</span>
              <ArrowRight className="relative z-10 size-4" />
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Split: 24h Energy Balance Chart + Quick Access Modules */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.95fr)]">
        <section
          data-tutor-target="overview-energy-chart"
          className="qyzyl-glass-card rounded-3xl p-5"
        >
          <div className="mb-3">
            <h2 className="text-sm font-bold text-[#fff5f2]">{ov.energyTitle}</h2>
            <p className="mt-0.5 text-xs text-white/50">{ov.energySub}</p>
          </div>
          {context.hasBase && ev ? (
            <div className="relative h-[230px] w-full">
              <canvas ref={energyCanvasRef} />
            </div>
          ) : (
            <div className="flex h-[230px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/20 px-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-white/50">{ov.energyEmpty}</p>
              <button
                type="button"
                onClick={() =>
                  context.activeMission ? onOpenTutor() : onNavigate('optimization')
                }
                className="lg-btn mt-3 h-9 rounded-full px-4 text-xs"
              >
                <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
                <span className="relative z-10">
                  {context.activeMission ? ov.askHint : ov.buildWithAi}
                </span>
              </button>
            </div>
          )}
        </section>

        <section className="qyzyl-glass-card flex flex-col rounded-3xl p-5">
          <h2 className="text-sm font-bold text-[#fff5f2]">{ov.modulesTitle}</h2>
          <p className="mt-0.5 mb-3.5 text-xs text-white/50">{ov.modulesSub}</p>

          <div className="flex flex-1 flex-col gap-2">
            {OTHER_TABS.map((tabId) => (
              <button
                key={tabId}
                type="button"
                onClick={() => onNavigate(tabId)}
                className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-left transition hover:border-[#FF682D]/45 hover:bg-[#FF682D]/10"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-[#FF682D]">
                  {ROUTE_ICONS[tabId]}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#fff5f2]">
                    {t.tabs[tabId].title}
                  </div>
                  <div className="truncate text-[11px] text-white/45">
                    {t.tabs[tabId].subtitle}
                  </div>
                </div>
                <ArrowRight className="size-4 shrink-0 text-white/35 transition-transform group-hover:translate-x-1 group-hover:text-[#FF682D]" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
