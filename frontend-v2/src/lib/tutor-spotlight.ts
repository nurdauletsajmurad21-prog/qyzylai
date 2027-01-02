import type { TutorAction } from './api';
import type { Locale } from './i18n';

/**
 * Lightweight Spotlight Highlighter & Offline Action Detector for QYZYL AI Mentor.
 *
 * Waits smoothly for a target element (`[data-tutor-target="<id>"]`) to mount
 * after a tab switch, scrolls it into center view, applies a pulsing #FF682D
 * glow ring for ~3.4s, and cleans up automatically on timeout, click, or Escape.
 */

const DIRECT_NAV_RE =
  /(?:^|\b)(открой|перейди|переключи|зайди|включи|покажи|подсвети|найди|перенеси|веди|сохрани|проверь|проверить\s+и\s+сохранить|аш|өт|көрсет|ауыс|тап|сақта|open|go to|switch to|take me|show|highlight|find|navigate|save\s+(?:the\s+|my\s+|3d\s+)?(?:base|project))(?:\b|$)/i;
const WHERE_UI_RE = /(?:^|\b)(где|куда|қайда|where)(?:\b|$)/i;
const HOW_UI_ACTION_RE =
  /(?:^|\b)(как|қалай|how\s+to|how\s+do\s+i|how\s+can\s+i)\b.*?(сохран|откры|перейт|переключ|запуст|примен|скач|экспорт|импорт|провер|выбр|наж|включ|постро|стро|проект|собра|добав|постав|размест|сақта|аш|іске\s+қос|жүкте|тексер|таңда|жобала|құрастыр|қос|save|open|run|start|apply|export|import|download|check|select|click|switch|build|design|place|add)/i;

const CHART_HINT_RE =
  /(график|диаграмм|чарт|крив\w*|профил\w*\s+(?:высот|рельеф)|сходимост|парето|важност\w*\s+признак|автономност\w*\s+ресурс|3-?осев|chart|graph|plot|curve|profile|convergence|pareto|feature\s+importance|графиг|диаграмма|сұлба|биіктік\s+профил|рельеф\s+профил)/i;

function detectLocalChartAction(
  q: string,
  direct: boolean,
  L: (ru: string, kk: string, en: string) => string
): TutorAction | null {
  if (!CHART_HINT_RE.test(q)) return null;

  if (/(3-?осев|сводн\w*.*таймлайн|таймлайн.*график|график.*таймлайн|timeline\s*chart|3-axis)/.test(q)) {
    return {
      label: L('Сводный график таймлайна', 'Таймлайн жиынтық графигі', '3-Axis Timeline Chart'),
      tab: 'argus',
      target: 'stress-chart-timeline',
      autoNavigate: direct,
    };
  }
  if (/(профил\w*\s+(?:высот|рельеф)|высот\w*\s+mola|mola\s+профил|elevation\s+profile|terrain\s+profile|рельеф\s+профил|биіктік\s+профил)/.test(q)) {
    return {
      label: L('Профиль высот MOLA', 'MOLA биіктік профилі', 'MOLA Elevation Profile'),
      tab: 'atlas',
      target: 'terrain-profile',
      autoNavigate: direct,
    };
  }
  if (/(сходимост|эволюц|поколен|convergence|жинақталу)/.test(q)) {
    return {
      label: L('График сходимости', 'Жинақталу графигі', 'Convergence Chart'),
      tab: 'optimization',
      target: 'opt-convergence',
      autoNavigate: direct,
    };
  }
  if (/(парето|pareto)/.test(q)) {
    return {
      label: L('График фронта Парето', 'Парето-фронт графигі', 'Pareto Front Chart'),
      tab: 'optimization',
      target: 'opt-pareto',
      autoNavigate: direct,
    };
  }
  if (/(важност\w*\s+признак|feature\s+importance|белгілер\w*\s+маңыз)/.test(q)) {
    return {
      label: L('Важность признаков ML', 'ML белгілер маңыздылығы', 'ML Feature Importance'),
      tab: 'optimization',
      target: 'opt-ml-features',
      autoNavigate: direct,
    };
  }
  if (/(батаре|аккумулятор|заряд|разряд|battery|charge)/.test(q)) {
    return {
      label: L('График заряда батареи', 'Батарея заряды графигі', 'Battery Charge Chart'),
      tab: 'argus',
      target: 'stress-chart-battery',
      autoNavigate: direct,
    };
  }
  if (/(радиац|доз|мзв|radiation|dose|msv)/.test(q)) {
    return {
      label: L('График дозы радиации', 'Радиация дозасы графигі', 'Radiation Dose Chart'),
      tab: 'argus',
      target: 'stress-chart-radiation',
      autoNavigate: direct,
    };
  }
  if (/(ресурс|вод[аыуе]|кислород|о2|o2|пищ|ед[аы]|resource|water|oxygen|food|су\s+мен\s+оттег|оттег)/.test(q)) {
    return {
      label: L('График автономности ресурсов', 'Ресурстар автономдылығы графигі', 'Resource Autonomy Chart'),
      tab: 'argus',
      target: 'stress-chart-resources',
      autoNavigate: direct,
    };
  }
  if (/(выработк\w*\s*(?:vs|против|и)\s*нагрузк|столбчат|выработк\w*\s+нагрузк|generation\s*vs\s*load|power\s+bar|өндіру.*жүктеме)/.test(q)) {
    return {
      label: L('Выработка vs Нагрузка', 'Өндіру vs Жүктеме', 'Generation vs Load'),
      tab: 'argus',
      target: 'stress-chart-power-bar',
      autoNavigate: direct,
    };
  }
  if (/(энергобаланс|баланс\w*\s+энерг|энерги|мощност|генерац|потреблен|выработк|energy|power|қуат)/.test(q)) {
    if (/(обзор|дашборд|главн|24\s*ч|суточ|overview|dashboard|24h|шолу)/.test(q)) {
      return {
        label: L('Энергобаланс за 24 ч', '24 сағ энергобаланс графигі', '24h Energy Balance Chart'),
        tab: 'dashboard',
        target: 'overview-energy-chart',
        autoNavigate: direct,
      };
    }
    return {
      label: L('График энергобаланса', 'Энергобаланс графигі', 'Hourly Energy Balance Chart'),
      tab: 'argus',
      target: 'stress-chart-energy',
      autoNavigate: direct,
    };
  }
  return null;
}

export function detectLocalTutorActions(message: string, locale: Locale): TutorAction[] {
  const q = message.trim().toLowerCase();
  if (!q) return [];
  const direct = DIRECT_NAV_RE.test(q) || WHERE_UI_RE.test(q) || HOW_UI_ACTION_RE.test(q);
  const L = (ru: string, kk: string, en: string) =>
    locale === 'en' ? en : locale === 'kk' ? kk : ru;

  const chartAct = detectLocalChartAction(q, direct, L);
  if (chartAct) return [chartAct];

  const out: TutorAction[] = [];
  if (/(учител|преподавател|ведомост|csv|импорт.*класс|мұғалім|teacher|gradebook)/.test(q)) {
    out.push({
      label: L('Кабинет учителя', 'Мұғалім кабинеті', 'Teacher Dashboard'),
      tab: 'academy',
      mode: 'teacher',
      target: /csv|ведомост/.test(q) ? 'teacher-export-csv' : 'teacher-import',
      autoNavigate: direct,
    });
  } else if (/(сертификат|pdf|экспорт.*отч[её]т|certificate)/.test(q)) {
    out.push({
      label: L('Сертификат и экспорт', 'Сертификат және экспорт', 'Certificate & Export'),
      tab: 'academy',
      mode: 'student',
      target: 'academy-export',
      autoNavigate: direct,
    });
  } else if (/(m-?0?1|первый форпост|алғашқы форпост)/.test(q)) {
    out.push({
      label: L('Миссия M-01', 'M-01 миссиясы', 'Mission M-01'),
      tab: 'academy',
      mission: 'outpost',
      target: 'academy-check-base',
      autoNavigate: direct,
    });
  } else if (/(m-?0?2|солнечн.*вспышк.*мисси|мисси.*вспыш)/.test(q)) {
    out.push({
      label: L('Миссия M-02', 'M-02 миссиясы', 'Mission M-02'),
      tab: 'academy',
      mission: 'flare',
      target: 'academy-check-base',
      autoNavigate: direct,
    });
  } else if (/(m-?0?3|вода из льда|мұздан су)/.test(q)) {
    out.push({
      label: L('Миссия M-03', 'M-03 миссиясы', 'Mission M-03'),
      tab: 'academy',
      mission: 'ice',
      target: 'academy-check-base',
      autoNavigate: direct,
    });
  } else if (/(m-?0?4|трое суток|үш тәулік)/.test(q)) {
    out.push({
      label: L('Миссия M-04', 'M-04 миссиясы', 'Mission M-04'),
      tab: 'academy',
      mission: 'night',
      target: 'academy-check-base',
      autoNavigate: direct,
    });
  } else if (/(m-?0?5|бюджетн.*мисси|бюджеттік)/.test(q)) {
    out.push({
      label: L('Миссия M-05', 'M-05 миссиясы', 'Mission M-05'),
      tab: 'academy',
      mission: 'budget',
      target: 'academy-check-base',
      autoNavigate: direct,
    });
  } else if (/(академи|мисси|квиз|academy|mission|quiz)/.test(q) || (/\bтест/.test(q) && !/стресс/.test(q))) {
    out.push({
      label: L('Открыть Академию', 'Академияны ашу', 'Open Academy'),
      tab: 'academy',
      mode: 'student',
      target: 'academy-missions',
      autoNavigate: direct,
    });
  }

  if (/(примени.*3d|применить.*баз|apply.*3d)/.test(q)) {
    out.push({
      label: L('Применить в 3D-базу', '3D-базаға қолдану', 'Apply to 3D Base'),
      tab: 'optimization',
      target: 'opt-apply-3d',
      autoNavigate: direct,
    });
  } else if (/(ml|суррогат|важность признаков|r2|r²|mae|парето|оптимиз|эволюц|pareto|optimiz)/.test(q)) {
    out.push({
      label: L('Открыть ИИ-оптимизацию', 'AI-оңтайландыруды ашу', 'Open AI Optimization'),
      tab: 'optimization',
      target: /(ml|суррогат|важность|r2|r²|mae)/.test(q)
        ? 'opt-ml-card'
        : /парето|pareto/.test(q)
          ? 'opt-pareto'
          : 'opt-run',
      autoNavigate: direct,
    });
  }

  if (/(стресс|таймлайн|катастроф|симуляц|исправ|stress|timeline|disaster)/.test(q)) {
    out.push({
      label: L('Открыть Стресс-тест', 'Стресс-тестті ашу', 'Open Stress Test'),
      tab: 'argus',
      target: /таймлайн|timeline/.test(q)
        ? 'stress-timeline-btn'
        : /исправ/.test(q)
          ? 'stress-autofix'
          : 'stress-controls',
      autoNavigate: direct,
    });
  }

  if (/(карт|рельеф|mola|площадк|кратер|олимп|jezero|gale|olympus|valles|terrain|landing)/.test(q)) {
    out.push({
      label: L('Анализ рельефа', 'Рельеф талдауы', 'Terrain Analysis'),
      tab: 'atlas',
      target: /(пресет|jezero|gale|olympus|valles|кратер|олимп)/.test(q)
        ? 'terrain-presets'
        : /3d|3д/.test(q)
          ? 'terrain-3d'
          : 'terrain-map',
      autoNavigate: direct,
    });
  }

  if (
    /(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|провер\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|баз\w*\s+(?:сохран|провер)|базаны\s+(?:сақта|тексер)|(?:save|validat\w*)\s+(?:the\s+|my\s+|3d\s+)?base|validate\s+and\s+save)/.test(
      q
    )
  ) {
    out.push({
      label: L('Проверить и сохранить базу', 'Базаны тексеру және сақтау', 'Validate & Save Base'),
      tab: 'ares',
      target: 'habitat-validate-save',
      autoNavigate: direct,
    });
  } else if (
    /(каталог|выбр\w*\s+модул|выбир\w*\s+модул|добав\w*\s+модул|постав\w*\s+модул|список\s+модул|модул\w*\s+(?:каталог|добав|выбр|справа)|модульдер\s+каталог|модуль\s+қос|module\s+catalog|add\s+module|choose\s+module|select\s+module)/.test(
      q
    )
  ) {
    out.push({
      label: L('Каталог модулей', 'Модульдер каталогы', 'Module Catalog'),
      tab: 'ares',
      target: 'habitat-catalog',
      autoNavigate: direct,
    });
  } else if (
    /(конструктор|проектирован|проектиров|3d[-\s]?баз|3d[-\s]?сцен|3д[-\s]?сцен|строит\w*\s+баз|постро\w*\s+баз|собра\w*\s+баз|собира\w*\s+баз|где\s+(?:строит|проектир|собир)|базаны\s+(?:салу|құрастыр|жобала)|жобалау|құрастыру|designer|builder|build\s+(?:a\s+|the\s+|my\s+)?base|design\s+(?:a\s+|the\s+|my\s+)?base)/.test(
      q
    )
  ) {
    out.push({
      label: L('3D-сцена конструктора', 'Конструктор 3D-сахнасы', '3D Designer Canvas'),
      tab: 'ares',
      target: 'habitat-canvas',
      autoNavigate: direct,
    });
  }

  if (
    /(сохран\w*\s+(?:этого\s+|текущ\w*\s+|мо\w*\s+)?проект|проект\w*\s+сохран|жобаны\s+сақта|save\s+(?:the\s+|my\s+)?project)/.test(
      q
    )
  ) {
    out.push({
      label: L('Показать «Сохранить проект»', '«Жобаны сақтау» батырмасы', 'Show Save Project'),
      target: 'save-project',
      autoNavigate: direct,
    });
  } else if (/(обзор|дашборд|главн|overview|dashboard|шолу)/.test(q)) {
    out.push({
      label: L('Открыть Обзор', 'Шолуды ашу', 'Open Overview'),
      tab: 'dashboard',
      target: 'overview-3d',
      autoNavigate: direct,
    });
  }

  return out.slice(0, 3).map((a, idx) => (idx === 0 ? a : { ...a, autoNavigate: false }));
}

let activeEl: HTMLElement | null = null;
let activeTimer: number | null = null;
let activePollTimer: number | null = null;
let activeScrollRefineTimer: number | null = null;
let activeCleanupListener: (() => void) | null = null;

/**
 * Fallback Spotlight chains for conditional elements (e.g., charts that mount only
 * after starting the timeline, running optimization, or building a base).
 */
const TUTOR_TARGET_FALLBACKS: Record<string, string[]> = {
  'stress-chart-timeline': ['stress-timeline-btn', 'stress-empty-cta', 'stress-controls'],
  'stress-chart-power-bar': ['stress-empty-cta', 'stress-controls'],
  'stress-chart-battery': ['stress-empty-cta', 'stress-controls'],
  'stress-chart-energy': ['stress-empty-cta', 'stress-controls'],
  'stress-chart-radiation': ['stress-empty-cta', 'stress-controls'],
  'stress-chart-resources': ['stress-empty-cta', 'stress-controls'],
  'opt-convergence': ['opt-run'],
  'opt-pareto': ['opt-run'],
  'opt-ml-features': ['opt-ml-card'],
};

export function clearTutorSpotlight() {
  if (activePollTimer !== null) {
    window.clearTimeout(activePollTimer);
    activePollTimer = null;
  }
  if (activeScrollRefineTimer !== null) {
    window.clearTimeout(activeScrollRefineTimer);
    activeScrollRefineTimer = null;
  }
  if (activeTimer !== null) {
    window.clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (activeCleanupListener) {
    activeCleanupListener();
    activeCleanupListener = null;
  }
  if (activeEl) {
    activeEl.classList.remove('qyzyl-tutor-spotlight');
    activeEl = null;
  }
}

function scrollElementIntoViewIfNeeded(el: HTMLElement) {
  const isFixedShell = Boolean(el.closest('aside, header'));
  if (isFixedShell) return;

  const rect = el.getBoundingClientRect();
  const alreadyVisible =
    rect.top >= 76 &&
    rect.bottom <= window.innerHeight - 24 &&
    rect.left >= 0 &&
    rect.right <= window.innerWidth;

  if (alreadyVisible) return;

  const mainScroller = el.closest('main');
  if (mainScroller) {
    const mainRect = mainScroller.getBoundingClientRect();
    const targetTop =
      mainScroller.scrollTop +
      (rect.top - mainRect.top) -
      Math.max(24, (mainRect.height - rect.height) / 2);
    mainScroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  } else {
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }
}

export function highlightTutorTarget(
  targetId: string,
  opts: {
    durationMs?: number;
    onFound?: (el: HTMLElement, overlapsRightDrawer: boolean) => void;
  } = {}
) {
  clearTutorSpotlight();
  if (!targetId) return;

  const durationMs = opts.durationMs ?? 4500;
  const selector = `[data-tutor-target="${CSS.escape(targetId)}"]`;
  const fallbacks = TUTOR_TARGET_FALLBACKS[targetId] || [];
  const start = performance.now();

  const applySpotlight = (el: HTMLElement) => {
    activeEl = el;
    const isFixedShell = Boolean(el.closest('aside, header'));

    scrollElementIntoViewIfNeeded(el);
    // Re-check once after charts / 3D canvases finish initial layout height
    activeScrollRefineTimer = window.setTimeout(() => {
      if (activeEl === el) scrollElementIntoViewIfNeeded(el);
    }, 320);

    // Check if the element sits underneath the 410px right-side AI drawer
    const rect = el.getBoundingClientRect();
    const overlapsRightDrawer = !isFixedShell && rect.right > window.innerWidth - 380;
    opts.onFound?.(el, overlapsRightDrawer);

    // Re-trigger animation cleanly
    el.classList.remove('qyzyl-tutor-spotlight');
    void el.offsetWidth;
    el.classList.add('qyzyl-tutor-spotlight');

    const dismiss = () => clearTutorSpotlight();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    el.addEventListener('pointerdown', dismiss, { once: true });
    window.addEventListener('keydown', onKey);
    activeCleanupListener = () => {
      el.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', onKey);
    };

    activeTimer = window.setTimeout(dismiss, durationMs);
  };

  const tryLocate = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      applySpotlight(el);
      return;
    }

    const elapsed = performance.now() - start;
    // Wait up to 550ms for primary target after tab switch, then fall back cleanly
    if (elapsed < 550) {
      activePollTimer = window.setTimeout(tryLocate, 50);
      return;
    }

    for (const fbId of fallbacks) {
      const fbEl = document.querySelector<HTMLElement>(
        `[data-tutor-target="${CSS.escape(fbId)}"]`
      );
      if (fbEl) {
        applySpotlight(fbEl);
        return;
      }
    }

    if (elapsed < 1100) {
      activePollTimer = window.setTimeout(tryLocate, 70);
    }
  };

  // Start after a short frame so tab transition commits first
  activePollTimer = window.setTimeout(tryLocate, 60);
}
