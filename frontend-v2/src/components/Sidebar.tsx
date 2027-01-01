import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  Activity,
  Box,
  Compass,
  GraduationCap,
  LayoutDashboard,
  Save,
  Sparkles,
} from 'lucide-react';
import { COPY, type Locale, type RouteId } from '@/lib/i18n';
import logoUrl from '@legacy-assets/qyzyl-logo.png';
import marsTopRightUrl from '@legacy-assets/mars-top-right.jpg';

export const ROUTE_ICONS: Record<RouteId, ReactNode> = {
  dashboard: <LayoutDashboard className="size-4" />,
  academy: <GraduationCap className="size-4" />,
  atlas: <Compass className="size-4" />,
  ares: <Box className="size-4" />,
  argus: <Activity className="size-4" />,
  optimization: <Sparkles className="size-4" />,
};

const ROUTE_ORDER: RouteId[] = [
  'dashboard',
  'academy',
  'atlas',
  'ares',
  'argus',
  'optimization',
];

const FALLBACK_HEIGHT = 40;
const FALLBACK_STRIDE = 44;

interface SidebarProps {
  route: RouteId;
  locale: Locale;
  onNavigate: (route: RouteId) => void;
  onSave: () => void;
}

export function Sidebar({ route, locale, onNavigate, onSave }: SidebarProps) {
  const t = COPY[locale];
  const activeIndex = Math.max(0, ROUTE_ORDER.indexOf(route));
  const [dragPreviewIndex, setDragPreviewIndex] = useState<number | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const capsuleRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Pure GPU rAF spring physics driven by exact measured DOM offsets (pixel-perfect at any locale/zoom)
  const phys = useRef({
    y: 6 + activeIndex * FALLBACK_STRIDE,
    vy: 0,
    targetY: 6 + activeIndex * FALLBACK_STRIDE,
    itemHeight: FALLBACK_HEIGHT,
    minY: 6,
    maxY: 6 + (ROUTE_ORDER.length - 1) * FALLBACK_STRIDE,
    dragging: false,
    pointerId: -1,
    downClientY: 0,
    moved: false,
    grabOffsetY: FALLBACK_HEIGHT / 2,
    lx: 50,
    ly: 18,
    targetLx: 50,
    targetLy: 18,
    hover: 0,
    targetHover: 0,
    rafId: 0,
    lastTs: 0,
    lastPreview: -1,
    initialized: false,
  });

  const measureSlot = useCallback((idx: number) => {
    const first = itemRefs.current[0];
    const last = itemRefs.current[ROUTE_ORDER.length - 1];
    const target = itemRefs.current[idx];
    const p = phys.current;
    if (first && last && target) {
      p.minY = first.offsetTop;
      p.maxY = last.offsetTop;
      p.itemHeight = target.offsetHeight || FALLBACK_HEIGHT;
      return target.offsetTop;
    }
    return 6 + idx * FALLBACK_STRIDE;
  }, []);

  const findNearestIndex = useCallback((capsuleTopY: number) => {
    const center = capsuleTopY + phys.current.itemHeight / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < ROUTE_ORDER.length; i++) {
      const btn = itemRefs.current[i];
      const itemCenter = btn
        ? btn.offsetTop + btn.offsetHeight / 2
        : 6 + i * FALLBACK_STRIDE + FALLBACK_HEIGHT / 2;
      const d = Math.abs(center - itemCenter);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, []);

  const kickLoop = useCallback(() => {
    const p = phys.current;
    if (p.rafId) return;
    p.lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - p.lastTs) / 1000));
      p.lastTs = now;

      const stiffness = p.dragging ? 540 : 320;
      const damping = p.dragging ? 38 : 30;
      const force = (p.targetY - p.y) * stiffness - p.vy * damping;
      p.vy += force * dt;
      p.y += p.vy * dt;

      const speedNorm = Math.min(1, Math.abs(p.vy) / 900);
      const dragSwell = p.dragging ? 0.018 : 0;
      const scaleY = 1 + speedNorm * 0.13 + dragSwell * 1.4;
      const scaleX = 1 + dragSwell - speedNorm * 0.015;

      const lerp = 1 - Math.exp(-14 * dt);
      p.lx += (p.targetLx - p.lx) * lerp;
      p.ly += (p.targetLy - p.ly) * lerp;
      p.hover += (p.targetHover - p.hover) * lerp;

      const el = capsuleRef.current;
      if (el) {
        el.style.height = `${p.itemHeight}px`;
        el.style.transform = `translate3d(0, ${p.y.toFixed(3)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
        el.style.setProperty('--gx', `${p.lx.toFixed(2)}%`);
        el.style.setProperty('--gy', `${p.ly.toFixed(2)}%`);
        el.style.setProperty('--gg', p.hover.toFixed(3));
      }

      const posSettled = !p.dragging && Math.abs(p.targetY - p.y) < 0.04 && Math.abs(p.vy) < 0.08;
      const lightSettled =
        Math.abs(p.targetLx - p.lx) < 0.08 &&
        Math.abs(p.targetLy - p.ly) < 0.08 &&
        Math.abs(p.targetHover - p.hover) < 0.008;

      if (posSettled && lightSettled) {
        p.y = p.targetY;
        p.vy = 0;
        if (el) {
          el.style.transform = `translate3d(0, ${p.y.toFixed(3)}px, 0) scale(1, 1)`;
        }
        p.rafId = 0;
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    p.rafId = requestAnimationFrame(step);
  }, []);

  // Keep capsule locked pixel-for-pixel to active button on route or locale change
  useEffect(() => {
    const p = phys.current;
    const measuredY = measureSlot(activeIndex);
    if (!p.initialized) {
      p.initialized = true;
      p.y = measuredY;
      p.targetY = measuredY;
      const el = capsuleRef.current;
      if (el) {
        el.style.height = `${p.itemHeight}px`;
        el.style.transform = `translate3d(0, ${measuredY}px, 0) scale(1, 1)`;
        el.style.setProperty('--gx', '50%');
        el.style.setProperty('--gy', '18%');
        el.style.setProperty('--gg', '0');
      }
      return;
    }
    if (!p.dragging) {
      p.targetY = measuredY;
      kickLoop();
    }
  }, [activeIndex, locale, measureSlot, kickLoop]);

  useEffect(() => {
    const onResize = () => {
      const p = phys.current;
      if (p.dragging) return;
      const measuredY = measureSlot(activeIndex);
      p.y = measuredY;
      p.targetY = measuredY;
      const el = capsuleRef.current;
      if (el) {
        el.style.height = `${p.itemHeight}px`;
        el.style.transform = `translate3d(0, ${measuredY}px, 0) scale(1, 1)`;
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (phys.current.rafId) cancelAnimationFrame(phys.current.rafId);
      phys.current.rafId = 0;
    };
  }, [activeIndex, measureSlot]);

  const updatePointerLight = (clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const capsuleTop = rect.top + phys.current.y;
    const relY = ((clientY - capsuleTop) / Math.max(1, phys.current.itemHeight)) * 100;
    phys.current.targetLx = Math.max(8, Math.min(92, relX));
    phys.current.targetLy = Math.max(0, Math.min(100, relY));
    phys.current.targetHover = 1;
  };

  const handleTrackPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    measureSlot(activeIndex);

    const rect = track.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const p = phys.current;
    p.pointerId = e.pointerId;
    p.downClientY = e.clientY;
    p.moved = false;

    const insideCapsule = localY >= p.y && localY <= p.y + p.itemHeight;
    p.grabOffsetY = insideCapsule ? localY - p.y : p.itemHeight / 2;

    updatePointerLight(e.clientX, e.clientY);
    kickLoop();
  };

  const handleTrackPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const p = phys.current;

    updatePointerLight(e.clientX, e.clientY);

    if (p.pointerId === e.pointerId) {
      if (!p.moved && Math.abs(e.clientY - p.downClientY) >= 5) {
        p.moved = true;
        p.dragging = true;
        try {
          track.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unavailable
        }
      }

      if (p.dragging) {
        const rect = track.getBoundingClientRect();
        const localY = e.clientY - rect.top - p.grabOffsetY;
        const clamped = Math.max(p.minY, Math.min(p.maxY, localY));
        p.targetY = clamped;

        const nearestIdx = findNearestIndex(clamped);
        if (nearestIdx !== p.lastPreview) {
          p.lastPreview = nearestIdx;
          setDragPreviewIndex(nearestIdx);
        }
      }
    }

    kickLoop();
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const p = phys.current;
    if (p.pointerId !== e.pointerId) return;
    const track = trackRef.current;
    if (track) {
      try {
        if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const wasDragging = p.dragging;
    p.pointerId = -1;
    p.dragging = false;
    p.lastPreview = -1;
    setDragPreviewIndex(null);

    if (wasDragging) {
      const snappedIdx = cancelled ? activeIndex : findNearestIndex(p.targetY);
      p.targetY = measureSlot(snappedIdx);
      kickLoop();
      if (!cancelled && ROUTE_ORDER[snappedIdx] !== route) {
        onNavigate(ROUTE_ORDER[snappedIdx]);
      }
      queueMicrotask(() => {
        p.moved = false;
      });
    } else {
      p.moved = false;
    }
  };

  const handleTrackPointerLeave = () => {
    const p = phys.current;
    if (p.dragging) return;
    p.targetHover = 0;
    p.targetLx = 50;
    p.targetLy = 18;
    kickLoop();
  };

  const visualActiveIndex = dragPreviewIndex ?? activeIndex;

  return (
    <aside className="qyzyl-glass-card relative flex h-full w-[252px] shrink-0 flex-col overflow-hidden rounded-3xl px-5 py-5">
      {/* Bottom-left volumetric Mars planet peeking behind the sidebar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[175px] -left-[95px] z-0 size-[430px] rotate-[212deg] opacity-92 mix-blend-screen"
        style={{
          backgroundImage: `url(${marsTopRightUrl})`,
          backgroundPosition: 'center',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
          filter: 'contrast(1.06) saturate(1.12)',
          WebkitMaskImage: 'radial-gradient(circle at center, #000 52%, transparent 74%)',
          maskImage: 'radial-gradient(circle at center, #000 52%, transparent 74%)',
        }}
      />

      <button
        type="button"
        onClick={() => onNavigate('dashboard')}
        aria-label="QYZYL AI"
        className="relative z-10 -mx-5 -mt-5 mb-3 block cursor-pointer border-0 bg-transparent p-0 text-left outline-none"
      >
        <img
          src={logoUrl}
          alt="QYZYL"
          className="block h-auto w-full object-contain"
        />
      </button>

      <nav aria-label="Main navigation" className="relative z-10 flex-1 overflow-visible">
        <div
          ref={trackRef}
          role="tablist"
          aria-orientation="vertical"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          onPointerLeave={handleTrackPointerLeave}
          style={{ touchAction: 'none' }}
          className="relative isolate flex w-full flex-col items-stretch gap-1 rounded-[26px] border border-white/[0.08] bg-white/[0.025] px-2 py-1.5 select-none"
        >
          {/* Single persistent GPU-accelerated Apple Liquid Glass capsule locked to exact button offsetTop */}
          <span
            ref={capsuleRef}
            key="sidebar-active-capsule"
            aria-hidden
            className="qyzyl-glass-capsule pointer-events-none absolute top-0 right-2 left-2 z-10 h-10 rounded-full will-change-transform"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                opacity: 'calc(0.22 + var(--gg, 0) * 0.55)',
                background:
                  'radial-gradient(115px circle at var(--gx, 50%) var(--gy, 18%), rgba(255, 255, 255, 0.16), rgba(255, 104, 45, 0.10) 48%, transparent 74%)',
              }}
            />
          </span>

          {ROUTE_ORDER.map((id, idx) => {
            const active = visualActiveIndex === idx;
            return (
              <button
                key={id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={route === id}
                aria-label={t.tabs[id].label}
                onClick={() => {
                  if (phys.current.moved) return;
                  onNavigate(id);
                }}
                className={`group relative z-20 flex h-10 w-full cursor-pointer items-center justify-start gap-3 rounded-full px-4 text-left text-[13.5px] font-medium whitespace-nowrap transition-[color,background-color] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#FF682D]/60 [&_svg]:shrink-0 ${
                  active
                    ? 'text-[#fff6f2]'
                    : 'text-white/58 hover:bg-white/[0.045] hover:text-white/90'
                }`}
              >
                <span
                  className={`relative z-20 flex shrink-0 transition-colors duration-200 ${
                    active
                      ? 'text-[#FF682D] drop-shadow-[0_0_8px_rgba(255,104,45,0.58)]'
                      : 'text-white/42 group-hover:text-white/82'
                  }`}
                >
                  {ROUTE_ICONS[id]}
                </span>
                <span className="relative z-20 truncate">{t.tabs[id].label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="relative z-10 mt-4 border-t border-white/10 pt-4">
        <button
          type="button"
          data-tutor-target="save-project"
          onClick={onSave}
          className="lg-btn-accent h-10 w-full rounded-full px-4 text-[13.5px]"
        >
          <Save className="relative z-10 size-4" />
          <span className="relative z-10">{t.saveProject}</span>
        </button>
      </div>
    </aside>
  );
}
