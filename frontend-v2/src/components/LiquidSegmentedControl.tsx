import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface LiquidSegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: 'tablist' | 'radiogroup';
  className?: string;
  buttonClassName?: string;
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  role = 'tablist',
  className = '',
  buttonClassName = '',
}: LiquidSegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const [dragPreviewIndex, setDragPreviewIndex] = useState<number | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  // Pure GPU rAF spring physics (mirrors Sidebar.tsx smoothness on the X-axis)
  const phys = useRef({
    x: 3,
    vx: 0,
    targetX: 3,
    width: 44,
    vw: 0,
    targetWidth: 44,
    minX: 3,
    maxX: 90,
    lastTrackWidth: 0,
    dragging: false,
    pointerId: -1,
    downClientX: 0,
    moved: false,
    grabOffsetX: 22,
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
    const opts = optionsRef.current;
    const first = itemRefs.current[0];
    const last = itemRefs.current[opts.length - 1];
    const target = itemRefs.current[idx];
    const p = phys.current;
    if (first && last && target) {
      p.minX = first.offsetLeft;
      p.maxX = last.offsetLeft;
      return { x: target.offsetLeft, w: target.offsetWidth };
    }
    return { x: p.x, w: p.width };
  }, []);

  const findNearestIndex = useCallback((thumbLeftX: number) => {
    const opts = optionsRef.current;
    const center = thumbLeftX + phys.current.width / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < opts.length; i++) {
      const btn = itemRefs.current[i];
      if (!btn) continue;
      const itemCenter = btn.offsetLeft + btn.offsetWidth / 2;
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

      // Exact spring feel from Sidebar.tsx: responsive during drag, silky glide on click/release
      const stiffness = p.dragging ? 540 : 300;
      const damping = p.dragging ? 36 : 27;

      const fx = (p.targetX - p.x) * stiffness - p.vx * damping;
      p.vx += fx * dt;
      p.x += p.vx * dt;

      const fw = (p.targetWidth - p.width) * stiffness - p.vw * damping;
      p.vw += fw * dt;
      p.width += p.vw * dt;

      // Liquid droplet squash & stretch proportional to horizontal velocity
      const speedNorm = Math.min(1, Math.abs(p.vx) / 680);
      const dragSwell = p.dragging ? 0.022 : 0;
      const scaleX = 1 + speedNorm * 0.13 + dragSwell * 1.4;
      const scaleY = 1 + dragSwell - speedNorm * 0.025;

      const lerp = 1 - Math.exp(-14 * dt);
      p.lx += (p.targetLx - p.lx) * lerp;
      p.ly += (p.targetLy - p.ly) * lerp;
      p.hover += (p.targetHover - p.hover) * lerp;

      const el = thumbRef.current;
      if (el) {
        el.style.width = `${Math.max(12, p.width).toFixed(2)}px`;
        el.style.transform = `translate3d(${p.x.toFixed(3)}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
        el.style.setProperty('--gx', `${p.lx.toFixed(2)}%`);
        el.style.setProperty('--gy', `${p.ly.toFixed(2)}%`);
        el.style.setProperty('--gg', p.hover.toFixed(3));
      }

      const posSettled =
        !p.dragging &&
        Math.abs(p.targetX - p.x) < 0.04 &&
        Math.abs(p.vx) < 0.08 &&
        Math.abs(p.targetWidth - p.width) < 0.06 &&
        Math.abs(p.vw) < 0.08;
      const lightSettled =
        Math.abs(p.targetLx - p.lx) < 0.08 &&
        Math.abs(p.targetLy - p.ly) < 0.08 &&
        Math.abs(p.targetHover - p.hover) < 0.008;

      if (posSettled && lightSettled) {
        p.x = p.targetX;
        p.vx = 0;
        p.width = p.targetWidth;
        p.vw = 0;
        if (el) {
          el.style.width = `${p.width.toFixed(2)}px`;
          el.style.transform = `translate3d(${p.x.toFixed(3)}px, 0, 0) scale(1, 1)`;
        }
        p.rafId = 0;
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    p.rafId = requestAnimationFrame(step);
  }, []);

  const labelsKey = options.map((o) => o.label).join('|');

  // Smooth spring glide whenever active option or locale changes
  useEffect(() => {
    const p = phys.current;
    const { x, w } = measureSlot(activeIndex);
    if (!p.initialized) {
      p.initialized = true;
      p.x = x;
      p.targetX = x;
      p.width = w;
      p.targetWidth = w;
      if (trackRef.current) p.lastTrackWidth = trackRef.current.offsetWidth;
      const el = thumbRef.current;
      if (el) {
        el.style.width = `${w}px`;
        el.style.transform = `translate3d(${x}px, 0, 0) scale(1, 1)`;
        el.style.setProperty('--gx', '50%');
        el.style.setProperty('--gy', '18%');
        el.style.setProperty('--gg', '0');
      }
      return;
    }
    if (!p.dragging) {
      p.targetX = x;
      p.targetWidth = w;
      kickLoop();
    }
  }, [activeIndex, labelsKey, measureSlot, kickLoop]);

  // Observe real container width resizes ONCE (never re-subscribe on activeIndex, so spring never snaps!)
  useEffect(() => {
    const track = trackRef.current;
    const handleRealResize = () => {
      const p = phys.current;
      if (!track || p.dragging || !p.initialized) return;
      const nextTrackW = track.offsetWidth;
      if (Math.abs(nextTrackW - p.lastTrackWidth) < 0.5) return;
      p.lastTrackWidth = nextTrackW;
      const { x, w } = measureSlot(activeIndexRef.current);
      p.x = x;
      p.targetX = x;
      p.vx = 0;
      p.width = w;
      p.targetWidth = w;
      p.vw = 0;
      const el = thumbRef.current;
      if (el) {
        el.style.width = `${w}px`;
        el.style.transform = `translate3d(${x}px, 0, 0) scale(1, 1)`;
      }
    };

    let ro: ResizeObserver | null = null;
    if (track && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleRealResize);
      ro.observe(track);
    }
    window.addEventListener('resize', handleRealResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleRealResize);
      if (phys.current.rafId) cancelAnimationFrame(phys.current.rafId);
      phys.current.rafId = 0;
    };
  }, [measureSlot]);

  const updatePointerLight = (clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const thumbLeft = rect.left + phys.current.x;
    const relX = ((clientX - thumbLeft) / Math.max(1, phys.current.width)) * 100;
    const relY = ((clientY - rect.top) / Math.max(1, rect.height)) * 100;
    phys.current.targetLx = Math.max(8, Math.min(92, relX));
    phys.current.targetLy = Math.max(0, Math.min(100, relY));
    phys.current.targetHover = 1;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    measureSlot(activeIndex);

    const rect = track.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const p = phys.current;
    p.pointerId = e.pointerId;
    p.downClientX = e.clientX;
    p.moved = false;

    const insideThumb = localX >= p.x && localX <= p.x + p.width;
    p.grabOffsetX = insideThumb ? localX - p.x : p.width / 2;

    updatePointerLight(e.clientX, e.clientY);
    kickLoop();
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const p = phys.current;

    updatePointerLight(e.clientX, e.clientY);

    if (p.pointerId === e.pointerId) {
      if (!p.moved && Math.abs(e.clientX - p.downClientX) >= 4) {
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
        const localX = e.clientX - rect.left - p.grabOffsetX;
        const clamped = Math.max(p.minX, Math.min(p.maxX, localX));
        p.targetX = clamped;

        const nearestIdx = findNearestIndex(clamped);
        const nearestBtn = itemRefs.current[nearestIdx];
        if (nearestBtn) {
          p.targetWidth = nearestBtn.offsetWidth;
        }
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
        if (track.hasPointerCapture(e.pointerId)) {
          track.releasePointerCapture(e.pointerId);
        }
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
      const snappedIdx = cancelled ? activeIndex : findNearestIndex(p.targetX);
      const { x, w } = measureSlot(snappedIdx);
      p.targetX = x;
      p.targetWidth = w;
      kickLoop();
      const nextVal = optionsRef.current[snappedIdx]?.value;
      if (!cancelled && nextVal !== undefined && nextVal !== value) {
        onChange(nextVal);
      }
      queueMicrotask(() => {
        p.moved = false;
      });
    } else {
      p.moved = false;
    }
  };

  const handlePointerLeave = () => {
    const p = phys.current;
    if (p.dragging) return;
    p.targetHover = 0;
    p.targetLx = 50;
    p.targetLy = 18;
    kickLoop();
  };

  const visualActiveIndex = dragPreviewIndex ?? activeIndex;
  const itemRole = role === 'radiogroup' ? 'radio' : 'tab';

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onPointerLeave={handlePointerLeave}
      style={{
        touchAction: 'none',
        ['--pill-cols' as string]: options.length,
      }}
      className={`lg-pill-track select-none ${className}`}
    >
      <span
        ref={thumbRef}
        key="segmented-active-capsule"
        aria-hidden="true"
        className="lg-pill-thumb will-change-transform"
        style={{
          left: 0,
          transition: 'none',
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            opacity: 'calc(0.22 + var(--gg, 0) * 0.55)',
            background:
              'radial-gradient(100px circle at var(--gx, 50%) var(--gy, 18%), rgba(255, 255, 255, 0.16), rgba(255, 104, 45, 0.10) 48%, transparent 74%)',
          }}
        />
      </span>

      {options.map((opt, idx) => {
        const active = visualActiveIndex === idx;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role={itemRole}
            aria-checked={itemRole === 'radio' ? opt.value === value : undefined}
            aria-selected={itemRole === 'tab' ? opt.value === value : undefined}
            onClick={() => {
              if (phys.current.moved) return;
              onChange(opt.value);
            }}
            className={`relative z-10 flex cursor-pointer items-center justify-center rounded-full whitespace-nowrap transition-colors duration-200 outline-none ${
              active ? 'text-[#fff6f2]' : 'text-white/58 hover:text-white/90'
            } ${buttonClassName}`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
