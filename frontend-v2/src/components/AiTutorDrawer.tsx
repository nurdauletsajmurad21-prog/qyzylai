import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUp,
  Atom,
  Box,
  Brain,
  Compass,
  Crosshair,
  GraduationCap,
  Home,
  MapPin,
  PenSquare,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { tutorChatRemote, type TutorAction } from '@/lib/api';
import { COPY, type Locale, type RouteId } from '@/lib/i18n';
import {
  buildLocalOfflineReply,
  buildLiveContext,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import { detectLocalTutorActions } from '@/lib/tutor-spotlight';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  actions?: TutorAction[];
}

interface AiTutorDrawerProps {
  open: boolean;
  locale: Locale;
  route: RouteId;
  tutorLive: boolean;
  context: TutorContextSnapshot;
  onOpenChange: (open: boolean) => void;
  onBackendStatus: (apiOnline: boolean, live: boolean) => void;
  onExecuteAction: (action: TutorAction, isAuto: boolean) => void;
}

type StarterIconId = 'base' | 'boost' | 'physics' | 'terrain' | 'stress' | 'ml' | 'academy';

interface TabStarterPrompt {
  icon: StarterIconId;
  text: string;
}

const TAB_STARTERS: Record<Locale, Record<RouteId, TabStarterPrompt[]>> = {
  ru: {
    dashboard: [
      { icon: 'base', text: 'Разбери мою текущую базу и её слабые места' },
      { icon: 'boost', text: 'Что мне улучшить в первую очередь?' },
      { icon: 'physics', text: 'Оцени энергобаланс и дозу радиации на этой площадке' },
    ],
    academy: [
      { icon: 'academy', text: 'Объясни физику и формулы текущей миссии' },
      { icon: 'boost', text: 'Почему моя база не добирает 100 баллов?' },
      { icon: 'physics', text: 'Помоги понять расчёт для миссии без спойлера теста' },
    ],
    atlas: [
      { icon: 'terrain', text: 'Оцени выбранную точку MOLA для строительства базы' },
      { icon: 'physics', text: 'Как высота MOLA и уклон влияют на радиацию и посадку?' },
      { icon: 'base', text: 'Какие модули особенно важны именно для этой площадки?' },
    ],
    ares: [
      { icon: 'base', text: 'Проверь состав и инфраструктуру моей 3D-базы' },
      { icon: 'boost', text: 'Чего не хватает моей станции для надёжности?' },
      { icon: 'physics', text: 'Как снизить массу базы без потери выживаемости?' },
    ],
    argus: [
      { icon: 'stress', text: 'Разбери причины отказов в последнем стресс-тесте' },
      { icon: 'boost', text: 'Почему проседает батарея или растёт доза радиации?' },
      { icon: 'physics', text: 'Как подготовить базу к двойной катастрофе?' },
    ],
    optimization: [
      { icon: 'ml', text: 'Объясни выбор ИИ на Парето-фронте' },
      { icon: 'physics', text: 'Как работает ML-суррогат и что означают топ-признаки?' },
      { icon: 'base', text: 'Зачем станции добавлена обязательная инфраструктура?' },
    ],
  },
  kk: {
    dashboard: [
      { icon: 'base', text: 'Қазіргі базамды және әлсіз тұстарын талдап бер' },
      { icon: 'boost', text: 'Ең алдымен нені жақсарту керек?' },
      { icon: 'physics', text: 'Осы алаңдағы энергия теңгерімі мен радиацияны бағала' },
    ],
    academy: [
      { icon: 'academy', text: 'Ағымдағы миссияның физикасы мен формулаларын түсіндір' },
      { icon: 'boost', text: 'Неге менің базам 100 балл жинай алмай тұр?' },
      { icon: 'physics', text: 'Тест жауабын айтпай, есептеу логикасын түсіндір' },
    ],
    atlas: [
      { icon: 'terrain', text: 'Таңдалған MOLA нүктесінің базаға жарамдылығын бағала' },
      { icon: 'physics', text: 'MOLA биіктігі мен еңіс радиацияға қалай әсер етеді?' },
      { icon: 'base', text: 'Дәл осы аймаққа қандай модульдер аса қажет?' },
    ],
    ares: [
      { icon: 'base', text: '3D-базамның құрамы мен инфрақұрылымын тексеріп бер' },
      { icon: 'boost', text: 'Станцияның сенімділігі үшін тағы не жетіспейді?' },
      { icon: 'physics', text: 'Қорғанысты жоғалтпай база массасын қалай азайтамын?' },
    ],
    argus: [
      { icon: 'stress', text: 'Соңғы стресс-тесттегі ақаулардың себебін түсіндір' },
      { icon: 'boost', text: 'Неге батарея отырады немесе радиация дозасы өседі?' },
      { icon: 'physics', text: 'Базаны қос апатқа қалай дайындауға болады?' },
    ],
    optimization: [
      { icon: 'ml', text: 'Парето-фронттағы ЖИ таңдауын түсіндір' },
      { icon: 'physics', text: 'ML-суррогат қалай жұмыс істейді және белгілер не білдіреді?' },
      { icon: 'base', text: 'Станцияға міндетті инфрақұрылым не үшін қосылды?' },
    ],
  },
  en: {
    dashboard: [
      { icon: 'base', text: 'Review my current base and its bottlenecks' },
      { icon: 'boost', text: 'What should I improve first?' },
      { icon: 'physics', text: 'Evaluate power balance and radiation at this landing site' },
    ],
    academy: [
      { icon: 'academy', text: 'Explain the physics and formulas for my active mission' },
      { icon: 'boost', text: 'Why is my base not scoring 100/100 yet?' },
      { icon: 'physics', text: 'Guide me through the mission math without spoiling the quiz' },
    ],
    atlas: [
      { icon: 'terrain', text: 'Evaluate this selected MOLA landing site for a habitat' },
      { icon: 'physics', text: 'How do MOLA elevation and slope affect radiation & landing?' },
      { icon: 'base', text: 'Which modules matter most for this terrain?' },
    ],
    ares: [
      { icon: 'base', text: 'Review my 3D base layout and station infrastructure' },
      { icon: 'boost', text: 'What is my station still missing for full resilience?' },
      { icon: 'physics', text: 'How can I reduce base mass without losing safety?' },
    ],
    argus: [
      { icon: 'stress', text: 'Explain the failure causes in my latest stress test' },
      { icon: 'boost', text: 'Why is battery dropping or radiation dose climbing?' },
      { icon: 'physics', text: 'How do I harden the base for a dual emergency?' },
    ],
    optimization: [
      { icon: 'ml', text: 'Explain why AI picked this point on the Pareto front' },
      { icon: 'physics', text: 'How does the ML surrogate work and what do top features mean?' },
      { icon: 'base', text: 'Why was extra station infrastructure added to the 3D layout?' },
    ],
  },
};

function StarIcon({ className = 'size-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.2c.5 5.1 4.7 9.3 9.8 9.8-5.1.5-9.3 4.7-9.8 9.8-.5-5.1-4.7-9.3-9.8-9.8 5.1-.5 9.3-4.7 9.8-9.8z" />
    </svg>
  );
}

function renderInlineMarkdown(line: string) {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#fff5f2]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[11px] text-sky-300"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: Array<{ kind: 'p'; text: string } | { kind: 'ul'; items: string[] }> = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-•*]\s+/.test(line)) {
      const item = line.replace(/^[-•*]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'ul') last.items.push(item);
      else blocks.push({ kind: 'ul', items: [item] });
    } else {
      blocks.push({ kind: 'p', text: line });
    }
  }

  return (
    <div className="space-y-1.5">
      {blocks.map((b, idx) =>
        b.kind === 'ul' ? (
          <ul key={idx} className="list-disc space-y-1 pl-4">
            {b.items.map((item, j) => (
              <li key={j}>{renderInlineMarkdown(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={idx} className="m-0">
            {renderInlineMarkdown(b.text)}
          </p>
        )
      )}
    </div>
  );
}

const STARTER_ICON_MAP: Record<StarterIconId, ReactNode> = {
  base: <Home className="size-4" />,
  boost: <Zap className="size-4" />,
  physics: <Atom className="size-4" />,
  terrain: <Compass className="size-4" />,
  stress: <ShieldAlert className="size-4" />,
  ml: <Brain className="size-4" />,
  academy: <GraduationCap className="size-4" />,
};

export function AiTutorDrawer({
  open,
  locale,
  route,
  tutorLive,
  context,
  onOpenChange,
  onBackendStatus,
  onExecuteAction,
}: AiTutorDrawerProps) {
  const t = COPY[locale].tutor;
  const starters = TAB_STARTERS[locale][route] || TAB_STARTERS[locale].dashboard;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && open) onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const resizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    const maxH = 92;
    const next = Math.min(el.scrollHeight, maxH);
    el.style.height = `${Math.max(22, next)}px`;
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
  };

  const sendQuestion = async (raw: string) => {
    const clean = raw.trim();
    if (!clean || loading) return;

    const freshCtx = buildLiveContext(locale, route);
    const historySnapshot = messages.slice(-8).map(({ role, text }) => ({ role, text }));

    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setDraft('');
    if (inputRef.current) {
      inputRef.current.style.height = '22px';
      inputRef.current.style.overflowY = 'hidden';
    }
    setLoading(true);

    const remote = await tutorChatRemote({
      message: clean,
      history: historySnapshot,
      language: locale,
      context: {
        currentTab: freshCtx.currentTab,
        currentTabTitle: freshCtx.currentTabTitle,
        hasBase: freshCtx.hasBase,
        totalModules: freshCtx.totalModules,
        linksCount: freshCtx.linksCount,
        modules: freshCtx.modules,
        allModules: freshCtx.allModules,
        evaluation: freshCtx.evaluation,
        engineeringIssues: freshCtx.engineeringIssues,
        site: freshCtx.site,
        siteName: freshCtx.siteName,
        siteHeaderLabel: freshCtx.siteHeaderLabel,
        siteId: freshCtx.siteId,
        crew: freshCtx.crew,
        scenario: freshCtx.scenario,
        secondScenario: freshCtx.secondScenario,
        intensity: freshCtx.intensity,
        secondIntensity: freshCtx.secondIntensity,
        durationH: freshCtx.durationH,
        activeMission: freshCtx.activeMission,
        academy: freshCtx.academy,
        lastOptimization: freshCtx.lastOptimization,
        lastStressTest: freshCtx.lastStressTest,
      },
    });

    let reply = '';
    let actions: TutorAction[] = [];
    if (remote && remote.reply) {
      reply = remote.reply;
      actions = Array.isArray(remote.actions) ? remote.actions : [];
      const isLive = remote.mode === 'live';
      onBackendStatus(true, isLive);
      if (!isLive && (remote.error_status || remote.error_detail)) {
        console.warn('[QYZYL Tutor] Offline fallback:', {
          status: remote.error_status ?? null,
          detail: remote.error_detail ?? null,
        });
      }
    } else {
      onBackendStatus(false, false);
      reply = buildLocalOfflineReply(clean, freshCtx, locale);
      actions = detectLocalTutorActions(clean, locale);
    }

    setLoading(false);
    setMessages((prev) => [...prev, { role: 'assistant', text: reply, actions }]);

    const autoAct = actions.find((a) => a.autoNavigate);
    if (autoAct) {
      window.setTimeout(() => {
        onExecuteAction(autoAct, true);
      }, 240);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(draft);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(draft);
    }
  };

  const statusTitle = tutorLive ? t.live : t.offline;
  const modUnit = locale === 'en' ? 'mod' : 'мод.';
  const kwUnit = locale === 'en' ? 'kW' : 'кВт';

  return (
    <>
      {/* Floating circular QYZYL convex Liquid Glass FAB droplet */}
      <div
        className={`fixed right-6 bottom-6 z-[99970] transition-all duration-200 ${
          open ? 'pointer-events-none scale-75 opacity-0' : 'scale-100 opacity-100'
        }`}
      >
        <button
          type="button"
          aria-label={t.fabTitle}
          title={t.fabTitle}
          onClick={() => onOpenChange(true)}
          className="lg-fab rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <StarIcon className="relative z-10 size-6 drop-shadow-[0_0_8px_rgba(255,255,255,0.55)]" />
        </button>
      </div>

      {/* Full-height slide-out right Liquid Glass Drawer */}
      <aside
        aria-label={t.title}
        aria-hidden={!open}
        className={`fixed top-0 right-0 bottom-0 z-[99980] flex h-dvh w-[min(410px,100vw)] flex-col border-l border-white/14 bg-[#0a0b11]/62 shadow-[-24px_0_64px_rgba(0,0,0,0.68)] backdrop-blur-2xl transition-all duration-250 ease-out ${
          open
            ? 'pointer-events-auto translate-x-0 opacity-100'
            : 'pointer-events-none translate-x-full opacity-0'
        }`}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-white/[0.02] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-5 place-items-center text-[#FF682D] drop-shadow-[0_0_8px_rgba(255,104,45,0.65)]">
              <StarIcon className="size-5" />
            </span>
            <span className="text-sm font-bold tracking-wide text-[#fff5f2]">{t.title}</span>
            <span
              className={`q-status-dot ${tutorLive ? 'is-online' : 'is-offline'}`}
              title={statusTitle}
              role="status"
              aria-label={statusTitle}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                inputRef.current?.focus();
              }}
              title={t.clearTitle}
              aria-label={t.clearTitle}
              className="lg-icon-btn rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#FF682D]/60"
            >
              <PenSquare className="relative z-10 size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              title={t.closeTitle}
              aria-label={t.closeTitle}
              className="lg-icon-btn rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#FF682D]/60"
            >
              <X className="relative z-10 size-4" />
            </button>
          </div>
        </div>

        {/* Compact Live Connected Context Badges */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-white/6 bg-black/28 px-3.5 py-2">
          {/* Active Screen Badge */}
          <span
            title={context.currentTabTitle}
            className="inline-flex items-center gap-1 rounded-full border border-[#FF682D]/35 bg-[#FF682D]/12 px-2 py-0.5 text-[10px] font-semibold text-[#ffd8c8]"
          >
            <Sparkles className="size-2.5 text-[#FF682D]" />
            <span>{context.currentTabTitle}</span>
          </span>

          {/* Selected Site / MOLA Badge */}
          <span
            title={`${context.siteHeaderLabel}${context.site.suitabilityPct != null ? ` · ${context.site.suitabilityPct}%` : ''}`}
            className="inline-flex max-w-[195px] items-center gap-1 truncate rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-white/75"
          >
            <MapPin className="size-2.5 shrink-0 text-[#FF682D]" />
            <span className="truncate">{context.siteHeaderLabel}</span>
          </span>

          {/* 3D Base Telemetry Badge */}
          <span
            title={
              context.hasBase && context.evaluation
                ? `${context.totalModules} ${modUnit} · ${context.crew} · ${context.evaluation.massTonnes} t · ${context.evaluation.netKW >= 0 ? '+' : ''}${context.evaluation.netKW} ${kwUnit} · ${context.evaluation.survivalScore}%`
                : t.noBaseChip
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
              context.hasBase && context.evaluation
                ? context.evaluation.netKW >= 0
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-400/30 bg-rose-500/12 text-rose-200'
                : 'border-white/10 bg-white/[0.04] text-white/45'
            }`}
          >
            <Box className="size-2.5 shrink-0" />
            {context.hasBase && context.evaluation ? (
              <span>
                {context.totalModules} {modUnit} · {context.evaluation.survivalScore}%
              </span>
            ) : (
              <span>{t.noBaseChip}</span>
            )}
          </span>

          {/* Last Stress Test Badge */}
          {context.lastStressTest && (
            <span
              title={`${context.lastStressTest.scenarioLabel} (${context.lastStressTest.durationH}h) · ${context.lastStressTest.survivalScore}% · min batt ${context.lastStressTest.minBatteryPct}%`}
              className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-200"
            >
              <Activity className="size-2.5 shrink-0" />
              <span>{context.lastStressTest.survivalScore}%</span>
            </span>
          )}

          {/* ML Surrogate / Optimizer Badge */}
          {context.lastOptimization?.mlMeta?.r2 != null && (
            <span
              title={`ML Surrogate R²=${context.lastOptimization.mlMeta.r2.toFixed(3)}, MAE=±${context.lastOptimization.mlMeta.mae?.toFixed(2)}%`}
              className="inline-flex items-center gap-1 rounded-full border border-purple-400/25 bg-purple-500/10 px-2 py-0.5 font-mono text-[10px] text-purple-200"
            >
              <Brain className="size-2.5 shrink-0" />
              <span>R² {context.lastOptimization.mlMeta.r2.toFixed(2)}</span>
            </span>
          )}

          {/* Active Academy Mission Badge */}
          {context.activeMission?.code && (
            <span
              title={`${context.activeMission.code}${context.activeMission.title ? ` · ${context.activeMission.title}` : ''}`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200"
            >
              <GraduationCap className="size-2.5 shrink-0" />
              <span>{context.activeMission.code}</span>
            </span>
          )}
        </div>

        {/* Messages or Welcome Starter State */}
        <div
          ref={listRef}
          aria-live="polite"
          className={`qyzyl-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto ${
            messages.length === 0 && !loading ? 'justify-center px-5 py-6' : 'p-4'
          }`}
        >
          {messages.length === 0 && !loading ? (
            <div className="flex w-full flex-col items-center text-center">
              <div className="mb-4 grid size-16 place-items-center rounded-full bg-[radial-gradient(circle,rgba(255,104,45,0.25)_0%,rgba(255,104,45,0.04)_65%,transparent_75%)] text-[#FF682D] shadow-[0_0_40px_rgba(255,104,45,0.3)]">
                <StarIcon className="size-9 drop-shadow-[0_0_14px_rgba(255,104,45,0.75)]" />
              </div>
              <h3 className="mb-5 text-[17px] font-bold tracking-tight text-[#fff5f2]">
                {t.emptyTitle}
              </h3>

              <div className="w-full border-t border-white/8">
                {starters.map((item) => (
                  <button
                    key={item.text}
                    type="button"
                    onClick={() => void sendQuestion(item.text)}
                    className="group flex w-full cursor-pointer items-center gap-3 border-b border-white/8 px-2.5 py-3.5 text-left text-[13px] font-medium text-[#e8deda] transition-all hover:bg-[#FF682D]/10 hover:pl-3.5 hover:text-white"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-[#FF682D]/25 bg-[#FF682D]/12 text-[#ff8b5c]">
                      {STARTER_ICON_MAP[item.icon]}
                    </span>
                    <span className="min-w-0 flex-1">{item.text}</span>
                    <span className="text-xs text-white/35 transition-transform group-hover:translate-x-1 group-hover:text-[#FF682D]">
                      →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                      m.role === 'user'
                        ? 'rounded-br-sm bg-gradient-to-br from-[#c84b2a] to-[#eb6336] text-white'
                        : 'rounded-bl-sm border border-white/10 bg-white/[0.06] text-[#ebe2de]'
                    }`}
                  >
                    <MarkdownMessage text={m.text} />
                  </div>
                  {m.role === 'assistant' && m.actions && m.actions.length > 0 && (
                    <div className="mt-2 flex max-w-[92%] flex-wrap gap-1.5">
                      {m.actions.map((act, aIdx) => (
                        <button
                          key={`${act.label}-${aIdx}`}
                          type="button"
                          onClick={() => onExecuteAction(act, false)}
                          className={`${
                            aIdx === 0 ? 'lg-btn-accent' : 'lg-btn'
                          } h-8 rounded-full px-3.5 text-[11.5px]`}
                        >
                          {act.target && !act.tab ? (
                            <Crosshair className="relative z-10 size-3.5" />
                          ) : null}
                          <span className="relative z-10">{act.label}</span>
                          <ArrowRight className="relative z-10 size-3.5" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-white/10 bg-white/[0.06] px-3.5 py-2.5 text-xs text-white/65">
                    <span>{t.thinking}</span>
                    <span className="size-1.5 animate-pulse rounded-full bg-[#FF682D]" />
                    <span className="size-1.5 animate-pulse rounded-full bg-[#FF682D] [animation-delay:150ms]" />
                    <span className="size-1.5 animate-pulse rounded-full bg-[#FF682D] [animation-delay:300ms]" />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom input bar */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-t border-white/8 bg-[#06070b]/80 px-3.5 py-3"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-white/12 bg-[#10121a]/90 py-1.5 pr-1.5 pl-4 transition focus-within:border-[#FF682D]/60 focus-within:shadow-[0_0_0_3px_rgba(255,104,45,0.12)]">
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={1000}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                resizeTextarea(e.target);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t.placeholder}
              className="my-1.5 max-h-[92px] min-h-[22px] flex-1 resize-none overflow-y-hidden border-0 bg-transparent p-0 text-[13px] leading-[22px] text-[#f5eeeb] placeholder:text-white/40 focus:outline-none"
            />
            {(() => {
              const canSend = !loading && Boolean(draft.trim());
              return (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label={t.sendLabel}
                  title={t.sendLabel}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[#FF682D]/70 ${
                    canSend
                      ? 'cursor-pointer border-white/25 bg-gradient-to-b from-[#ff7d47] to-[#FF682D] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_4px_14px_rgba(255,104,45,0.45)] hover:brightness-110 active:scale-95'
                      : 'cursor-not-allowed border-[#FF682D]/30 bg-[#FF682D]/[0.16] text-[#ff9f78]/55'
                  }`}
                >
                  <ArrowUp className="size-4" strokeWidth={2.25} />
                </button>
              );
            })()}
          </div>
        </form>
      </aside>
    </>
  );
}
