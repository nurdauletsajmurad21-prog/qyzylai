import { useCallback, useEffect, useState } from 'react';
import { checkBackendHealth, type TutorAction } from '@/lib/api';
import { COPY, loadLocale, saveLocale, type Locale, type RouteId } from '@/lib/i18n';
import {
  buildLiveContext,
  readProjectState,
  writeProjectState,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import { highlightTutorTarget } from '@/lib/tutor-spotlight';
import { AcademyView } from '@/components/AcademyView';
import { AiOptimizerView } from '@/components/AiOptimizerView';
import { AiTutorDrawer } from '@/components/AiTutorDrawer';
import { HabitatView } from '@/components/HabitatView';
import { OverviewShell } from '@/components/OverviewShell';
import { Sidebar } from '@/components/Sidebar';
import { StressTestView } from '@/components/StressTestView';
import { TerrainView } from '@/components/TerrainView';
import { Topbar } from '@/components/Topbar';
import marsTopRightUrl from '@legacy-assets/mars-top-right.jpg';

const VALID_ROUTES = new Set<RouteId>([
  'dashboard',
  'academy',
  'atlas',
  'ares',
  'argus',
  'optimization',
]);

function readHashRoute(): RouteId {
  const raw = window.location.hash.replace(/^#/, '');
  const mapped = raw === 'stress' ? 'argus' : raw;
  return VALID_ROUTES.has(mapped as RouteId) ? (mapped as RouteId) : 'dashboard';
}

export function App() {
  const [locale, setLocale] = useState<Locale>(() => loadLocale());
  const [route, setRoute] = useState<RouteId>(() => readHashRoute());
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [tutorLive, setTutorLive] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [context, setContext] = useState<TutorContextSnapshot>(() =>
    buildLiveContext(loadLocale(), readHashRoute())
  );

  const refreshContext = useCallback(
    (loc: Locale = locale, tab: RouteId = route) => {
      setContext(buildLiveContext(loc, tab));
    },
    [locale, route]
  );

  const syncHealth = useCallback(async () => {
    const health = await checkBackendHealth();
    const online = Boolean(health && health.status === 'ok');
    setApiOnline(online);
    setTutorLive(Boolean(health && health.tutor_live));
  }, []);

  useEffect(() => {
    saveLocale(locale);
    refreshContext(locale, route);
  }, [locale, route, refreshContext]);

  useEffect(() => {
    void syncHealth();
    const onFocus = () => {
      void syncHealth();
      refreshContext();
    };
    const onHashChange = () => setRoute(readHashRoute());
    const onStorage = () => refreshContext();
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [syncHealth, refreshContext]);

  const navigate = (next: RouteId) => {
    setRoute(next);
    if (window.location.hash !== `#${next}`) {
      window.location.hash = next;
    }
    refreshContext(locale, next);
  };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  const handleTutorAction = useCallback(
    (action: TutorAction, isAuto: boolean) => {
      if (action.tab && VALID_ROUTES.has(action.tab)) {
        setRoute(action.tab);
        if (window.location.hash !== `#${action.tab}`) {
          window.location.hash = action.tab;
        }
        refreshContext(locale, action.tab);
      }

      if (action.mode || action.mission) {
        // Dispatch after tick so AcademyView mounts if tab just switched
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('qyzyl:tutor-academy', {
              detail: { mode: action.mode, mission: action.mission },
            })
          );
        }, 60);
      }

      const prefix =
        locale === 'en'
          ? 'QYZYL AI → '
          : locale === 'kk'
            ? 'QYZYL AI → '
            : 'QYZYL AI → ';
      showToast(`${prefix}${action.label}`);

      if (action.target) {
        highlightTutorTarget(action.target, {
          durationMs: 4500,
          onFound: (_el, overlapsRightDrawer) => {
            // Keep the chat drawer open if the highlighted element is already clearly visible;
            // only close the drawer when the element sits underneath it on the right side.
            if (overlapsRightDrawer) {
              setTutorOpen(false);
            }
          },
        });
      } else if (isAuto) {
        setTutorOpen(false);
      }
    },
    [locale, refreshContext, showToast]
  );

  const handleSave = () => {
    const proj = readProjectState();
    writeProjectState(proj);
    showToast(COPY[locale].savedToast);
  };

  return (
    <div className="qyzyl-mars-backdrop relative flex h-dvh w-screen overflow-hidden text-[#f4ece8]">
        {/* Top-right volumetric 3D Mars globe (real orbital render, blended seamlessly) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -top-[370px] -right-[125px] z-0 size-[780px] opacity-95 mix-blend-screen"
          style={{
            backgroundImage: `url(${marsTopRightUrl})`,
            backgroundPosition: 'center',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
            filter: 'contrast(1.06) saturate(1.12)',
          }}
        />

        {/* Subtle Mars orbital grid */}
        <div className="qyzyl-grid-overlay pointer-events-none absolute inset-0 z-0" />

        {/* Left Floating Glass Sidebar */}
        <div className="relative z-10 h-full shrink-0 py-4 pl-4">
          <Sidebar
            route={route}
            locale={locale}
            onNavigate={navigate}
            onSave={handleSave}
          />
        </div>

        {/* Main Workspace Column */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <Topbar
            route={route}
            locale={locale}
            apiOnline={apiOnline}
            activeMission={context.activeMission}
            onLocaleChange={setLocale}
            onNavigate={navigate}
          />

          <main className="qyzyl-scroll min-h-0 flex-1 overflow-y-auto px-7 pt-5 pb-6">
            <div className="mx-auto max-w-[1440px]">
              {route === 'dashboard' ? (
                <OverviewShell
                  locale={locale}
                  context={context}
                  onNavigate={navigate}
                  onOpenTutor={() => setTutorOpen(true)}
                />
              ) : route === 'academy' ? (
                <AcademyView
                  locale={locale}
                  onNavigate={navigate}
                  onProgressChange={() => refreshContext()}
                  onToast={showToast}
                />
              ) : route === 'atlas' ? (
                <TerrainView
                  locale={locale}
                  context={context}
                  onNavigate={navigate}
                  onSiteChange={() => refreshContext()}
                  onOpenTutor={() => setTutorOpen(true)}
                  onToast={showToast}
                />
              ) : route === 'ares' ? (
                <HabitatView
                  locale={locale}
                  context={context}
                  onNavigate={navigate}
                  onBaseChange={() => refreshContext()}
                  onOpenTutor={() => setTutorOpen(true)}
                  onToast={showToast}
                />
              ) : route === 'argus' ? (
                <StressTestView
                  locale={locale}
                  context={context}
                  onNavigate={navigate}
                  onContextChange={() => refreshContext()}
                  onOpenTutor={() => setTutorOpen(true)}
                  onToast={showToast}
                />
              ) : (
                <AiOptimizerView
                  locale={locale}
                  context={context}
                  onNavigate={navigate}
                  onBackendStatus={(online) => setApiOnline(online)}
                  onContextChange={() => refreshContext()}
                  onOpenTutor={() => setTutorOpen(true)}
                  onBaseApplied={(msg) => {
                    refreshContext();
                    showToast(msg);
                  }}
                />
              )}
            </div>
          </main>
        </div>

        {/* Slide-out QYZYL AI Mentor Drawer */}
        <AiTutorDrawer
          open={tutorOpen}
          locale={locale}
          route={route}
          tutorLive={tutorLive}
          context={context}
          onOpenChange={(next) => {
            if (next) refreshContext(locale, route);
            setTutorOpen(next);
          }}
          onBackendStatus={(online, live) => {
            setApiOnline(online);
            setTutorLive(live);
          }}
          onExecuteAction={handleTutorAction}
        />

        {/* Save toast */}
        {toastMsg && (
          <div
            role="status"
            className="fixed bottom-6 left-1/2 z-[99990] -translate-x-1/2 rounded-full border border-[#FF682D]/45 bg-[#1b1110]/90 px-4 py-2 text-xs font-medium text-[#ffd8c8] shadow-xl backdrop-blur-xl"
          >
            {toastMsg}
          </div>
        )}
      </div>
  );
}

export default App;
