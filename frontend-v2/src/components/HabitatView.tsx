import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertTriangle,
  BatteryCharging,
  Box,
  Cable,
  CheckCircle2,
  Crosshair,
  Droplets,
  GitBranch,
  Grid3X3,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Radiation,
  RotateCw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Weight,
  X,
} from 'lucide-react';
import {
  clearSavedBase,
  mirrorBaseToWindow,
  readSavedBase,
  removeCoreModuleAndReindex,
  writeSavedBase,
  type SavedBase,
} from '@legacy/base-store.js';
import {
  CORE_RING_COLORS,
  createCoreModule3D,
  createExtraModule3D,
  createOrthogonalLink3D,
} from '@legacy/mars-models-3d.js';
import { evaluateBase } from '@legacy/models.js';
import type { Locale, RouteId } from '@/lib/i18n';
import {
  ALL_MODULE_MAP,
  CORE_MODULES,
  EXTRA_CATEGORIES,
  HABITAT_UI,
  PRESSURIZED_TYPES,
  buildPresetBase,
  validateHabitatBase,
  type CoreModuleType,
  type LinkKind,
} from '@/lib/habitat-catalog';
import {
  readProjectState,
  writeProjectState,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';

interface HabitatViewProps {
  locale: Locale;
  context: TutorContextSnapshot;
  onNavigate: (route: RouteId) => void;
  onBaseChange: () => void;
  onOpenTutor?: () => void;
  onToast: (msg: string) => void;
}

interface SelectedInfo {
  kind: 'module' | 'link';
  key?: string;
  type: string;
  isExtra?: boolean;
  linkIndex?: number;
  linkKind?: LinkKind;
  x: number;
  z: number;
  deg: number;
}

interface WindowAresMirror {
  __aresPos?: Record<string, { x: number; z: number; ry?: number }>;
  __aresExtras?: Array<{ key: string; type: string; x: number; z: number; ry?: number }>;
  __aresLinks?: Array<[string, string, string]>;
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const anyMat = m as THREE.MeshStandardMaterial;
        if (anyMat.map) anyMat.map.dispose();
        m.dispose();
      });
    }
  });
}

function distPointToSeg2D(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

function distToCorridorLShape(
  px: number,
  pz: number,
  p1: { x: number; z: number },
  p2: { x: number; z: number }
) {
  const cx = p2.x;
  const cz = p1.z;
  return Math.min(
    distPointToSeg2D(px, pz, p1.x, p1.z, cx, cz),
    distPointToSeg2D(px, pz, cx, cz, p2.x, p2.z)
  );
}

function findSpawnSpot(existingPos: Record<string, { x: number; z: number }>) {
  const pts = Object.values(existingPos);
  if (pts.length === 0) return { x: 0, z: 0 };
  for (let i = 1; i < 96; i++) {
    const ang = i * 0.85;
    const rad = 7.5 + Math.floor(i / 6) * 5.2;
    const cx = Math.round(Math.cos(ang) * rad);
    const cz = Math.round(Math.sin(ang) * rad);
    const busy = pts.some((p) => Math.hypot((p.x || 0) - cx, (p.z || 0) - cz) < 6.4);
    if (!busy) return { x: cx, z: cz };
  }
  return { x: Math.round(Math.random() * 20 - 10), z: Math.round(Math.random() * 20 - 10) };
}

function makeDistSprite(text: string, x: number, y: number, z: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(2, 2);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
    ctx.strokeStyle = '#FF682D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 60, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff5f2';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 36);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(x, y, z);
  sprite.scale.set(4.5, 1.26, 1);
  return sprite;
}

export function HabitatView({
  locale,
  context,
  onNavigate,
  onBaseChange,
  onOpenTutor,
  onToast,
}: HabitatViewProps) {
  const ui = HABITAT_UI[locale];

  const [base, setBase] = useState<SavedBase | null>(() => readSavedBase());
  const [emptyHintDismissed, setEmptyHintDismissed] = useState(false);
  const [crew, setCrew] = useState<number>(() => Math.max(2, Math.min(24, context.crew || 6)));
  const [selected, setSelected] = useState<SelectedInfo | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [linkMode, setLinkMode] = useState<{ kind: LinkKind; firstKey: string | null } | null>(null);
  const [activeCat, setActiveCat] = useState<string>('all');
  const [validationModal, setValidationModal] = useState<{ ok: boolean; errors: string[] } | null>(
    null
  );

  // Sync if base was externally updated (e.g. from AI Optimizer or another tab)
  useEffect(() => {
    setBase(readSavedBase());
  }, [context.savedBase?.savedAt]);

  useEffect(() => {
    setCrew(Math.max(2, Math.min(24, context.crew || 6)));
  }, [context.crew]);

  // Refs for persistent Three.js engine
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const baseGroupRef = useRef<THREE.Group | null>(null);
  const linksGroupRef = useRef<THREE.Group | null>(null);
  const selRingRef = useRef<THREE.Mesh | null>(null);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const measurePtsRef = useRef<THREE.Vector3[]>([]);
  const pickableRef = useRef<THREE.Object3D[]>([]);

  // Mutable state mirrors for zero-stale-closure Three.js pointer & keyboard listeners
  const baseRef = useRef(base);
  baseRef.current = base;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const snapRef = useRef(snapEnabled);
  snapRef.current = snapEnabled;
  const measureRef = useRef(measureMode);
  measureRef.current = measureMode;
  const linkModeRef = useRef(linkMode);
  linkModeRef.current = linkMode;
  const uiRef = useRef(ui);
  uiRef.current = ui;

  // Persist base to unified base-store.js & notify App.tsx immediately
  const commitBase = useCallback(
    (nextRaw: SavedBase | null) => {
      if (!nextRaw) {
        clearSavedBase();
        setBase(null);
      } else {
        const saved = writeSavedBase(nextRaw);
        setBase(saved);
      }
      onBaseChange();
    },
    [onBaseChange]
  );

  // Compute live module counts & real-time evaluateBase() telemetry
  const moduleCounts = useMemo(() => {
    const c: Record<string, number> = {
      living: base?.modules?.living || 0,
      research: base?.modules?.research || 0,
      storage: base?.modules?.storage || 0,
      solar_field: 0,
      kilopower: 0,
      battery: 0,
      shelter: 0,
      sanitation: 0,
      greenhouse: 0,
      workshop: 0,
      drill: 0,
    };
    (base?.extras || []).forEach((e) => {
      if (e?.type && e.type in c) c[e.type] += 1;
    });
    return c;
  }, [base]);

  const totalModules = useMemo(() => {
    if (!base) return 0;
    return (
      (base.modules.living || 0) +
      (base.modules.research || 0) +
      (base.modules.storage || 0) +
      (base.extras?.length || 0)
    );
  }, [base]);

  const customRadMSvDay = useMemo(() => {
    if (!context.site.isCustom || context.site.elevationM == null) return null;
    return Math.max(
      0.45,
      Math.min(1.05, +(0.64 + (context.site.elevationM / 1000) * 0.012).toFixed(2))
    );
  }, [context.site.isCustom, context.site.elevationM]);

  const liveEval = useMemo(() => {
    if (totalModules === 0) return null;
    return evaluateBase(moduleCounts, {
      crew,
      scenario: context.scenario,
      intensity: context.intensity,
      durationH: context.durationH,
      siteId: context.siteId,
      siteRadMSvDay: customRadMSvDay,
    });
  }, [
    totalModules,
    moduleCounts,
    crew,
    context.scenario,
    context.intensity,
    context.durationH,
    context.siteId,
    customRadMSvDay,
  ]);

  // Helper: rebuild orthogonal links mesh group (fast, called live during drag!)
  const rebuildLinks3D = useCallback((currentBase: SavedBase | null, badLinkIdx = -1) => {
    const linksGroup = linksGroupRef.current;
    if (!linksGroup) return;
    while (linksGroup.children.length > 0) {
      const ch = linksGroup.children.pop()!;
      disposeObject3D(ch);
    }
    if (!currentBase) return;
    const pos = currentBase.pos || {};
    (currentBase.links || []).forEach(([k1, k2, kind = 'corridor'], linkIdx) => {
      const p1 = pos[k1];
      const p2 = pos[k2];
      if (!p1 || !p2) return;
      const g = createOrthogonalLink3D(THREE, p1, p2, {
        kind,
        corridorColor: CORE_RING_COLORS.corridor,
        castShadow: true,
      });
      if (linkIdx === badLinkIdx) {
        g.traverse((ch) => {
          const m = (ch as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (m && 'color' in m) {
            m.color.setHex(0xff2e55);
            if (m.emissive) {
              m.emissive.setHex(0xff2e55);
              m.emissiveIntensity = 0.7;
            }
          }
        });
      }
      g.userData = {
        kind: 'link',
        type: 'corridor',
        linkKind: kind,
        linkIndex: linkIdx,
      };
      linksGroup.add(g);
    });
  }, []);

  // Helper: position the persistent orange selection ring without ever recreating 3D modules
  const syncSelectionRing = useCallback((sel: SelectedInfo | null) => {
    const ring = selRingRef.current;
    if (!ring) return;
    if (!sel || sel.kind !== 'module') {
      ring.visible = false;
      return;
    }
    const r = (ALL_MODULE_MAP[sel.type]?.radius || 1.95) + 0.55;
    ring.scale.set(r, 1, r);
    ring.position.set(sel.x, 0.06, sel.z);
    ring.visible = true;
  }, []);

  // Helper: rebuild all module meshes inside baseGroup from SavedBase using mars-models-3d.js
  const rebuildSceneModules = useCallback(
    (currentBase: SavedBase | null) => {
      const baseGroup = baseGroupRef.current;
      if (!baseGroup) return;

      while (baseGroup.children.length > 0) {
        const ch = baseGroup.children.pop()!;
        disposeObject3D(ch);
      }
      const nextPickable: THREE.Object3D[] = [];

      if (currentBase) {
        const coreTypes: CoreModuleType[] = ['living', 'research', 'storage'];
        let coreIdxGlobal = 0;

        coreTypes.forEach((type) => {
          const count = currentBase.modules[type] || 0;
          for (let i = 0; i < count; i++) {
            const posKey = `${type}_${i}`;
            const p = currentBase.pos[posKey] || { x: 0, z: 0, ry: 0 };
            const { group } = createCoreModule3D(THREE, type, {
              isPrimary: coreIdxGlobal === 0,
              ringColor: CORE_RING_COLORS[type],
              castShadow: true,
            });
            coreIdxGlobal++;
            group.position.set(p.x, 0, p.z);
            group.rotation.y = p.ry || 0;
            group.userData = { kind: 'module', type, posKey, isExtra: false };

            baseGroup.add(group);
            nextPickable.push(group);
          }
        });

        (currentBase.extras || []).forEach((ex) => {
          const p = currentBase.pos[ex.key] || { x: ex.x || 0, z: ex.z || 0, ry: ex.ry || 0 };
          const group = createExtraModule3D(THREE, ex.type, { castShadow: true });
          group.position.set(p.x, 0, p.z);
          group.rotation.y = p.ry || 0;
          group.userData = { kind: 'module', type: ex.type, posKey: ex.key, isExtra: true };

          baseGroup.add(group);
          nextPickable.push(group);
        });
      }

      rebuildLinks3D(currentBase);
      pickableRef.current = nextPickable;
    },
    [rebuildLinks3D]
  );

  // Actions: Add Core / Add Extra / Rotate / Delete / Presets / Clear / Crew
  const handleAddCore = useCallback(
    (type: CoreModuleType) => {
      const cur: SavedBase = baseRef.current
        ? structuredClone(baseRef.current)
        : {
            savedAt: new Date().toISOString(),
            modules: { living: 0, research: 0, storage: 0 },
            extras: [],
            links: [],
            pos: {},
          };
      const idx = cur.modules[type] || 0;
      const key = `${type}_${idx}`;
      const spot = findSpawnSpot(cur.pos);
      cur.modules[type] = idx + 1;
      cur.pos[key] = { x: spot.x, z: spot.z, ry: 0 };
      commitBase(cur);
      setSelected({
        kind: 'module',
        key,
        type,
        isExtra: false,
        x: spot.x,
        z: spot.z,
        deg: 0,
      });
    },
    [commitBase]
  );

  const handleAddExtra = useCallback(
    (type: string) => {
      const cur: SavedBase = baseRef.current
        ? structuredClone(baseRef.current)
        : {
            savedAt: new Date().toISOString(),
            modules: { living: 0, research: 0, storage: 0 },
            extras: [],
            links: [],
            pos: {},
          };
      const key = `extra_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const spot = findSpawnSpot(cur.pos);
      cur.extras.push({ key, type, x: spot.x, z: spot.z, ry: 0 });
      cur.pos[key] = { x: spot.x, z: spot.z, ry: 0 };
      commitBase(cur);
      setSelected({
        kind: 'module',
        key,
        type,
        isExtra: true,
        x: spot.x,
        z: spot.z,
        deg: 0,
      });
    },
    [commitBase]
  );

  const handleRotateSelected = useCallback(() => {
    const sel = selectedRef.current;
    const cur = baseRef.current;
    if (!sel || sel.kind !== 'module' || !sel.key || !cur) return;
    const next = structuredClone(cur);
    const p = next.pos[sel.key];
    if (!p) return;
    const nextRy = (p.ry || 0) + Math.PI / 2;
    p.ry = nextRy;
    if (sel.isExtra) {
      const ex = next.extras.find((e) => e.key === sel.key);
      if (ex) ex.ry = nextRy;
    }
    commitBase(next);
    const deg = Math.round((((nextRy * 180) / Math.PI) % 360 + 360) % 360);
    setSelected({ ...sel, deg });
  }, [commitBase]);

  const handleDeleteSelected = useCallback(() => {
    const sel = selectedRef.current;
    const cur = baseRef.current;
    if (!sel || !cur) return;

    if (sel.kind === 'link' && typeof sel.linkIndex === 'number') {
      const next = structuredClone(cur);
      next.links.splice(sel.linkIndex, 1);
      commitBase(next);
      setSelected(null);
      return;
    }

    if (sel.kind === 'module' && sel.key) {
      if (sel.isExtra) {
        const next = structuredClone(cur);
        next.extras = next.extras.filter((e) => e.key !== sel.key);
        delete next.pos[sel.key];
        next.links = next.links.filter(([k1, k2]) => k1 !== sel.key && k2 !== sel.key);
        const totalLeft =
          next.modules.living + next.modules.research + next.modules.storage + next.extras.length;
        commitBase(totalLeft > 0 ? next : null);
        setSelected(null);
        return;
      }

      // Reuse exact legacy removeCoreModuleAndReindex() so links & indices stay 100% consistent
      const coreType = sel.type as CoreModuleType;
      mirrorBaseToWindow(cur);
      removeCoreModuleAndReindex(coreType, sel.key);
      const win = window as unknown as WindowAresMirror;
      const nextMods = {
        ...cur.modules,
        [coreType]: Math.max(0, (cur.modules[coreType] || 0) - 1),
      };
      const next: SavedBase = {
        savedAt: new Date().toISOString(),
        modules: nextMods,
        extras: (win.__aresExtras || cur.extras).map((e) => ({ ...e })),
        links: (win.__aresLinks || []).map(([a, b, k]) => [a, b, k]),
        pos: { ...(win.__aresPos || {}) },
      };
      const totalLeft =
        next.modules.living + next.modules.research + next.modules.storage + next.extras.length;
      commitBase(totalLeft > 0 ? next : null);
      setSelected(null);
    }
  }, [commitBase]);

  const setCameraView = useCallback((x: number, y: number, z: number, tx = 0, ty = 0, tz = 0) => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(x, y, z);
    controlsRef.current.target.set(tx, ty, tz);
    controlsRef.current.update();
  }, []);

  const handleFocusSelected = useCallback(() => {
    const sel = selectedRef.current;
    if (!sel || sel.kind !== 'module') return;
    setCameraView(sel.x + 9, 10, sel.z + 11, sel.x, 1, sel.z);
  }, [setCameraView]);

  const clearMeasure3D = useCallback(() => {
    measurePtsRef.current = [];
    const mg = measureGroupRef.current;
    if (!mg) return;
    while (mg.children.length > 0) {
      const ch = mg.children.pop()!;
      disposeObject3D(ch);
    }
  }, []);

  const handleChangeCrew = (delta: number) => {
    const next = Math.max(2, Math.min(24, crew + delta));
    setCrew(next);
    const proj = readProjectState();
    proj.habitat.crew = next;
    proj.resources.crew = next;
    writeProjectState(proj);
    onBaseChange();
  };

  const handleLoadPreset = (presetId: 'outpost' | 'science') => {
    const { crew: pCrew, base: pBase } = buildPresetBase(presetId);
    setCrew(pCrew);
    const proj = readProjectState();
    proj.habitat.crew = pCrew;
    proj.resources.crew = pCrew;
    writeProjectState(proj);
    commitBase(pBase);
    setSelected(null);
    setLinkMode(null);
    setCameraView(22, 20, 27);
    onToast(ui.presetLoadedToast(presetId === 'outpost' ? ui.presetOutpost : ui.presetScience));
  };

  const handleClearBase = () => {
    if (!window.confirm(ui.confirmClear)) return;
    commitBase(null);
    setSelected(null);
    setLinkMode(null);
    onToast(ui.clearedToast);
  };

  const handleValidateAndSave = () => {
    const errors = validateHabitatBase(base, locale);
    if (errors.length === 0 && base) {
      commitBase(base);
    }
    setValidationModal({ ok: errors.length === 0, errors });
  };

  // Keep 3D meshes in sync ONLY when `base` actually changes (never destroy meshes on select!)
  useEffect(() => {
    rebuildSceneModules(base);
  }, [base, rebuildSceneModules]);

  // Keep lightweight selection ring synced with `selected`
  useEffect(() => {
    syncSelectionRing(selected);
  }, [selected, syncSelectionRing]);

  // Mount persistent Three.js WebGL scene ONCE with strict cleanup on unmount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d14');
    scene.fog = null;
    sceneRef.current = scene;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 450);
    camera.position.set(22, 20, 27);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.minDistance = 8;
    controls.maxDistance = 90;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
    controlsRef.current = controls;

    // Martian Lighting + Orbital Grid + Shadow Plane
    scene.add(new THREE.HemisphereLight(0xa3cce0, 0x2e1e19, 1.85));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.5);
    sun.position.set(-22, 36, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -56;
    sun.shadow.camera.right = 56;
    sun.shadow.camera.top = 56;
    sun.shadow.camera.bottom = -56;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const grid = new THREE.GridHelper(320, 320, 0x8a3a26, 0x241b1b);
    grid.position.y = -0.15;
    scene.add(grid);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.ShadowMaterial({ opacity: 0.46 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.145;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const axes = new THREE.AxesHelper(5);
    axes.position.y = -0.1;
    scene.add(axes);

    const baseGroup = new THREE.Group();
    const linksGroup = new THREE.Group();
    const measureGroup = new THREE.Group();

    // Single persistent selection ring (moved on select/drag — never triggers module rebuild!)
    const selRingGeo = new THREE.RingGeometry(0.92, 1.04, 40);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0xff682d,
      side: THREE.DoubleSide,
    });
    const selRing = new THREE.Mesh(selRingGeo, selRingMat);
    selRing.visible = false;
    selRingRef.current = selRing;

    scene.add(baseGroup, linksGroup, measureGroup, selRing);
    baseGroupRef.current = baseGroup;
    linksGroupRef.current = linksGroup;
    measureGroupRef.current = measureGroup;

    // Initial population
    rebuildSceneModules(baseRef.current);

    // Raycasting, Dragging, Collision Detection, Linking & Distance Ruler
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    let dragObj: THREE.Object3D | null = null;
    let dragStartPos: THREE.Vector3 | null = null;
    let dragBaseSnapshot: SavedBase | null = null;
    let dragInvalid = false;

    const findTopGroup = (obj: THREE.Object3D | null): THREE.Object3D | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur.parent && cur.parent !== baseGroup && cur.parent !== linksGroup) {
        cur = cur.parent;
      }
      return cur;
    };

    const pickTarget = (e: globalThis.PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      ray.setFromCamera(pointer, camera);
      const targets = [...pickableRef.current, ...linksGroup.children];
      const hits = ray.intersectObjects(targets, true);
      if (!hits.length) return null;
      return findTopGroup(hits[0].object);
    };

    const tintDragObj = (obj: THREE.Object3D, colliding: boolean) => {
      obj.traverse((ch) => {
        const mesh = ch as THREE.Mesh;
        const m = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (m && m.emissive) {
          if (mesh.userData.__origEmissiveHex === undefined) {
            mesh.userData.__origEmissiveHex = m.emissive.getHex();
            mesh.userData.__origEmissiveIntensity = m.emissiveIntensity;
          }
          if (colliding) {
            m.emissive.setHex(0xff2e55);
            m.emissiveIntensity = 0.65;
          } else {
            m.emissive.setHex(mesh.userData.__origEmissiveHex);
            m.emissiveIntensity = mesh.userData.__origEmissiveIntensity;
          }
        }
      });
    };

    const checkModuleCollision = (movedObj: THREE.Object3D) => {
      const r1 = ALL_MODULE_MAP[movedObj.userData.type]?.radius || 1.9;
      for (const other of pickableRef.current) {
        if (other === movedObj) continue;
        const r2 = ALL_MODULE_MAP[other.userData.type]?.radius || 1.9;
        const d = Math.hypot(
          other.position.x - movedObj.position.x,
          other.position.z - movedObj.position.z
        );
        if (d < (r1 + r2) * 0.88) return true;
      }
      return false;
    };

    const findCorridorCollisionIdx = (
      snapshot: SavedBase,
      movedKey: string,
      px: number,
      pz: number
    ) => {
      for (let i = 0; i < snapshot.links.length; i++) {
        const [k1, k2, kind = 'corridor'] = snapshot.links[i];
        if (kind !== 'corridor') continue;
        const p1 = snapshot.pos[k1];
        const p2 = snapshot.pos[k2];
        if (!p1 || !p2) continue;
        if (k1 !== movedKey && k2 !== movedKey) {
          if (distToCorridorLShape(px, pz, p1, p2) < 1.85) return i;
        } else {
          for (const [ok, op] of Object.entries(snapshot.pos)) {
            if (ok === k1 || ok === k2) continue;
            if (distToCorridorLShape(op.x, op.z, p1, p2) < 1.85) return i;
          }
        }
      }
      return -1;
    };

    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (e.button !== 0) return;

      // 3D Distance Ruler Mode
      if (measureRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        ray.setFromCamera(pointer, camera);
        if (ray.ray.intersectPlane(groundPlane, hitPoint)) {
          let snappedPt = hitPoint.clone();
          let reused = false;
          for (const mp of measurePtsRef.current) {
            if (Math.hypot(mp.x - hitPoint.x, mp.z - hitPoint.z) < 1.25) {
              snappedPt = mp.clone();
              reused = true;
              break;
            }
          }
          measurePtsRef.current.push(snappedPt);
          if (!reused) {
            const dot = new THREE.Mesh(
              new THREE.SphereGeometry(0.28, 12, 12),
              new THREE.MeshBasicMaterial({ color: 0xff682d })
            );
            dot.position.set(snappedPt.x, 0.25, snappedPt.z);
            measureGroup.add(dot);
          }
          const pts = measurePtsRef.current;
          if (pts.length % 2 === 0) {
            const a = pts[pts.length - 2];
            const b = pts[pts.length - 1];
            const dist = Math.hypot(b.x - a.x, b.z - a.z);
            const lineGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(a.x, 0.25, a.z),
              new THREE.Vector3(b.x, 0.25, b.z),
            ]);
            measureGroup.add(
              new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xff682d }))
            );
            measureGroup.add(
              makeDistSprite(`${dist.toFixed(1)} m`, (a.x + b.x) / 2, 1.2, (a.z + b.z) / 2)
            );
          }
        }
        return;
      }

      const picked = pickTarget(e);

      // Orthogonal Link Creation Mode
      const lm = linkModeRef.current;
      if (lm) {
        if (picked && picked.userData?.kind === 'module' && picked.userData?.posKey) {
          const modType = String(picked.userData.type);
          const posKey = String(picked.userData.posKey);
          if (lm.kind === 'corridor' && !PRESSURIZED_TYPES.has(modType)) {
            onToast(uiRef.current.linkCorridorDenied);
            return;
          }
          if (!lm.firstKey) {
            setLinkMode({ kind: lm.kind, firstKey: posKey });
          } else if (lm.firstKey !== posKey && baseRef.current) {
            const next = structuredClone(baseRef.current);
            const duplicate = next.links.some(
              ([a, b, k]) =>
                k === lm.kind &&
                ((a === lm.firstKey && b === posKey) || (a === posKey && b === lm.firstKey))
            );
            if (!duplicate) {
              next.links.push([lm.firstKey, posKey, lm.kind]);
              commitBase(next);
              onToast(uiRef.current.linkCreated);
            }
            setLinkMode(null);
          }
        }
        return;
      }

      if (!picked) {
        setSelected(null);
        return;
      }

      if (picked.userData?.kind === 'link') {
        setSelected({
          kind: 'link',
          type: 'corridor',
          linkIndex: picked.userData.linkIndex,
          linkKind: picked.userData.linkKind,
          x: 0,
          z: 0,
          deg: 0,
        });
        return;
      }

      if (picked.userData?.kind === 'module' && picked.userData?.posKey) {
        const key = String(picked.userData.posKey);
        const deg = Math.round((((picked.rotation.y * 180) / Math.PI) % 360 + 360) % 360);
        setSelected({
          kind: 'module',
          key,
          type: String(picked.userData.type),
          isExtra: Boolean(picked.userData.isExtra),
          x: picked.position.x,
          z: picked.position.z,
          deg,
        });

        dragObj = picked;
        dragStartPos = picked.position.clone();
        dragBaseSnapshot = baseRef.current ? structuredClone(baseRef.current) : null;
        dragInvalid = false;
        controls.enabled = false;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };

    const onPointerMove = (e: globalThis.PointerEvent) => {
      if (!dragObj || !dragBaseSnapshot) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      ray.setFromCamera(pointer, camera);
      if (ray.ray.intersectPlane(groundPlane, hitPoint)) {
        const nx = snapRef.current ? Math.round(hitPoint.x) : +hitPoint.x.toFixed(1);
        const nz = snapRef.current ? Math.round(hitPoint.z) : +hitPoint.z.toFixed(1);
        dragObj.position.set(nx, 0, nz);
        if (selRingRef.current) {
          selRingRef.current.position.set(nx, 0.06, nz);
        }

        const key = String(dragObj.userData.posKey);
        dragBaseSnapshot.pos[key] = { x: nx, z: nz, ry: dragObj.rotation.y };
        if (dragObj.userData.isExtra) {
          const ex = dragBaseSnapshot.extras.find((x) => x.key === key);
          if (ex) {
            ex.x = nx;
            ex.z = nz;
          }
        }

        const modCol = checkModuleCollision(dragObj);
        const linkColIdx = findCorridorCollisionIdx(dragBaseSnapshot, key, nx, nz);
        dragInvalid = modCol || linkColIdx >= 0;
        tintDragObj(dragObj, dragInvalid);
        rebuildLinks3D(dragBaseSnapshot, linkColIdx);

        const deg = Math.round((((dragObj.rotation.y * 180) / Math.PI) % 360 + 360) % 360);
        setSelected((prev) => (prev ? { ...prev, x: nx, z: nz, deg } : prev));
      }
    };

    const onPointerUp = (e: globalThis.PointerEvent) => {
      if (!dragObj) return;
      try {
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      const movedKey = String(dragObj.userData.posKey);
      if (dragInvalid && dragStartPos && baseRef.current) {
        const startX = dragStartPos.x;
        const startZ = dragStartPos.z;
        dragObj.position.set(startX, 0, startZ);
        if (selRingRef.current) {
          selRingRef.current.position.set(startX, 0.06, startZ);
        }
        tintDragObj(dragObj, false);
        rebuildLinks3D(baseRef.current);
        setSelected((prev) => (prev ? { ...prev, x: startX, z: startZ } : prev));
      } else if (dragBaseSnapshot && dragStartPos) {
        const movedDist = dragObj.position.distanceTo(dragStartPos);
        tintDragObj(dragObj, false);
        if (movedDist > 0.01) {
          const finalX = dragObj.position.x;
          const finalZ = dragObj.position.z;
          dragBaseSnapshot.pos[movedKey] = {
            x: finalX,
            z: finalZ,
            ry: dragObj.rotation.y,
          };
          if (dragObj.userData.isExtra) {
            const ex = dragBaseSnapshot.extras.find((item) => item.key === movedKey);
            if (ex) {
              ex.x = finalX;
              ex.z = finalZ;
              ex.ry = dragObj.rotation.y;
            }
          }
          commitBase(dragBaseSnapshot);
        }
      }

      dragObj = null;
      dragStartPos = null;
      dragBaseSnapshot = null;
      dragInvalid = false;
      controls.enabled = true;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      const nw = Math.max(1, container.clientWidth);
      const nh = Math.max(1, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
      baseGroupRef.current = null;
      linksGroupRef.current = null;
      selRingRef.current = null;
      measureGroupRef.current = null;
      pickableRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger resize cleanly when toggling fullscreen
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const container = containerRef.current;
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      if (!container || !renderer || !camera) return;
      const nw = Math.max(1, container.clientWidth);
      const nh = Math.max(1, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    return () => cancelAnimationFrame(id);
  }, [fullscreen]);

  // Keyboard shortcuts (R rotate, Delete/Backspace remove, 1/3/7/0 views, F fullscreen, Esc cancel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (validationModal) {
          setValidationModal(null);
          return;
        }
        if (linkModeRef.current) {
          setLinkMode(null);
          return;
        }
        if (measureRef.current) {
          setMeasureMode(false);
          clearMeasure3D();
          return;
        }
        if (fullscreen) {
          setFullscreen(false);
        }
        return;
      }

      if (e.code === 'KeyR' && selectedRef.current?.kind === 'module') {
        e.preventDefault();
        handleRotateSelected();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (e.code === 'KeyF') {
        e.preventDefault();
        setFullscreen((f) => !f);
        return;
      }
      if (e.key === '1') setCameraView(0, 6, 36);
      if (e.key === '3') setCameraView(36, 6, 0);
      if (e.key === '7') setCameraView(0, 44, 0.01);
      if (e.key === '0') setCameraView(22, 20, 27);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    fullscreen,
    validationModal,
    clearMeasure3D,
    handleRotateSelected,
    handleDeleteSelected,
    setCameraView,
  ]);

  const linkKindLabel = (kind: LinkKind) =>
    kind === 'power' ? ui.linkPower : kind === 'water' ? ui.linkWater : ui.linkCorridor;

  const visibleCategories = useMemo(
    () =>
      activeCat === 'all'
        ? EXTRA_CATEGORIES
        : EXTRA_CATEGORIES.filter((c) => c.id === activeCat),
    [activeCat]
  );

  const selectedLabel = selected
    ? selected.kind === 'link'
      ? `${ui.linkSelected} (${linkKindLabel(selected.linkKind || 'corridor')})`
      : ALL_MODULE_MAP[selected.type]?.name[locale] || selected.type
    : null;

  return (
    <div className="space-y-4 pb-8">
      {/* Top Action & Live Telemetry Strip */}
      <div className="qyzyl-glass-card flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-3.5">
        {/* Crew Stepper + Live KPIs */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-black/35 px-3 py-1.5">
            <Users className="size-3.5 text-[#FF682D]" />
            <span className="text-white/60">{ui.crew}:</span>
            <button
              type="button"
              onClick={() => handleChangeCrew(-1)}
              className="grid size-5 cursor-pointer place-items-center rounded-full border border-white/15 bg-white/6 text-white hover:border-[#FF682D]/60"
            >
              <Minus className="size-3" />
            </button>
            <span className="min-w-5 text-center font-mono font-bold text-white">{crew}</span>
            <button
              type="button"
              onClick={() => handleChangeCrew(1)}
              className="grid size-5 cursor-pointer place-items-center rounded-full border border-white/15 bg-white/6 text-white hover:border-[#FF682D]/60"
            >
              <Plus className="size-3" />
            </button>
            <span className="text-white/45">{ui.crewUnit}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px]">
            <span className="inline-flex items-center gap-1.5 text-white/80">
              <Weight className="size-3.5 text-[#FF682D]" />
              <span>{ui.kpiMass}:</span>
              <b className="text-white">{liveEval ? `${liveEval.massTonnes} т` : '—'}</b>
            </span>

            <span className="inline-flex items-center gap-1.5 text-white/80">
              <BatteryCharging
                className={`size-3.5 ${
                  !liveEval
                    ? 'text-white/40'
                    : liveEval.netKW >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                }`}
              />
              <span>{ui.kpiPower}:</span>
              <b
                className={
                  !liveEval
                    ? 'text-white/50'
                    : liveEval.netKW >= 0
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                }
              >
                {liveEval ? `${liveEval.netKW >= 0 ? '+' : ''}${liveEval.netKW} кВт` : '—'}
              </b>
            </span>

            <span className="inline-flex items-center gap-1.5 text-white/80">
              <Radiation className="size-3.5 text-amber-400" />
              <span>{ui.kpiRad}:</span>
              <b className="text-amber-300">
                {liveEval ? `${liveEval.radiationDoseMilliSv} мЗв` : '—'}
              </b>
            </span>

            <span className="inline-flex items-center gap-1.5 text-white/80">
              <ShieldCheck className="size-3.5 text-emerald-400" />
              <span>{ui.kpiSurv}:</span>
              <b className="text-white">{liveEval ? `${liveEval.survivalScore}%` : '—'}</b>
            </span>

            <span className="inline-flex items-center gap-1.5 text-white/65">
              <Box className="size-3.5 text-white/45" />
              <span>
                {totalModules} {ui.kpiModules.toLowerCase()}
              </span>
            </span>
          </div>
        </div>

        {/* Presets + Validate & Save + Clear */}
        <div className="flex flex-wrap items-center gap-2">
          <div data-tutor-target="habitat-presets" className="flex flex-wrap items-center gap-2 rounded-full">
            <button
              type="button"
              onClick={() => handleLoadPreset('outpost')}
              className="lg-btn h-8 rounded-full px-3 text-[11px]"
            >
              <span className="relative z-10">{ui.presetOutpost}</span>
            </button>
            <button
              type="button"
              onClick={() => handleLoadPreset('science')}
              className="lg-btn h-8 rounded-full px-3 text-[11px]"
            >
              <span className="relative z-10">{ui.presetScience}</span>
            </button>
          </div>
          <button
            type="button"
            data-tutor-target="habitat-validate-save"
            onClick={handleValidateAndSave}
            className="lg-btn-accent h-8 rounded-full px-4 text-[11.5px]"
          >
            <CheckCircle2 className="relative z-10 size-3.5" />
            <span className="relative z-10">{ui.btnValidateSave}</span>
          </button>
          <button
            type="button"
            onClick={handleClearBase}
            className="lg-btn h-8 rounded-full px-3 text-[11px] text-rose-300"
          >
            <Trash2 className="relative z-10 size-3.5" />
            <span className="relative z-10">{ui.btnClear}</span>
          </button>
        </div>
      </div>

      {/* Main Workspace: 3D Scene (Left) + Module Catalog Sidebar (Right) */}
      <div
        className={
          fullscreen
            ? 'fixed inset-0 z-[99975] grid grid-cols-1 bg-[#08090d] lg:grid-cols-[1fr_320px]'
            : 'grid gap-4 xl:grid-cols-[1fr_330px]'
        }
      >
        {/* 3D Viewport Card */}
        <section
          data-tutor-target="habitat-canvas"
          className={`relative flex flex-col overflow-hidden ${
            fullscreen
              ? 'h-dvh rounded-none'
              : 'qyzyl-glass-card h-[630px] rounded-3xl p-2.5'
          }`}
        >
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-[#090d14]">
            <CanvasErrorBoundary>
              <div ref={containerRef} className="size-full" />
            </CanvasErrorBoundary>

            {/* Top-left Camera & Tool Bar */}
            <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCameraView(0, 44, 0.01)}
                className="lg-btn h-8 rounded-full px-3 text-[11px]"
              >
                <span className="relative z-10">{ui.viewTop}</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraView(0, 6, 36)}
                className="lg-btn h-8 rounded-full px-3 text-[11px]"
              >
                <span className="relative z-10">{ui.viewFront}</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraView(22, 20, 27)}
                className="lg-btn h-8 rounded-full px-3 text-[11px]"
              >
                <span className="relative z-10">{ui.viewIso}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMeasureMode((on) => {
                    if (on) clearMeasure3D();
                    return !on;
                  });
                  setLinkMode(null);
                }}
                className={`${measureMode ? 'lg-btn-accent' : 'lg-btn'} h-8 rounded-full px-3 text-[11px]`}
              >
                <Ruler className="relative z-10 size-3.5" />
                <span className="relative z-10">
                  {measureMode ? ui.measureActive : ui.measureBtn}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSnapEnabled((s) => !s)}
                className="lg-btn h-8 rounded-full px-3 text-[11px]"
              >
                <Grid3X3 className="relative z-10 size-3.5 text-[#FF682D]" />
                <span className="relative z-10">{snapEnabled ? ui.snapOn : ui.snapOff}</span>
              </button>
            </div>

            {/* Top-right Fullscreen Button */}
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              title={fullscreen ? ui.exitFullscreenBtn : ui.fullscreenBtn}
              className="lg-icon-btn absolute top-3 right-3 z-20 rounded-full"
            >
              {fullscreen ? (
                <Minimize2 className="relative z-10 size-4" />
              ) : (
                <Maximize2 className="relative z-10 size-4" />
              )}
            </button>

            {/* Active Link Mode Banner */}
            {linkMode && (
              <div className="pointer-events-none absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-full border border-[#FF682D]/60 bg-[#170e0c]/95 px-4 py-1.5 text-xs font-semibold text-[#ffd8c8] shadow-xl backdrop-blur-md">
                {linkMode.firstKey
                  ? ui.linkPickSecond(linkKindLabel(linkMode.kind))
                  : ui.linkPickFirst(linkKindLabel(linkMode.kind))}
              </div>
            )}

            {/* Empty Canvas Hint Overlay */}
            {totalModules === 0 && !emptyHintDismissed && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
                <div className="pointer-events-auto relative max-w-md rounded-3xl border border-white/12 bg-[#0a0c12]/82 px-6 py-5 text-center backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => setEmptyHintDismissed(true)}
                    aria-label={locale === 'en' ? 'Close' : locale === 'kk' ? 'Жабу' : 'Закрыть'}
                    title={locale === 'en' ? 'Close' : locale === 'kk' ? 'Жабу' : 'Закрыть'}
                    className="lg-icon-btn !h-7 !w-7 absolute top-3 right-3 rounded-full"
                  >
                    <X className="relative z-10 size-3.5" />
                  </button>
                  {context.activeMission ? (
                    <>
                      <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/14 px-3 py-0.5 font-mono text-[11px] font-bold text-amber-200">
                        <span>🎓 {context.activeMission.code}</span>
                        {context.activeMission.title && (
                          <span className="font-sans font-medium text-amber-100/85">
                            · {context.activeMission.title}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-white/80">
                        {ui.emptyMissionHint(context.activeMission.code)}
                      </p>
                      <div className="mt-3.5 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate('academy')}
                          className="lg-btn h-8 rounded-full px-3.5 text-xs"
                        >
                          <span className="relative z-10">{ui.btnToMission}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTutor?.()}
                          className="lg-btn-accent h-8 rounded-full px-4 text-xs"
                        >
                          <Sparkles className="relative z-10 size-3.5" />
                          <span className="relative z-10">{ui.btnAskHint}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xs leading-relaxed text-white/75">{ui.emptyHint}</p>
                      <div className="mt-3.5 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadPreset('outpost')}
                          className="lg-btn h-8 rounded-full px-3.5 text-xs"
                        >
                          <span className="relative z-10">{ui.presetOutpost}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('optimization')}
                          className="lg-btn-accent h-8 rounded-full px-4 text-xs"
                        >
                          <Sparkles className="relative z-10 size-3.5" />
                          <span className="relative z-10">{ui.btnOpenAiOpt}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Bottom-left Selected Module Inspector HUD */}
            <div className="absolute right-3 bottom-3 left-3 z-20 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-white/14 bg-[#080a10]/85 px-3.5 py-2.5 text-xs backdrop-blur-xl">
                {selected ? (
                  <>
                    <div className="mr-1">
                      <div className="font-bold text-[#fff5f2]">{selectedLabel}</div>
                      {selected.kind === 'module' && (
                        <div className="font-mono text-[10.5px] text-white/60">
                          X: {selected.x.toFixed(1)} м · Z: {selected.z.toFixed(1)} м ·{' '}
                          {selected.deg}°
                        </div>
                      )}
                    </div>
                    {selected.kind === 'module' && (
                      <>
                        <button
                          type="button"
                          onClick={handleRotateSelected}
                          className="lg-btn h-8 rounded-full px-3 text-[11px]"
                        >
                          <RotateCw className="relative z-10 size-3.5 text-[#FF682D]" />
                          <span className="relative z-10">{ui.rotateBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleFocusSelected}
                          className="lg-btn h-8 rounded-full px-3 text-[11px]"
                        >
                          <Crosshair className="relative z-10 size-3.5" />
                          <span className="relative z-10">{ui.focusBtn}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="lg-btn h-8 rounded-full px-3 text-[11px] text-rose-300"
                    >
                      <Trash2 className="relative z-10 size-3.5" />
                      <span className="relative z-10">{ui.deleteBtn}</span>
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] text-white/55">{ui.selectedHint}</span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right Module Palette Panel */}
        <aside
          data-tutor-target="habitat-catalog"
          className={`flex flex-col overflow-hidden ${
            fullscreen
              ? 'h-dvh border-l border-white/10 bg-[#0a0c12]/95 p-4'
              : 'qyzyl-glass-card h-[630px] rounded-3xl p-4'
          }`}
        >
          <div className="shrink-0 border-b border-white/10 pb-3">
            <h2 className="text-sm font-bold text-[#fff5f2]">{ui.paletteTitle}</h2>
            <p className="mt-0.5 text-[11px] text-white/55">{ui.paletteSub}</p>
          </div>

          <div className="qyzyl-scroll mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            {/* Orthogonal 90° Conduits */}
            <div>
              <div className="mb-2 font-mono text-[10px] font-bold tracking-wider text-white/45 uppercase">
                {ui.linksSection}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      kind: 'corridor' as const,
                      label: ui.linkCorridor,
                      icon: <GitBranch className="size-4 text-slate-300" />,
                    },
                    {
                      kind: 'power' as const,
                      label: ui.linkPower,
                      icon: <Cable className="size-4 text-amber-400" />,
                    },
                    {
                      kind: 'water' as const,
                      label: ui.linkWater,
                      icon: <Droplets className="size-4 text-cyan-400" />,
                    },
                  ] as const
                ).map((item) => {
                  const active = linkMode?.kind === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => {
                        setMeasureMode(false);
                        clearMeasure3D();
                        setLinkMode((cur) =>
                          cur?.kind === item.kind ? null : { kind: item.kind, firstKey: null }
                        );
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-[11px] font-semibold transition-all ${
                        active
                          ? 'border-[#FF682D] bg-[#FF682D]/20 text-white shadow-[0_0_14px_rgba(255,104,45,0.3)]'
                          : 'border-white/10 bg-white/[0.03] text-white/80 hover:border-white/25 hover:bg-white/[0.07]'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Core Pressurized Domes */}
            <div>
              <div className="mb-2 font-mono text-[10px] font-bold tracking-wider text-white/45 uppercase">
                {ui.coreSection}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CORE_MODULES.map((m) => {
                  const cnt = base?.modules?.[m.id as CoreModuleType] || 0;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.desc[locale]}
                      onClick={() => handleAddCore(m.id as CoreModuleType)}
                      className="group relative flex cursor-pointer flex-col items-start justify-between rounded-2xl border border-white/12 bg-white/[0.04] p-2.5 text-left transition-all hover:border-[#FF682D]/55 hover:bg-[#FF682D]/12"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: m.color, boxShadow: `0 0 8px ${m.color}` }}
                        />
                        {cnt > 0 && (
                          <span className="rounded-full bg-[#FF682D]/25 px-1.5 font-mono text-[10px] font-bold text-[#ffb494]">
                            {cnt}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-[11px] leading-tight font-semibold text-[#fff5f2]">
                        {m.name[locale]}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveCat('all')}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                  activeCat === 'all'
                    ? 'border-[#FF682D]/60 bg-[#FF682D]/20 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white'
                }`}
              >
                {locale === 'en' ? 'All' : locale === 'kk' ? 'Барлығы' : 'Все'}
              </button>
              {EXTRA_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCat(cat.id)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                    activeCat === cat.id
                      ? 'border-[#FF682D]/60 bg-[#FF682D]/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white'
                  }`}
                >
                  {cat.title[locale]}
                </button>
              ))}
            </div>

            {/* Categorized Engineering Extra Modules */}
            {visibleCategories.map((cat) => (
              <div key={cat.id}>
                <div className="mb-2 font-mono text-[10px] font-bold tracking-wider text-white/45 uppercase">
                  {cat.title[locale]}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {cat.items.map((item) => {
                    const cnt = (base?.extras || []).filter((e) => e.type === item.id).length;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={item.desc[locale]}
                        onClick={() => handleAddExtra(item.id)}
                        className="flex cursor-pointer flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 text-left transition-all hover:border-[#FF682D]/50 hover:bg-[#FF682D]/10"
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: item.color,
                              boxShadow: `0 0 8px ${item.color}`,
                            }}
                          />
                          {cnt > 0 && (
                            <span className="rounded-full bg-[#FF682D]/25 px-1.5 font-mono text-[10px] font-bold text-[#ffb494]">
                              {cnt}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-[11.5px] leading-tight font-semibold text-[#fff5f2]">
                          {item.name[locale]}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-white/45">
                          {item.cap[locale]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Save & Engineering Validation Modal */}
      {validationModal && (
        <div
          className="fixed inset-0 z-[99985] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setValidationModal(null);
          }}
        >
          <div className="qyzyl-glass-card w-full max-w-md rounded-3xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {validationModal.ok ? (
                  <CheckCircle2 className="size-5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="size-5 text-amber-400" />
                )}
                <h3
                  className={`text-base font-bold ${
                    validationModal.ok ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {validationModal.ok ? ui.modalOkTitle : ui.modalErrTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setValidationModal(null)}
                className="lg-icon-btn rounded-full"
              >
                <X className="relative z-10 size-4" />
              </button>
            </div>

            {validationModal.ok ? (
              <p className="mt-3 text-xs leading-relaxed text-white/75">{ui.modalOkDesc}</p>
            ) : (
              <>
                <p className="mt-3 text-xs text-white/70">{ui.modalErrDesc}</p>
                <ul className="qyzyl-scroll mt-3 max-h-56 space-y-1.5 overflow-y-auto rounded-2xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {validationModal.errors.map((err, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1 size-1.5 shrink-0 rounded-full bg-rose-400" />
                      <span>{err}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setValidationModal(null)}
                className="lg-btn-accent h-9 rounded-full px-5 text-xs"
              >
                <span className="relative z-10">{ui.modalOkBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
