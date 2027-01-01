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
  /(?:^|\b)(открой|перейди|переключи|зайди|включи|покажи|перенеси|веди|аш|өт|көрсет|ауыс|open|go to|switch to|take me|show me|navigate)(?:\b|$)/i;
const QUESTION_ONLY_RE =
  /(?:^|\b)(где|как|зачем|почему|қайда|қалай|неге|where|how|why|what is)(?:\b|$)/i;

export function detectLocalTutorActions(message: string, locale: Locale): TutorAction[] {
  const q = message.trim().toLowerCase();
  if (!q) return [];
  const direct =
    (DIRECT_NAV_RE.test(q) && !QUESTION_ONLY_RE.test(q)) ||
    /^(открой|перейди|переключи|покажи|аш|көрсет|open|go to|switch to|show me)\b/i.test(q);
  const L = (ru: string, kk: string, en: string) =>
    locale === 'en' ? en : locale === 'kk' ? kk : ru;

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
  } else if (/(академи|мисси|квиз|тест|academy|mission|quiz)/.test(q)) {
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
    /(сохран\w*\s+(?:текущ\w*\s+|мо\w*\s+|3d[-\s]?)?баз|провер\w*\s+и\s+сохран|баз\w*\s+сохран|базаны\s+сақта|save\s+(?:the\s+|my\s+|3d\s+)?base|validate\s+and\s+save)/.test(
      q
    )
  ) {
    out.push({
      label: L('Проверить и сохранить базу', 'Базаны тексеру және сақтау', 'Validate & Save Base'),
      tab: 'ares',
      target: 'habitat-validate-save',
      autoNavigate: direct,
    });
  } else if (/(конструктор|3d-баз|каталог|designer|builder)/.test(q)) {
    out.push({
      label: L('Открыть Конструктор', 'Конструкторды ашу', 'Open 3D Designer'),
      tab: 'ares',
      target: /сохран|провер/.test(q)
        ? 'habitat-validate-save'
        : /каталог|модул/.test(q)
          ? 'habitat-catalog'
          : 'habitat-canvas',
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
let activeCleanupListener: (() => void) | null = null;

export function clearTutorSpotlight() {
  if (activePollTimer !== null) {
    window.clearTimeout(activePollTimer);
    activePollTimer = null;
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

export function highlightTutorTarget(
  targetId: string,
  opts: {
    durationMs?: number;
    onFound?: (el: HTMLElement, overlapsRightDrawer: boolean) => void;
  } = {}
) {
  clearTutorSpotlight();
  if (!targetId) return;

  const durationMs = opts.durationMs ?? 3400;
  const selector = `[data-tutor-target="${CSS.escape(targetId)}"]`;
  const start = performance.now();

  const tryLocate = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) {
      if (performance.now() - start < 1100) {
        activePollTimer = window.setTimeout(tryLocate, 60);
      }
      return;
    }

    activeEl = el;

    // Never scroll fixed shell containers (Sidebar <aside> / Topbar <header>) or elements already visible
    const isFixedShell = Boolean(el.closest('aside, header'));
    const initialRect = el.getBoundingClientRect();
    const alreadyVisible =
      initialRect.top >= 72 &&
      initialRect.bottom <= window.innerHeight - 20 &&
      initialRect.left >= 0 &&
      initialRect.right <= window.innerWidth;

    if (!isFixedShell && !alreadyVisible) {
      const mainScroller = el.closest('main');
      if (mainScroller) {
        const mainRect = mainScroller.getBoundingClientRect();
        const targetTop =
          mainScroller.scrollTop +
          (initialRect.top - mainRect.top) -
          Math.max(24, (mainRect.height - initialRect.height) / 2);
        mainScroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }

    // Check if the element sits underneath the 410px right-side AI drawer
    const rect = el.getBoundingClientRect();
    const overlapsRightDrawer = !isFixedShell && rect.right > window.innerWidth - 420;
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

  // Start after a frame so tab transition commits first
  activePollTimer = window.setTimeout(tryLocate, 50);
}
