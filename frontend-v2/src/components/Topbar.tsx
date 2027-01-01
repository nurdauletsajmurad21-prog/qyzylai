import { GraduationCap } from 'lucide-react';
import { COPY, LOCALE_OPTIONS, type Locale, type RouteId } from '@/lib/i18n';
import type { ActiveMissionInfo } from '@/lib/project-store';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import { ROUTE_ICONS } from './Sidebar';

interface TopbarProps {
  route: RouteId;
  locale: Locale;
  apiOnline: boolean | null;
  activeMission: ActiveMissionInfo | null;
  onLocaleChange: (loc: Locale) => void;
  onNavigate: (route: RouteId) => void;
}

export function Topbar({
  route,
  locale,
  apiOnline,
  activeMission,
  onLocaleChange,
  onNavigate,
}: TopbarProps) {
  const t = COPY[locale];
  const meta = t.tabs[route];
  const apiLabel =
    apiOnline === null ? 'API …' : apiOnline ? t.apiOnline : t.apiOffline;
  const apiDotClass =
    apiOnline === null
      ? 'q-status-dot'
      : apiOnline
        ? 'q-status-dot is-online'
        : 'q-status-dot is-offline';

  return (
    <div className="shrink-0 px-7 pt-4">
      <header className="qyzyl-glass-card mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-4 rounded-3xl px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#FF682D]/35 bg-[#FF682D]/12 text-[#FF682D] shadow-[0_0_18px_rgba(255,104,45,0.22)]">
            {ROUTE_ICONS[route]}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-bold tracking-tight text-[#fff5f2]">
              {meta.title}
            </h1>
            <p className="truncate text-xs text-white/50">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          {activeMission && (
            <button
              type="button"
              onClick={() => onNavigate('academy')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#FF682D]/40 bg-[#FF682D]/12 px-3 py-1 font-mono text-[11px] font-semibold text-[#ffd8c8] transition hover:border-[#FF682D]/70 hover:bg-[#FF682D]/20"
            >
              <GraduationCap className="size-3.5 text-[#FF682D]" />
              <span>{activeMission.code}</span>
            </button>
          )}

          <span
            className={apiDotClass}
            title={apiLabel}
            role="status"
            aria-label={apiLabel}
          />

          {/* Draggable GPU CSS Liquid Glass sliding language switcher (Exo 2 font for uniform uppercase ҚАЗ) */}
          <div data-tutor-target="lang-switcher" className="rounded-full">
            <LiquidSegmentedControl
              role="radiogroup"
              ariaLabel="Language"
              options={LOCALE_OPTIONS}
              value={locale}
              onChange={onLocaleChange}
              className="w-[144px]"
              buttonClassName="h-7 font-sans text-[11.5px] font-bold tracking-wider uppercase"
            />
          </div>
        </div>
      </header>
    </div>
  );
}
