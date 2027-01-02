import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import Chart from 'chart.js/auto';
import {
  Box,
  Compass,
  Crosshair,
  Droplets,
  Layers,
  MapPin,
  Maximize2,
  Minus,
  Mountain,
  Plus,
  Radiation,
  RotateCcw,
  Ruler,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { Locale, RouteId } from '@/lib/i18n';
import { fixedRightChartTooltip, hideChartTooltip } from '@/lib/chart-tooltip';
import {
  readProjectState,
  writeProjectState,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import {
  BASEMAP_LAYERS,
  MARS_PRESETS,
  SITE_REFERENCE,
  TERRAIN_UI,
  WMTS_BASE,
  clampLat,
  computeRadiationFromElevation,
  computeSolarPeakW,
  findNearestPresetKey,
  formatMarsDist,
  getMolaGlobalBackdropCanvas,
  getPointAnalysis,
  initMolaDem,
  isAutoOrPresetName,
  makeCustomSiteLabel,
  marsDistanceKm,
  matchExactPreset,
  normalizeLon360,
  sampleTerrainPatch,
  toLeafletLon,
  type BasemapLayerId,
  type MarsPreset,
} from '@/lib/terrain-engine';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import {
  isPresetModelCached,
  PRESET_3D_MODELS,
  Terrain3DViewer,
  type PresetModelKey,
} from './Terrain3DViewer';

interface TerrainViewProps {
  locale: Locale;
  context: TutorContextSnapshot;
  onNavigate: (route: RouteId) => void;
  onSiteChange: () => void;
  onOpenTutor: () => void;
  onToast: (msg: string) => void;
}

interface MeasurePoint {
  id: number;
  lat: number;
  lon: number;
}

// ============================================================================
// Subcomponent 1: Interactive NASA Mars Trek WMTS + Local MOLA DEM Map Canvas
// ============================================================================
interface MarsMapCanvasProps {
  lat: number;
  lon: number;
  layer: BasemapLayerId;
  demReady: boolean;
  measureMode: boolean;
  measurePoints: MeasurePoint[];
  locale: Locale;
  flyRequest: { lat: number; lon: number; zoom: number; seq: number } | null;
  hoveredPreset: PresetModelKey | null;
  onHoverPreset: (key: PresetModelKey | null) => void;
  onPickPoint: (lat: number, lon: number) => void;
  onAddMeasurePoint: (pt: { lat: number; lon: number; snapId?: number }) => void;
}

function MarsMapCanvas({
  lat,
  lon,
  layer,
  demReady,
  measureMode,
  measurePoints,
  locale,
  flyRequest,
  hoveredPreset,
  onHoverPreset,
  onPickPoint,
  onAddMeasurePoint,
}: MarsMapCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<Map<string, HTMLImageElement | 'loading' | 'error'>>(new Map());
  const redrawRef = useRef<() => void>(() => {});

  // Map camera in EPSG:4326 world coordinates (lonL in [-180, 180], lat in [-90, 90])
  const camRef = useRef({
    centerLonL: toLeafletLon(lon),
    centerLat: clampLat(lat),
    zoom: 1.8,
  });
  const [zoomUi, setZoomUi] = useState(2);

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startLonL: 0,
    startLat: 0,
    moved: false,
  });

  // Helper: degrees-per-pixel at fractional zoom z (world width = 512 * 2^z px = 360°)
  const degPerPx = (z: number) => 360 / (512 * Math.pow(2, z));

  const project = useCallback(
    (pLat: number, pLon360: number, width: number, height: number) => {
      const c = camRef.current;
      const dpp = degPerPx(c.zoom);
      const lonL = toLeafletLon(pLon360);
      const x = width / 2 + (lonL - c.centerLonL) / dpp;
      const y = height / 2 - (pLat - c.centerLat) / dpp;
      return { x, y };
    },
    []
  );

  const unproject = useCallback((sx: number, sy: number, width: number, height: number) => {
    const c = camRef.current;
    const dpp = degPerPx(c.zoom);
    const lonL = c.centerLonL + (sx - width / 2) * dpp;
    const pLat = c.centerLat - (sy - height / 2) * dpp;
    return {
      lat: Math.max(-89.9, Math.min(89.9, pLat)),
      lon: normalizeLon360(lonL),
    };
  }, []);

  const clampCamera = useCallback((width: number, height: number) => {
    const c = camRef.current;
    c.zoom = Math.max(0.6, Math.min(6.5, c.zoom));
    const dpp = degPerPx(c.zoom);
    const halfW = (width / 2) * dpp;
    const halfH = (height / 2) * dpp;
    c.centerLonL =
      halfW >= 180 ? 0 : Math.max(-180 + halfW, Math.min(180 - halfW, c.centerLonL));
    c.centerLat =
      halfH >= 90 ? 0 : Math.max(-90 + halfH, Math.min(90 - halfH, c.centerLat));
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, wrap.clientWidth);
    const height = Math.max(1, wrap.clientHeight);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Space background
    ctx.fillStyle = '#07080d';
    ctx.fillRect(0, 0, width, height);

    clampCamera(width, height);
    const c = camRef.current;
    const dpp = degPerPx(c.zoom);
    const worldW = 360 / dpp;
    const worldH = 180 / dpp;
    const worldLeft = width / 2 - (c.centerLonL + 180) / dpp;
    const worldTop = height / 2 - (90 - c.centerLat) / dpp;

    // 1. Instant local NASA PDS MOLA DEM backdrop (looks sharp immediately & works offline!)
    const backdrop = getMolaGlobalBackdropCanvas(layer);
    if (backdrop) {
      ctx.drawImage(backdrop, worldLeft, worldTop, worldW, worldH);
    } else {
      const grad = ctx.createLinearGradient(0, worldTop, 0, worldTop + worldH);
      grad.addColorStop(0, '#3a221c');
      grad.addColorStop(0.5, '#6a3522');
      grad.addColorStop(1, '#2b1815');
      ctx.fillStyle = grad;
      ctx.fillRect(worldLeft, worldTop, worldW, worldH);
    }

    // 2. Progressive NASA Mars Trek WMTS tile pyramid (EPSG:4326, 2^(z+1) cols x 2^z rows)
    // Always preload z=0 base tiles and draw cached ancestor tiles first so zooming NEVER flashes!
    const tileZ = Math.max(0, Math.min(6, Math.round(c.zoom)));
    const cols = Math.pow(2, tileZ + 1);
    const rows = Math.pow(2, tileZ);
    const tileW = worldW / cols;
    const tileH = worldH / rows;

    const minCol = Math.max(0, Math.floor((0 - worldLeft) / tileW));
    const maxCol = Math.min(cols - 1, Math.floor((width - worldLeft) / tileW));
    const minRow = Math.max(0, Math.floor((0 - worldTop) / tileH));
    const maxRow = Math.min(rows - 1, Math.floor((height - worldTop) / tileH));

    const layerId = BASEMAP_LAYERS[layer].id;
    const cache = tileCacheRef.current;

    const requestTile = (z: number, ty: number, tx: number) => {
      const key = `${layer}/${z}/${ty}/${tx}`;
      if (cache.has(key)) return;
      cache.set(key, 'loading');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        cache.set(key, img);
        redrawRef.current();
      };
      img.onerror = () => {
        cache.set(key, 'error');
      };
      img.src = `${WMTS_BASE}/${layerId}/1.0.0/default/default028mm/${z}/${ty}/${tx}.jpg`;
    };

    // Always ensure z=0 (2 tiles covering entire planet) is cached as an instant crisp fallback layer
    for (let bx = 0; bx < 2; bx++) {
      const bKey = `${layer}/0/0/${bx}`;
      const bEntry = cache.get(bKey);
      if (bEntry && bEntry !== 'loading' && bEntry !== 'error') {
        ctx.drawImage(bEntry, worldLeft + bx * (worldW / 2), worldTop, worldW / 2 + 0.6, worldH + 0.6);
      } else {
        requestTile(0, 0, bx);
      }
    }

    // Draw target zoom tiles; if a target tile is still loading, crop its sharpest cached parent tile!
    for (let ty = minRow; ty <= maxRow; ty++) {
      for (let tx = minCol; tx <= maxCol; tx++) {
        const key = `${layer}/${tileZ}/${ty}/${tx}`;
        const entry = cache.get(key);
        const dx = worldLeft + tx * tileW;
        const dy = worldTop + ty * tileH;
        if (entry && entry !== 'loading' && entry !== 'error') {
          ctx.drawImage(entry, dx, dy, tileW + 0.6, tileH + 0.6);
        } else {
          // Find nearest loaded parent tile in z = tileZ-1 .. 1 for seamless non-flashing zoom
          for (let pz = tileZ - 1; pz >= 1; pz--) {
            const scale = Math.pow(2, tileZ - pz);
            const ptx = Math.floor(tx / scale);
            const pty = Math.floor(ty / scale);
            const pEntry = cache.get(`${layer}/${pz}/${pty}/${ptx}`);
            if (pEntry && pEntry !== 'loading' && pEntry !== 'error') {
              const subW = pEntry.naturalWidth / scale;
              const subH = pEntry.naturalHeight / scale;
              const sx = (tx - ptx * scale) * subW;
              const sy = (ty - pty * scale) * subH;
              ctx.drawImage(pEntry, sx, sy, subW, subH, dx, dy, tileW + 0.6, tileH + 0.6);
              break;
            }
          }
          requestTile(tileZ, ty, tx);
        }
      }
    }

    // 3. Subtle graticule lines every 30°
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let glon = -150; glon <= 150; glon += 30) {
      const gx = width / 2 + (glon - c.centerLonL) / dpp;
      ctx.moveTo(gx, Math.max(0, worldTop));
      ctx.lineTo(gx, Math.min(height, worldTop + worldH));
    }
    for (let glat = -60; glat <= 60; glat += 30) {
      const gy = height / 2 - (glat - c.centerLat) / dpp;
      ctx.moveTo(Math.max(0, worldLeft), gy);
      ctx.lineTo(Math.min(width, worldLeft + worldW), gy);
    }
    ctx.stroke();

    // 4. NASA Preset pins (highlighted when hovered!)
    for (const p of MARS_PRESETS) {
      const pt = project(p.lat, p.lon, width, height);
      if (pt.x < -40 || pt.x > width + 40 || pt.y < -30 || pt.y > height + 30) continue;
      const isHovered = hoveredPreset === p.modelKey;
      if (isHovered) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 104, 45, 0.28)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isHovered ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? '#FF682D' : 'rgba(255, 104, 45, 0.85)';
      ctx.fill();
      ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = isHovered ? 2 : 1.2;
      ctx.stroke();

      ctx.font = '600 10.5px "Exo 2", system-ui, sans-serif';
      const tw = ctx.measureText(p.name).width;
      const lx = pt.x + 8;
      const ly = pt.y - 10;
      ctx.fillStyle = isHovered ? 'rgba(255, 104, 45, 0.92)' : 'rgba(7, 8, 13, 0.78)';
      ctx.beginPath();
      ctx.roundRect(lx - 4, ly - 10, tw + 8, 16, 5);
      ctx.fill();
      ctx.fillStyle = isHovered ? '#ffffff' : '#f4ece8';
      ctx.fillText(p.name, lx, ly + 1.5);
    }

    // 5. Distance measurement lines & labels
    if (measurePoints.length > 0) {
      for (let i = 1; i < measurePoints.length; i += 2) {
        const a = measurePoints[i - 1];
        const b = measurePoints[i];
        const pa = project(a.lat, a.lon, width, height);
        const pb = project(b.lat, b.lon, width, height);
        ctx.save();
        ctx.strokeStyle = '#FF682D';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
        ctx.restore();

        const segKm = marsDistanceKm(a.lat, a.lon, b.lat, b.lon);
        const label = formatMarsDist(segKm, locale);
        const mx = (pa.x + pb.x) / 2;
        const my = (pa.y + pb.y) / 2;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        const lw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(8, 9, 14, 0.92)';
        ctx.strokeStyle = 'rgba(255, 104, 45, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(mx - lw / 2 - 7, my - 10, lw + 14, 20, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffece5';
        ctx.fillText(label, mx - lw / 2, my + 3.5);
      }

      const seen = new Set<number>();
      measurePoints.forEach((p, idx) => {
        if (seen.has(p.id)) return;
        seen.add(p.id);
        const pt = project(p.lat, p.lon, width, height);
        const pending =
          measurePoints.length % 2 === 1 && idx === measurePoints.length - 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pending ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fillStyle = '#FF682D';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      });
    }

    // 6. Active Selected Site Marker (glowing emerald/cyan beacon)
    const sel = project(lat, lon, width, height);
    ctx.beginPath();
    ctx.arc(sel.x, sel.y, 13, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(101, 228, 177, 0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sel.x, sel.y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#65e4b1';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.restore();
  }, [lat, lon, layer, demReady, measurePoints, hoveredPreset, locale, clampCamera, project]);

  redrawRef.current = draw;

  // Redraw on prop or size changes
  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => redrawRef.current());
    ro.observe(wrap);
    return () => {
      ro.disconnect();
    };
  }, []);

  // Fly to preset / explicit coordinates when requested
  useEffect(() => {
    if (!flyRequest) return;
    camRef.current.centerLat = clampLat(flyRequest.lat);
    camRef.current.centerLonL = toLeafletLon(flyRequest.lon);
    camRef.current.zoom = Math.max(0.8, Math.min(6, flyRequest.zoom));
    setZoomUi(Math.round(camRef.current.zoom));
    draw();
  }, [flyRequest, draw]);

  const zoomBy = useCallback(
    (delta: number, focalX?: number, focalY?: number) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const w = wrap.clientWidth || 1;
      const h = wrap.clientHeight || 1;
      const before =
        focalX !== undefined && focalY !== undefined
          ? unproject(focalX, focalY, w, h)
          : null;

      camRef.current.zoom = Math.max(0.6, Math.min(6.5, camRef.current.zoom + delta));
      if (before && focalX !== undefined && focalY !== undefined) {
        const dpp = degPerPx(camRef.current.zoom);
        camRef.current.centerLonL = toLeafletLon(before.lon) - (focalX - w / 2) * dpp;
        camRef.current.centerLat = before.lat + (focalY - h / 2) * dpp;
      }
      clampCamera(w, h);
      setZoomUi(Math.round(camRef.current.zoom));
      redrawRef.current();
    },
    [clampCamera, unproject]
  );

  // Attach NON-PASSIVE wheel listener so wheel & trackpad pinch-zoom ONLY zoom the Mars map (never the browser page!)
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onNativeWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = wrap.getBoundingClientRect();
      // Trackpad pinch sets ctrlKey=true with smaller deltaY; regular mouse wheel uses larger deltaY
      const step = e.ctrlKey
        ? Math.max(-0.5, Math.min(0.5, -e.deltaY * 0.015))
        : e.deltaY < 0
          ? 0.45
          : -0.45;
      zoomBy(step, e.clientX - rect.left, e.clientY - rect.top);
    };
    wrap.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      wrap.removeEventListener('wheel', onNativeWheel);
    };
  }, [zoomBy]);

  const resetView = () => {
    camRef.current = { centerLonL: 0, centerLat: 0, zoom: 1.0 };
    setZoomUi(1);
    draw();
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const d = dragRef.current;
    d.active = true;
    d.pointerId = e.pointerId;
    d.startX = e.clientX;
    d.startY = e.clientY;
    d.startLonL = camRef.current.centerLonL;
    d.startLat = camRef.current.centerLat;
    d.moved = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const wrap = wrapRef.current;
    if (d.active && d.pointerId === e.pointerId) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) >= 5) {
        d.moved = true;
      }
      if (d.moved) {
        const dpp = degPerPx(camRef.current.zoom);
        camRef.current.centerLonL = d.startLonL - dx * dpp;
        camRef.current.centerLat = d.startLat + dy * dpp;
        draw();
      }
      return;
    }

    // Detect hover over NASA preset pins on the map to preview real 3D models live!
    if (wrap && !measureMode) {
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      let hit: PresetModelKey | null = null;
      for (const p of MARS_PRESETS) {
        const pt = project(p.lat, p.lon, wrap.clientWidth, wrap.clientHeight);
        if (Math.hypot(pt.x - sx, pt.y - sy) <= 22) {
          hit = p.modelKey;
          break;
        }
      }
      if (hit !== hoveredPreset) {
        onHoverPreset(hit);
      }
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (!d.moved) {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const picked = unproject(sx, sy, wrap.clientWidth, wrap.clientHeight);

      if (measureMode) {
        // Magnetic snap to existing measure pins within 16px
        let snapId: number | undefined;
        let snapLat = picked.lat;
        let snapLon = picked.lon;
        for (const mp of measurePoints) {
          const p = project(mp.lat, mp.lon, wrap.clientWidth, wrap.clientHeight);
          if (Math.hypot(p.x - sx, p.y - sy) < 16) {
            snapId = mp.id;
            snapLat = mp.lat;
            snapLon = mp.lon;
            break;
          }
        }
        onAddMeasurePoint({ lat: snapLat, lon: snapLon, snapId });
      } else {
        onPickPoint(picked.lat, picked.lon);
      }
    }
  };

  const ui = TERRAIN_UI[locale];

  return (
    <div
      ref={wrapRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (hoveredPreset !== null) onHoverPreset(null);
      }}
      style={{ touchAction: 'none' }}
      className={`relative h-[430px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#07080d] select-none ${
        measureMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      <canvas ref={canvasRef} className="block size-full" />

      {/* Zoom Controls */}
      <div
        className="absolute right-3 bottom-3 z-20 flex items-center gap-1.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="rounded-full border border-white/12 bg-black/65 px-2.5 py-1 font-mono text-[10px] text-white/70 backdrop-blur-md">
          Z{zoomUi}
        </span>
        <button
          type="button"
          title={ui.zoomIn}
          onClick={() => zoomBy(0.8)}
          className="lg-icon-btn rounded-full"
        >
          <Plus className="relative z-10 size-3.5" />
        </button>
        <button
          type="button"
          title={ui.zoomOut}
          onClick={() => zoomBy(-0.8)}
          className="lg-icon-btn rounded-full"
        >
          <Minus className="relative z-10 size-3.5" />
        </button>
        <button
          type="button"
          title={ui.resetView}
          onClick={resetView}
          className="lg-icon-btn rounded-full"
        >
          <RotateCcw className="relative z-10 size-3.5" />
        </button>
      </div>

      {/* Attribution & Equirectangular legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-white/10 bg-black/65 px-3 py-1 font-mono text-[10px] text-white/60 backdrop-blur-md">
        {ui.measureHint} · {BASEMAP_LAYERS[layer].attribution}
      </div>
    </div>
  );
}

// ============================================================================
// Main TerrainView Component
// ============================================================================
export function TerrainView({
  locale,
  context,
  onNavigate,
  onSiteChange,
  onOpenTutor,
  onToast,
}: TerrainViewProps) {
  const ui = TERRAIN_UI[locale];

  const [siteName, setSiteName] = useState(context.site.name);
  const [latInput, setLatInput] = useState(() => context.site.latitude.toFixed(2));
  const [lonInput, setLonInput] = useState(() => normalizeLon360(context.site.longitude).toFixed(2));
  const [lat, setLat] = useState(context.site.latitude);
  const [lon, setLon] = useState(() => normalizeLon360(context.site.longitude));
  const [layer, setLayer] = useState<BasemapLayerId>('viking');
  const [demReady, setDemReady] = useState(false);
  const [demSource, setDemSource] = useState<string>('PROCEDURAL FALLBACK');
  const [flyRequest, setFlyRequest] = useState<{
    lat: number;
    lon: number;
    zoom: number;
    seq: number;
  } | null>(null);

  // Measure tool state
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const nextMeasureIdRef = useRef(1);
  const [hoveredPreset, setHoveredPreset] = useState<PresetModelKey | null>(null);
  const [modal3dOpen, setModal3dOpen] = useState(false);

  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileChartRef = useRef<Chart | null>(null);

  // Load 16-bit NASA PDS MOLA DEM binary heightmap on mount
  useEffect(() => {
    let alive = true;
    void initMolaDem().then((res) => {
      if (!alive) return;
      setDemSource(res.source);
      setDemReady(res.source === 'MOLA DEM');
    });
    return () => {
      alive = false;
    };
  }, []);

  // Esc key exits measure mode cleanly
  useEffect(() => {
    if (!measureMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMeasureMode(false);
        setMeasurePoints([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [measureMode]);

  // Esc key closes fullscreen 3D modal cleanly
  useEffect(() => {
    if (!modal3dOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal3dOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal3dOpen]);

  // Sample MOLA DEM patch for the current (lat, lon)
  const patch = useMemo(() => {
    void demReady;
    return sampleTerrainPatch(lat, lon, 64, 1.6);
  }, [lat, lon, demReady]);

  const matchedPreset = useMemo(() => matchExactPreset(lat, lon), [lat, lon]);
  const selectedModelKey = useMemo<PresetModelKey | null>(
    () => matchedPreset?.modelKey ?? findNearestPresetKey(lat, lon),
    [matchedPreset, lat, lon]
  );

  // Active 3D model: hovering a preset chip or map pin previews its real NASA 3D model immediately!
  // (Gale Crater 170 MB OBJ is only loaded on explicit click or if already cached to avoid accidental 170 MB spikes on brush-hover)
  const activeModelKey = useMemo<PresetModelKey | null>(() => {
    if (hoveredPreset) {
      if (!PRESET_3D_MODELS[hoveredPreset].heavy || isPresetModelCached(hoveredPreset)) {
        return hoveredPreset;
      }
    }
    return selectedModelKey;
  }, [hoveredPreset, selectedModelKey]);

  const isCustom = !matchedPreset;

  const effectiveElevM = useMemo(() => {
    if (matchedPreset && patch.source !== 'MOLA DEM') return matchedPreset.elevationM;
    return Math.round(patch.elevation_m);
  }, [matchedPreset, patch]);

  const radiation = useMemo(
    () => computeRadiationFromElevation(effectiveElevM, matchedPreset?.modelKey ?? null),
    [effectiveElevM, matchedPreset]
  );

  const solarPeakW = useMemo(() => computeSolarPeakW(lat, effectiveElevM), [lat, effectiveElevM]);

  const analysis = useMemo(
    () =>
      getPointAnalysis(
        lat,
        lon,
        matchedPreset?.modelKey ?? null,
        effectiveElevM,
        patch.slope_deg,
        locale
      ),
    [lat, lon, matchedPreset, effectiveElevM, patch.slope_deg, locale]
  );

  // Commit site selection to localStorage (aresplan-project-v2) and sync App.tsx immediately
  const commitSite = useCallback(
    (opts: {
      nextLat: number;
      nextLon: number;
      rawName?: string;
      explicitPreset?: MarsPreset | null;
      flyZoom?: number;
      silent?: boolean;
    }) => {
      const cleanLat = Number(Math.max(-90, Math.min(90, opts.nextLat)).toFixed(2));
      const cleanLon = Number(normalizeLon360(opts.nextLon).toFixed(2));
      const preset = opts.explicitPreset ?? matchExactPreset(cleanLat, cleanLon);
      const custom = !preset;

      let finalName: string;
      if (preset) {
        finalName = preset.name;
      } else if (opts.rawName && !isAutoOrPresetName(opts.rawName)) {
        finalName = opts.rawName.trim();
      } else {
        finalName = makeCustomSiteLabel(cleanLat, cleanLon, locale);
      }

      const localPatch = sampleTerrainPatch(cleanLat, cleanLon, 64, 1.6);
      const isDem = localPatch.source === 'MOLA DEM';
      const elevM = preset && !isDem ? preset.elevationM : Math.round(localPatch.elevation_m);
      const elevSrc = preset
        ? SITE_REFERENCE[preset.modelKey].elevationSource
        : isDem
          ? 'NASA PDS MOLA DEM'
          : 'MOLA Relief Model';

      const rad = computeRadiationFromElevation(elevM, preset?.modelKey ?? null);
      const solW = computeSolarPeakW(cleanLat, elevM);
      const anal = getPointAnalysis(
        cleanLat,
        cleanLon,
        preset?.modelKey ?? null,
        elevM,
        localPatch.slope_deg,
        locale
      );

      setLat(cleanLat);
      setLon(cleanLon);
      setLatInput(cleanLat.toFixed(2));
      setLonInput(cleanLon.toFixed(2));
      setSiteName(finalName);

      if (typeof opts.flyZoom === 'number') {
        setFlyRequest((prev) => ({
          lat: cleanLat,
          lon: cleanLon,
          zoom: opts.flyZoom!,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }

      // Persist to shared project store so Overview, Designer, Optimizer & AI Tutor update immediately
      const proj = readProjectState();
      proj.site = {
        ...proj.site,
        latitude: cleanLat,
        longitude: cleanLon,
        name: finalName,
        isCustom: custom,
        presetKey: preset ? preset.modelKey : null,
        elevationM: elevM,
        elevationSource: elevSrc,
        slopeDeg: Number(localPatch.slope_deg.toFixed(2)),
        slopeMaxDeg: Number(localPatch.slope_max_deg.toFixed(2)),
        roughnessM: Math.round(localPatch.roughness),
        slopeLabel: anal.slope,
        ice: anal.ice,
        geology: anal.geology,
        solarW: solW,
        radiationMSvYear: rad.mSvYear,
        radiationMSvDay: rad.mSvDay,
        suitabilityPct: anal.pct,
        suitabilityVerdict: anal.verdict,
        suitabilityScores: anal.scores,
      };
      writeProjectState(proj);
      onSiteChange();

      if (!opts.silent) {
        onToast(ui.savedToast(finalName));
      }
    },
    [locale, onSiteChange, onToast, ui]
  );

  // When 16-bit MOLA DEM finishes loading for a custom point, refresh stored MOLA elevation silently
  useEffect(() => {
    if (!demReady) return;
    commitSite({ nextLat: lat, nextLon: lon, rawName: siteName, silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demReady]);

  // 2D Elevation Cross-Section Chart (Chart.js + floating right tooltip + strict cleanup)
  useEffect(() => {
    if (profileChartRef.current) {
      profileChartRef.current.destroy();
      profileChartRef.current = null;
    }
    const canvas = profileCanvasRef.current;
    if (!canvas || !patch.profileWE.length) return;

    profileChartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels: patch.profileWE.map((p) => `${p.distKm >= 0 ? '+' : ''}${p.distKm} ${ui.unitKm}`),
        datasets: [
          {
            label: ui.profileWE,
            data: patch.profileWE.map((p) => p.elevM),
            borderColor: '#FF682D',
            backgroundColor: 'rgba(255, 104, 45, 0.14)',
            pointBackgroundColor: '#FF682D',
            fill: true,
            tension: 0.35,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4,
          },
          {
            label: ui.profileSN,
            data: patch.profileSN.map((p) => p.elevM),
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            pointBackgroundColor: '#38bdf8',
            fill: false,
            tension: 0.35,
            borderWidth: 2,
            borderDash: [5, 4],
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
              label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y} ${ui.unitM}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#8f8581', maxTicksLimit: 7, font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.04)' },
          },
          y: {
            title: { display: true, text: ui.unitM, color: '#a89f9b', font: { size: 10 } },
            ticks: { color: '#9c928e', font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
          },
        },
      },
    });

    return () => {
      hideChartTooltip();
      profileChartRef.current?.destroy();
      profileChartRef.current = null;
    };
  }, [patch, ui]);

  // Measure total km
  const totalMeasuredKm = useMemo(() => {
    let total = 0;
    for (let i = 1; i < measurePoints.length; i += 2) {
      total += marsDistanceKm(
        measurePoints[i - 1].lat,
        measurePoints[i - 1].lon,
        measurePoints[i].lat,
        measurePoints[i].lon
      );
    }
    return measurePoints.length >= 2 ? formatMarsDist(total, locale) : null;
  }, [measurePoints, locale]);

  const handleApplyCoords = () => {
    const parsedLat = Number(latInput);
    const parsedLon = Number(lonInput);
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLon) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLon < 0 ||
      parsedLon > 360
    ) {
      onToast(ui.invalidCoords);
      return;
    }
    commitSite({
      nextLat: parsedLat,
      nextLon: parsedLon,
      rawName: siteName,
      flyZoom: 3.6,
    });
  };

  const verdictStyle =
    analysis.verdictLevel === 'good'
      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
      : analysis.verdictLevel === 'warn'
        ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
        : 'border-rose-400/35 bg-rose-500/15 text-rose-300';

  const elevSign = effectiveElevM >= 0 ? '+' : '';
  const elevFormatted = `${elevSign}${effectiveElevM.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')} ${ui.unitM}`;

  return (
    <div className="space-y-5 pb-10">
      {/* Top Presets Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          data-tutor-target="terrain-presets"
          className="flex flex-wrap items-center gap-2 rounded-full"
        >
          <span className="mr-1 font-mono text-[11px] font-semibold tracking-wider text-white/45 uppercase">
            {ui.presetsLabel}:
          </span>
          {MARS_PRESETS.map((preset) => {
            const active = matchedPreset?.modelKey === preset.modelKey;
            return (
              <button
                key={preset.modelKey}
                type="button"
                onMouseEnter={() => setHoveredPreset(preset.modelKey)}
                onMouseLeave={() =>
                  setHoveredPreset((cur) => (cur === preset.modelKey ? null : cur))
                }
                onClick={() =>
                  commitSite({
                    nextLat: preset.lat,
                    nextLon: preset.lon,
                    rawName: preset.name,
                    explicitPreset: preset,
                    flyZoom: preset.zoom,
                  })
                }
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all ${
                  active
                    ? 'border-[#FF682D]/70 bg-[#FF682D]/20 text-[#fff5f2] shadow-[0_0_16px_rgba(255,104,45,0.28)]'
                    : 'border-white/12 bg-white/[0.04] text-white/70 hover:border-white/25 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <MapPin className={`size-3.5 ${active ? 'text-[#FF682D]' : 'text-white/45'}`} />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-white/70">
          <span
            className={`size-2 rounded-full ${
              demSource === 'MOLA DEM' ? 'bg-emerald-400 shadow-[0_0_8px_#4ade80]' : 'bg-amber-400'
            }`}
          />
          <span>{demSource === 'MOLA DEM' ? ui.molaReady : ui.molaFallback}</span>
        </span>
      </div>

      {/* Main Split: Interactive Mars Map (Left) + Selected Site Panel (Right) */}
      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        {/* Interactive Map Card */}
        <section data-tutor-target="terrain-map" className="qyzyl-glass-card rounded-3xl p-5">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-[#fff5f2]">
                <Compass className="size-4 text-[#FF682D]" />
                {ui.mapTitle}
              </h2>
              <p className="mt-0.5 text-xs text-white/55">{ui.mapSub}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Basemap Layer Draggable Slider */}
              <LiquidSegmentedControl<BasemapLayerId>
                role="tablist"
                ariaLabel="Mars basemap layer"
                value={layer}
                onChange={setLayer}
                options={[
                  { value: 'viking', label: 'Viking', icon: <Layers className="size-3.5" /> },
                  { value: 'mola', label: 'MOLA', icon: <Mountain className="size-3.5" /> },
                ]}
                className="w-[176px]"
                buttonClassName="h-7 gap-1.5 text-[11px] font-semibold"
              />

              {/* Distance Measure Tool */}
              <button
                type="button"
                onClick={() => {
                  setMeasureMode((on) => {
                    if (on) setMeasurePoints([]);
                    return !on;
                  });
                }}
                className={`${
                  measureMode ? 'lg-btn-accent' : 'lg-btn'
                } h-8 rounded-full px-3.5 text-xs`}
              >
                <Ruler className="relative z-10 size-3.5" />
                <span className="relative z-10">
                  {measureMode ? ui.measureActive(totalMeasuredKm) : ui.measureBtn}
                </span>
              </button>
            </div>
          </div>

          <MarsMapCanvas
            lat={lat}
            lon={lon}
            layer={layer}
            demReady={demReady}
            measureMode={measureMode}
            measurePoints={measurePoints}
            locale={locale}
            flyRequest={flyRequest}
            hoveredPreset={hoveredPreset}
            onHoverPreset={setHoveredPreset}
            onPickPoint={(pickedLat, pickedLon) =>
              commitSite({ nextLat: pickedLat, nextLon: pickedLon, rawName: '' })
            }
            onAddMeasurePoint={(pt) => {
              const id = pt.snapId ?? nextMeasureIdRef.current++;
              setMeasurePoints((prev) => [...prev, { id, lat: pt.lat, lon: pt.lon }]);
            }}
          />
        </section>

        {/* Right Panel: Selected Site Controls, MOLA Telemetry & Suitability */}
        <aside
          data-tutor-target="terrain-suitability"
          className="qyzyl-glass-card flex flex-col justify-between rounded-3xl p-5"
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#fff5f2]">{ui.selectedTitle}</h2>
                <p className="mt-0.5 text-xs text-white/55">{ui.selectedSub}</p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                  isCustom
                    ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                    : 'border-[#FF682D]/40 bg-[#FF682D]/15 text-[#ffb494]'
                }`}
              >
                {isCustom ? ui.badgeCustom : ui.badgePreset}
              </span>
            </div>

            {/* Editable Name + Lat/Lon */}
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-white/55">
                  {ui.siteLabel}
                </span>
                <input
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  onBlur={handleApplyCoords}
                  className="h-9 w-full rounded-xl border border-white/14 bg-black/35 px-3 text-sm text-white outline-none focus:border-[#FF682D]/60"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-white/55">
                    {ui.latLabel}
                  </span>
                  <input
                    type="number"
                    min={-90}
                    max={90}
                    step={0.01}
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="h-9 w-full rounded-xl border border-white/14 bg-black/35 px-3 font-mono text-sm text-white outline-none focus:border-[#FF682D]/60"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-white/55">
                    {ui.lonLabel}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={360}
                    step={0.01}
                    value={lonInput}
                    onChange={(e) => setLonInput(e.target.value)}
                    className="h-9 w-full rounded-xl border border-white/14 bg-black/35 px-3 font-mono text-sm text-white outline-none focus:border-[#FF682D]/60"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleApplyCoords}
                className="lg-btn-accent h-9 w-full rounded-full text-xs"
              >
                <Crosshair className="relative z-10 size-3.5" />
                <span className="relative z-10">{ui.applyBtn}</span>
              </button>
            </div>

            {/* Key MOLA Physical Metrics */}
            <div className="mt-4 divide-y divide-white/8 text-xs">
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-1.5 text-white/55">
                  <Mountain className="size-3.5 text-[#FF682D]" />
                  {ui.rowElev}
                </span>
                <span className="font-mono font-semibold text-[#fff5f2]">{elevFormatted}</span>
              </div>

              <div className="flex items-center justify-between gap-2 py-2">
                <span className="text-white/55">{ui.rowSlope}</span>
                <span className="text-right font-mono text-white/90">
                  ~{patch.slope_deg.toFixed(1)}
                  {ui.unitDeg} ({ui.maxWord} {patch.slope_max_deg.toFixed(1)}
                  {ui.unitDeg} · {ui.roughnessWord} {Math.round(patch.roughness)} {ui.unitM})
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-1.5 text-white/55">
                  <Radiation className="size-3.5 text-amber-400" />
                  {ui.rowRad}
                </span>
                <span className="font-mono font-semibold text-amber-300">
                  {radiation.mSvDay} {locale === 'en' ? 'mSv/d' : 'мЗв/сут'} ({radiation.mSvYear}{' '}
                  {locale === 'en' ? 'mSv/yr' : 'мЗв/год'})
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-1.5 text-white/55">
                  <Sun className="size-3.5 text-[#FF682D]" />
                  {ui.rowSolar}
                </span>
                <span className="font-mono font-semibold text-white/90">
                  ~{solarPeakW} {locale === 'en' ? 'W/m²' : 'Вт/м²'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-1.5 text-white/55">
                  <Droplets className="size-3.5 text-sky-400" />
                  {ui.rowIce}
                </span>
                <span className="max-w-[60%] text-right text-white/85">{analysis.ice}</span>
              </div>
            </div>

            {/* AI Suitability Assessment Box */}
            <div className="mt-4 rounded-2xl border border-[#FF682D]/30 bg-[#FF682D]/[0.08] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#ffd8c8]">{ui.aiTipTitle}</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${verdictStyle}`}
                >
                  {analysis.pct}% · {analysis.verdict}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-white/80">{analysis.aiTip}</p>

              {/* 5-Factor Suitability Bars */}
              <div className="mt-3 grid grid-cols-5 gap-2 border-t border-white/10 pt-2.5">
                {(
                  [
                    ['slope', ui.factors.slope],
                    ['ice', ui.factors.ice],
                    ['elevation', ui.factors.elevation],
                    ['solar', ui.factors.solar],
                    ['radiation', ui.factors.radiation],
                  ] as const
                ).map(([key, label]) => {
                  const val = analysis.scores[key];
                  return (
                    <div key={key} title={`${label}: ${val}/100`}>
                      <div className="truncate text-[9.5px] text-white/55">
                        {label.split(' ')[0]}
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${
                            val >= 70
                              ? 'bg-emerald-400'
                              : val >= 45
                                ? 'bg-amber-400'
                                : 'bg-rose-400'
                          }`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] font-semibold text-white/80">
                        {val}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quick Transition Actions */}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('ares')}
              className="lg-btn-accent h-9 flex-1 rounded-full px-4 text-xs"
            >
              <Box className="relative z-10 size-3.5" />
              <span className="relative z-10">{ui.btnBuild}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('optimization')}
              className="lg-btn h-9 flex-1 rounded-full px-4 text-xs"
            >
              <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
              <span className="relative z-10">{ui.btnOptimize}</span>
            </button>
            <button
              type="button"
              onClick={onOpenTutor}
              className="lg-btn h-9 w-full rounded-full px-4 text-xs"
            >
              <span className="relative z-10 text-[#ffb494]">{ui.btnAskAi}</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Bottom Split: 3D MOLA Terrain Patch (Left) + 2D Elevation Cross-Section Profile (Right) */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section data-tutor-target="terrain-3d" className="qyzyl-glass-card rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#fff5f2]">
                {activeModelKey ? PRESET_3D_MODELS[activeModelKey].title : ui.relief3dTitle}
              </h3>
              <p className="mt-0.5 text-xs text-white/55">
                {activeModelKey
                  ? locale === 'en'
                    ? 'High-detail NASA 3D terrain mesh · drag to orbit, scroll to zoom'
                    : locale === 'kk'
                      ? 'NASA жоғары сапалы 3D-рельеф моделі · бұру және масштабтау'
                      : 'Детализированная 3D-модель NASA · вращение мышью и приближение'
                  : ui.relief3dSub}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-[#FF682D]/35 bg-[#FF682D]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#ffb494]">
                {activeModelKey ? 'NASA 3D' : `${lat.toFixed(1)}°, ${lon.toFixed(1)}°E`}
              </span>
              <button
                type="button"
                onClick={() => setModal3dOpen(true)}
                title={locale === 'en' ? 'Fullscreen 3D' : locale === 'kk' ? 'Толық экран 3D' : 'На весь экран'}
                className="lg-icon-btn rounded-full"
              >
                <Maximize2 className="relative z-10 size-3.5" />
              </button>
            </div>
          </div>

          <CanvasErrorBoundary>
            <Terrain3DViewer
              presetModelKey={activeModelKey}
              patch={patch}
              lat={lat}
              lon={lon}
              locale={locale}
              heightClassName="h-[290px]"
            />
          </CanvasErrorBoundary>
        </section>

        <section data-tutor-target="terrain-profile" className="qyzyl-glass-card rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.profileTitle}</h3>
              <p className="mt-0.5 text-xs text-white/55">{ui.profileSub}</p>
            </div>
            <span className="rounded-full border border-[#FF682D]/35 bg-[#FF682D]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#ffb494]">
              {elevFormatted}
            </span>
          </div>

          <div className="h-[290px] w-full">
            <canvas ref={profileCanvasRef} />
          </div>
        </section>
      </div>

      {/* NASA / MOLA Data Coverage Table */}
      <section className="qyzyl-glass-card rounded-3xl p-5">
        <h3 className="text-sm font-bold text-[#fff5f2]">{ui.tableTitle}</h3>
        <div className="qyzyl-scroll mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] font-bold tracking-wider text-white/45 uppercase">
                <th className="py-2 pr-4">{ui.colIndicator}</th>
                <th className="px-3 py-2">{ui.colValue}</th>
                <th className="py-2 pl-3">{ui.colSource}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              <tr>
                <td className="py-2.5 pr-4 text-white/60">{ui.rowCoords}</td>
                <td className="px-3 py-2.5 font-mono font-semibold text-[#fff5f2]">
                  {lat.toFixed(2)}°, {lon.toFixed(2)}° E
                </td>
                <td className="py-2.5 pl-3 text-white/55">
                  {isCustom ? ui.badgeCustom : ui.badgePreset}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-white/60">{ui.rowElev}</td>
                <td className="px-3 py-2.5 font-mono text-white/90">
                  {matchedPreset ? analysis.elevation : elevFormatted}
                </td>
                <td className="py-2.5 pl-3 text-white/55">
                  {matchedPreset ? analysis.elevationSource : demSource}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-white/60">{ui.rowGeology}</td>
                <td className="px-3 py-2.5 text-white/90">{analysis.geology}</td>
                <td className="py-2.5 pl-3 text-white/55">{analysis.geologySource}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-white/60">{ui.rowSolar} / {ui.rowRad}</td>
                <td className="px-3 py-2.5 text-white/90">{analysis.solar}</td>
                <td className="py-2.5 pl-3 text-white/55">{analysis.solarSource}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      {/* Fullscreen 3D Model Modal */}
      {modal3dOpen && (
        <div
          className="fixed inset-0 z-[99985] flex items-center justify-center bg-black/75 p-5 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModal3dOpen(false);
          }}
        >
          <div className="qyzyl-glass-card flex h-[min(84vh,720px)] w-full max-w-5xl flex-col rounded-3xl p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#fff5f2]">
                  {activeModelKey ? PRESET_3D_MODELS[activeModelKey].title : ui.relief3dTitle}
                </h3>
                <p className="text-xs text-white/55">
                  {lat.toFixed(2)}°, {lon.toFixed(2)}° E · {elevFormatted}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModal3dOpen(false)}
                className="lg-icon-btn rounded-full"
                aria-label={locale === 'en' ? 'Close' : locale === 'kk' ? 'Жабу' : 'Закрыть'}
              >
                <X className="relative z-10 size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <CanvasErrorBoundary>
                <Terrain3DViewer
                  presetModelKey={activeModelKey}
                  patch={patch}
                  lat={lat}
                  lon={lon}
                  locale={locale}
                  heightClassName="h-full"
                />
              </CanvasErrorBoundary>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
