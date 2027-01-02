import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Chart from 'chart.js/auto';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Box,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radiation,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Terminal,
  Wind,
  Wrench,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { readSavedBase, type SavedBase } from '@legacy/base-store.js';
import {
  CORE_RING_COLORS,
  createCoreModule3D,
  createExtraModule3D,
  createOrthogonalLink3D,
} from '@legacy/mars-models-3d.js';
import type { Locale, RouteId } from '@/lib/i18n';
import { fixedRightChartTooltip, hideChartTooltip } from '@/lib/chart-tooltip';
import {
  readProjectState,
  writeProjectState,
  type TutorContextSnapshot,
} from '@/lib/project-store';
import {
  STRESS_SCENARIOS,
  STRESS_SCENARIO_LABELS,
  STRESS_UI,
  applyAutoFixToBase,
  runStressSimulation,
  type StressFixRecommendation,
  type StressScenarioId,
} from '@/lib/stress-engine';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import { LiquidSelect } from './LiquidSelect';

interface StressTestViewProps {
  locale: Locale;
  context: TutorContextSnapshot;
  onNavigate: (route: RouteId) => void;
  onContextChange: () => void;
  onOpenTutor: () => void;
  onToast: (msg: string) => void;
}

const SCENARIO_ICONS: Record<StressScenarioId, ReactNode> = {
  dust: <Wind className="size-4" />,
  radiation: <Radiation className="size-4" />,
  temperature: <Snowflake className="size-4" />,
  power: <ZapOff className="size-4" />,
  equipment: <Wrench className="size-4" />,
};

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

function createMarsRegolithTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6c3826';
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 160; i++) {
      const gx = Math.random() * 1024;
      const gy = Math.random() * 1024;
      const gr = 40 + Math.random() * 140;
      const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
      const warm = Math.random() > 0.45;
      g.addColorStop(0, warm ? 'rgba(142, 74, 46, 0.22)' : 'rgba(52, 24, 16, 0.26)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 32; i++) {
      const cx = Math.random() * 1024;
      const cy = Math.random() * 1024;
      const cr = 8 + Math.random() * 22;
      const cg = ctx.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
      cg.addColorStop(0, 'rgba(30, 14, 10, 0.30)');
      cg.addColorStop(0.72, 'rgba(155, 86, 56, 0.14)');
      cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 14000; i++) {
      const px = Math.random() * 1024;
      const py = Math.random() * 1024;
      const sz = Math.random() * 2 + 0.5;
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(186, 106, 70, 0.16)' : 'rgba(32, 15, 11, 0.22)';
      ctx.fillRect(px, py, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createDustSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 195, 145, 0.95)');
    grad.addColorStop(0.35, 'rgba(218, 118, 68, 0.55)');
    grad.addColorStop(1, 'rgba(120, 48, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

// ============================================================================
// Live 3D Catastrophe Canvas (mars-models-3d.js + FX + Strict Cleanup)
// ============================================================================
interface StressScene3DProps {
  base: SavedBase | null;
  scenario: StressScenarioId;
  secondScenario: '' | StressScenarioId;
  intensity: number;
  secondIntensity: number;
  blackout: boolean;
  fullscreen: boolean;
}

function StressScene3D({
  base,
  scenario,
  secondScenario,
  intensity,
  secondIntensity,
  blackout,
  fullscreen,
}: StressScene3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const baseGroupRef = useRef<THREE.Group | null>(null);
  const statusRingsRef = useRef<Array<{ mat: THREE.MeshBasicMaterial; baseColor: number }>>([]);
  const powerMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const powerBaseEmissiveRef = useRef<number[]>([]);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  // Live animation state mirror (zero scene rebuild when sliding intensity/scenario!)
  const fxRef = useRef({
    scenario,
    secondScenario,
    intensity,
    secondIntensity,
    blackout,
  });
  fxRef.current = { scenario, secondScenario, intensity, secondIntensity, blackout };

  const populateBaseMeshes = useCallback((saved: SavedBase | null) => {
    const group = baseGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      const ch = group.children.pop()!;
      disposeObject3D(ch);
    }

    const nextRings: Array<{ mat: THREE.MeshBasicMaterial; baseColor: number }> = [];
    const nextPowerMats: THREE.MeshStandardMaterial[] = [];

    if (saved) {
      const posMap = saved.pos || {};
      const coreEntries: Array<{ type: string; p: { x: number; z: number; ry?: number } }> = [];
      for (const type of ['living', 'research', 'storage']) {
        Object.entries(posMap)
          .filter(([k]) => k.startsWith(`${type}_`))
          .sort(([a], [b]) => Number(a.split('_')[1] || 0) - Number(b.split('_')[1] || 0))
          .forEach(([, p]) => {
            if (p) coreEntries.push({ type, p });
          });
      }

      coreEntries.forEach(({ type, p }, idx) => {
        const { group: g, statusRingMat } = createCoreModule3D(THREE, type, {
          isPrimary: idx === 0,
          ringColor: CORE_RING_COLORS[type],
          castShadow: true,
          powerMaterials: nextPowerMats,
        });
        g.position.set(p.x || 0, 0, p.z || 0);
        g.rotation.y = p.ry || 0;
        group.add(g);
        nextRings.push({ mat: statusRingMat, baseColor: CORE_RING_COLORS[type] });
      });

      (saved.extras || []).forEach((ex) => {
        const p = posMap[ex.key] || ex;
        const g = createExtraModule3D(THREE, ex.type, {
          castShadow: true,
          powerMaterials: nextPowerMats,
        });
        g.position.set(p.x || 0, 0, p.z || 0);
        g.rotation.y = p.ry || 0;
        group.add(g);
      });

      (saved.links || []).forEach(([k1, k2, kind = 'corridor']) => {
        const p1 = posMap[k1];
        const p2 = posMap[k2];
        if (!p1 || !p2) return;
        const linkGroup = createOrthogonalLink3D(THREE, p1, p2, {
          kind,
          corridorColor: CORE_RING_COLORS.corridor,
          castShadow: true,
          powerMaterials: nextPowerMats,
        });
        group.add(linkGroup);
      });
    }

    statusRingsRef.current = nextRings;
    powerMatsRef.current = nextPowerMats;
    powerBaseEmissiveRef.current = nextPowerMats.map((m) => m.emissiveIntensity ?? 0.65);

    // Auto-frame camera onto the base center so every module is always clearly visible
    if (saved && group.children.length > 0 && cameraRef.current && controlsRef.current) {
      const box = new THREE.Box3().setFromObject(group);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(10, Math.hypot(size.x, size.z) * 0.68);
      controlsRef.current.target.set(center.x, 1, center.z);
      cameraRef.current.position.set(
        center.x + radius * 1.15,
        Math.max(12, radius * 0.85),
        center.z + radius * 1.25
      );
      controlsRef.current.update();
    }
  }, []);

  // Rebuild meshes only when saved base changes
  useEffect(() => {
    populateBaseMeshes(base);
  }, [base, populateBaseMeshes]);

  // Mount Three.js scene ONCE with strict cleanup on unmount
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth || 640);
    const height = Math.max(240, container.clientHeight || 400);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1116);
    // Keep fog disabled (matching legacy stress-test.js) so the 3D base is ALWAYS 100% clear
    scene.fog = null;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 240);
    camera.position.set(18, 14, 20);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 8;
    controls.maxDistance = 95;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0x9bc6df, 0x2b1d19, 1.8);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xe8dcc8, 2.2);
    sun.position.set(-12, 24, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -32;
    sun.shadow.camera.right = 32;
    sun.shadow.camera.top = 32;
    sun.shadow.camera.bottom = -32;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const fxLight = new THREE.PointLight(0xff2e55, 0, 120);
    fxLight.position.set(0, 20, 0);
    scene.add(fxLight);

    // Martian regolith terrain (flat central base pad, rolling outer dunes)
    const marsTex = createMarsRegolithTexture();
    const groundGeo = new THREE.PlaneGeometry(140, 140, 64, 64);
    const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gPos.count; i++) {
      const x = gPos.getX(i);
      const y = gPos.getY(i);
      const dist = Math.hypot(x, y);
      const padBlend = Math.max(0, Math.min(1, (dist - 22) / 18));
      const h =
        (Math.sin(x * 0.11) * Math.cos(y * 0.11) * 1.4 +
          Math.sin(x * 0.27 + y * 0.19) * 0.55) *
        padBlend;
      gPos.setZ(i, h);
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: marsTex,
      color: 0xb86848,
      roughness: 0.96,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.16;
    ground.receiveShadow = true;
    scene.add(ground);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 64),
      new THREE.ShadowMaterial({ opacity: 0.42 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.145;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // Dust storm particle system
    const dustCount = 2800;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 130;
      dustPos[i * 3 + 1] = Math.random() * 22;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 130;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustTex = createDustSpriteTexture();
    const dustMat = new THREE.PointsMaterial({
      map: dustTex,
      color: 0xffa870,
      size: 0.85,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    const baseGroup = new THREE.Group();
    scene.add(baseGroup);
    baseGroupRef.current = baseGroup;
    populateBaseMeshes(base);

    let rafId = 0;
    let t = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      t += 0.016;
      controls.update();

      const {
        scenario: sc1,
        secondScenario: sc2,
        intensity: k1,
        secondIntensity: k2,
        blackout: isBlackout,
      } = fxRef.current;

      dustMat.opacity = 0;
      dustMat.size = 0.85;
      fxLight.intensity = 0;
      sun.intensity = 2.2;
      hemi.intensity = 1.8;
      hemi.color.setHex(0x9bc6df);
      (scene.background as THREE.Color).setHex(0x0b1116);

      const pMats = powerMatsRef.current;
      const pBase = powerBaseEmissiveRef.current;
      for (let i = 0; i < pMats.length; i++) {
        pMats[i].emissiveIntensity = isBlackout ? 0.04 : pBase[i];
      }
      statusRingsRef.current.forEach((sr) => {
        sr.mat.color.setHex(isBlackout ? 0xef4444 : sr.baseColor);
      });

      const active: Array<[StressScenarioId, number]> = [[sc1, Math.max(0.1, Math.min(1, k1))]];
      if (sc2 && sc2 !== sc1) {
        active.push([sc2, Math.max(0.1, Math.min(1, k2))]);
      }

      for (const [sc, sk] of active) {
        if (sc === 'dust') {
          const chaos = sk * sk;
          const gust = 1 + chaos * 0.16 * Math.sin(t * 1.1);
          (scene.background as THREE.Color).setHex(sk > 0.85 ? 0x3b1d10 : 0x26150d);
          sun.intensity = Math.min(sun.intensity, Math.max(1.35, 2.2 - sk * 0.65));
          hemi.intensity = Math.min(hemi.intensity, Math.max(1.45, 1.8 - sk * 0.3));
          dustMat.opacity = Math.max(dustMat.opacity, Math.min(0.62, 0.22 + sk * 0.38));
          dustMat.size = Math.max(dustMat.size, 0.55 + chaos * 0.4);
          if (fxLight.intensity < chaos * 1.2) {
            fxLight.color.setHex(0xff6b2e);
            fxLight.intensity = chaos * 1.2;
          }
          const arr = (dustGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
          const windX = (0.14 + sk * 0.55 + chaos * 1.1) * gust;
          const windZ = 0.06 + sk * 0.12 + chaos * 0.2;
          const waveY = 0.02 + chaos * 0.07;
          const waveZ = 0.01 + chaos * 0.04;
          for (let i = 0; i < dustCount; i++) {
            const ix = i * 3;
            arr[ix] += windX;
            arr[ix + 1] += Math.sin(t * 1.4 + i * 0.37) * waveY;
            arr[ix + 2] += windZ + Math.cos(t * 1.2 + i * 0.29) * waveZ;
            if (arr[ix] > 65) arr[ix] = -65;
            if (arr[ix] < -65) arr[ix] = 65;
            if (arr[ix + 1] > 22) arr[ix + 1] = 0.5;
            if (arr[ix + 1] < 0) arr[ix + 1] = 21.5;
            if (arr[ix + 2] > 65) arr[ix + 2] = -65;
            if (arr[ix + 2] < -65) arr[ix + 2] = 65;
          }
          dustGeo.attributes.position.needsUpdate = true;
        }
        if (sc === 'radiation') {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6);
          fxLight.color.setHex(0xff2e55);
          fxLight.intensity = Math.max(fxLight.intensity, (1.8 + sk * 3.8) * (0.6 + 0.4 * pulse));
          statusRingsRef.current.forEach((sr) => {
            sr.mat.color.setHex(pulse > 0.5 ? 0xff2e55 : sr.baseColor);
          });
        }
        if (sc === 'temperature') {
          (scene.background as THREE.Color).setHex(0x0a1c2b);
          hemi.color.setHex(0x67e8f9);
          sun.intensity = Math.min(sun.intensity, 1.45);
        }
        if (sc === 'power') {
          const flicker = Math.sin(t * 18) > 0.6 - sk * 0.4 ? 0.1 : 0.78;
          sun.intensity = Math.min(sun.intensity, Math.max(0.25, 1.4 - sk * 1.0));
          hemi.intensity = Math.min(hemi.intensity, Math.max(0.35, 1.3 - sk * 0.85));
          for (let i = 0; i < pMats.length; i++) {
            pMats[i].emissiveIntensity = pBase[i] * flicker * (1 - sk * 0.72);
          }
          statusRingsRef.current.forEach((sr) => {
            sr.mat.color.setHex(flicker < 0.3 ? 0xef4444 : 0xfacc15);
          });
        }
        if (sc === 'equipment') {
          const pulse = 0.5 + 0.5 * Math.sin(t * 9);
          fxLight.color.setHex(0xf59e0b);
          fxLight.intensity = Math.max(fxLight.intensity, (1.5 + sk * 3.5) * pulse);
          statusRingsRef.current.forEach((sr) => {
            sr.mat.color.setHex(pulse > 0.5 ? 0xf59e0b : sr.baseColor);
          });
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(200, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      marsTex.dispose();
      dustTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      baseGroupRef.current = null;
      statusRingsRef.current = [];
      powerMatsRef.current = [];
      powerBaseEmissiveRef.current = [];
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const container = hostRef.current;
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      if (!container || !renderer || !camera) return;
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(200, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    return () => cancelAnimationFrame(id);
  }, [fullscreen]);

  return <div ref={hostRef} className="size-full" />;
}

// ============================================================================
// Main StressTestView Component
// ============================================================================
export function StressTestView({
  locale,
  context,
  onNavigate,
  onContextChange,
  onOpenTutor,
  onToast,
}: StressTestViewProps) {
  const ui = STRESS_UI[locale];
  const scLabels = STRESS_SCENARIO_LABELS[locale];

  const [base, setBase] = useState<SavedBase | null>(() => readSavedBase());
  const [scenario, setScenario] = useState<StressScenarioId>(() => {
    const s = context.scenario as StressScenarioId;
    return STRESS_SCENARIOS.includes(s) ? s : 'dust';
  });
  const [secondScenario, setSecondScenario] = useState<'' | StressScenarioId>(() => {
    const s2 = context.secondScenario as StressScenarioId;
    return STRESS_SCENARIOS.includes(s2) && s2 !== context.scenario ? s2 : '';
  });
  const [intensityPct, setIntensityPct] = useState<number>(
    () => Math.round(Math.max(10, Math.min(100, (context.intensity || 0.65) * 100)) / 5) * 5
  );
  const [secondIntensityPct, setSecondIntensityPct] = useState<number>(
    () => Math.round(Math.max(10, Math.min(100, (context.secondIntensity || 0.6) * 100)) / 5) * 5
  );
  const [durationH, setDurationH] = useState<number>(() =>
    Math.max(1, Math.min(72, context.durationH || 24))
  );
  const [crew, setCrew] = useState<number>(() => Math.max(2, Math.min(24, context.crew || 6)));
  const [powerSave, setPowerSave] = useState<boolean>(() => Boolean(readProjectState().stress?.powerSave));
  const [prevScore, setPrevScore] = useState<number | null>(null);

  // Timeline playback state (collapsed until user clicks "Запустить таймлайн")
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hour, setHour] = useState(0);
  const [speed, setSpeed] = useState<'1' | '2' | '4'>('1');
  const [fullscreen, setFullscreen] = useState(false);

  const tlCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const battCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const radCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const resCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tlChartRef = useRef<Chart | null>(null);
  const barChartRef = useRef<Chart | null>(null);
  const battChartRef = useRef<Chart | null>(null);
  const energyChartRef = useRef<Chart | null>(null);
  const radChartRef = useRef<Chart | null>(null);
  const resChartRef = useRef<Chart | null>(null);

  // Sync saved base if changed externally
  useEffect(() => {
    setBase(readSavedBase());
  }, [context.savedBase?.savedAt]);

  // Persist stress parameters to shared project-store.ts so QYZYL AI & Overview stay synced!
  useEffect(() => {
    const proj = readProjectState();
    proj.habitat.crew = crew;
    proj.resources.crew = crew;
    proj.stress = {
      scenario,
      secondScenario: secondScenario === scenario ? '' : secondScenario,
      intensity: intensityPct / 100,
      secondIntensity: secondIntensityPct / 100,
      durationH,
      powerSave,
    };
    writeProjectState(proj);
    onContextChange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, secondScenario, intensityPct, secondIntensityPct, durationH, crew, powerSave]);

  const customRadMSvDay = useMemo(() => {
    if (!context.site.isCustom || context.site.elevationM == null) return null;
    return Math.max(
      0.45,
      Math.min(1.05, +(0.64 + (context.site.elevationM / 1000) * 0.012).toFixed(2))
    );
  }, [context.site.isCustom, context.site.elevationM]);

  // Compute live stress simulation
  const sim = useMemo(() => {
    if (!base) return null;
    return runStressSimulation({
      base,
      crew,
      scenario,
      secondScenario: secondScenario === scenario ? '' : secondScenario,
      intensity: intensityPct / 100,
      secondIntensity: secondIntensityPct / 100,
      durationH,
      siteId: context.siteId,
      siteRadMSvDay: customRadMSvDay,
      powerSave,
      locale,
    });
  }, [
    base,
    crew,
    scenario,
    secondScenario,
    intensityPct,
    secondIntensityPct,
    durationH,
    context.siteId,
    customRadMSvDay,
    powerSave,
    locale,
  ]);

  // Persist compact stress-test summary into shared project-store so QYZYL AI Mentor sees live outcomes
  const lastStressSigRef = useRef('');
  useEffect(() => {
    if (!sim) return;
    const minBattPct = sim.timeline.battSeries.length
      ? Math.round(Math.min(...sim.timeline.battSeries))
      : 100;
    const cumRad = sim.timeline.radSeries.length
      ? Number(sim.timeline.radSeries[sim.timeline.radSeries.length - 1].toFixed(3))
      : sim.evaluation.radiationDoseMilliSv;
    const critEvents = sim.events
      .filter((e) => e.level === 'critical' || e.level === 'warn')
      .slice(0, 6)
      .map((e) => ({ hour: e.hour, level: e.level, message: e.message }));
    const secSc = secondScenario === scenario ? '' : secondScenario;
    const sig = `${scenario}|${secSc}|${intensityPct}|${secondIntensityPct}|${durationH}|${crew}|${powerSave}|${sim.survivalScore}|${minBattPct}|${cumRad}|${sim.evaluation.netKW}|${sim.issues.length}`;
    if (sig === lastStressSigRef.current) return;
    lastStressSigRef.current = sig;

    const proj = readProjectState();
    proj.lastStressTest = {
      scenario,
      secondScenario: secSc,
      scenarioLabel: sim.scenarioLabel,
      intensity: intensityPct / 100,
      secondIntensity: secondIntensityPct / 100,
      durationH,
      crew,
      powerSave,
      survivalScore: sim.survivalScore,
      minBatteryPct: minBattPct,
      cumulativeRadMSv: cumRad,
      hoursToPowerLoss: sim.evaluation.hoursToPowerLoss,
      netKW: sim.evaluation.netKW,
      equipmentAvailablePct: sim.equipmentAvailablePct,
      issues: sim.issues.slice(0, 5),
      criticalEvents: critEvents,
      updatedAt: new Date().toISOString(),
    };
    writeProjectState(proj);
    onContextChange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim]);

  // Clamp hour when duration shrinks
  useEffect(() => {
    setHour((h) => Math.min(h, durationH));
  }, [durationH]);

  // Timeline animation loop
  useEffect(() => {
    if (!playing || !sim) return;
    const msPerHour = Math.round(320 / Number(speed));
    const timer = window.setInterval(() => {
      setHour((cur) => {
        if (cur >= durationH) {
          setPlaying(false);
          return durationH;
        }
        return cur + 1;
      });
    }, msPerHour);
    return () => window.clearInterval(timer);
  }, [playing, speed, durationH, sim]);

  // Keyboard F (fullscreen) & Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFullscreen((f) => !f);
      } else if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  // Build / update all 6 stress-test charts with crisp legend spacing, battery max=100, and strict cleanup
  useEffect(() => {
    tlChartRef.current?.destroy();
    tlChartRef.current = null;
    barChartRef.current?.destroy();
    barChartRef.current = null;
    battChartRef.current?.destroy();
    battChartRef.current = null;
    energyChartRef.current?.destroy();
    energyChartRef.current = null;
    radChartRef.current?.destroy();
    radChartRef.current = null;
    resChartRef.current?.destroy();
    resChartRef.current = null;

    if (!sim) return;

    // Shared crisp legend configuration: perfect round 7x7 circle + clean gap before text
    const makeLegend = () => ({
      align: 'center' as const,
      labels: {
        color: '#e6ddd9',
        font: { size: 11, weight: 500 as const },
        usePointStyle: true,
        pointStyle: 'circle' as const,
        boxWidth: 7,
        boxHeight: 7,
        padding: 18,
        generateLabels: (ch: Chart) =>
          ch.data.datasets.map((ds, i) => ({
            text: `  ${ds.label || ''}`,
            fontColor: '#e6ddd9',
            fillStyle: String(ds.borderColor || ds.backgroundColor || '#FF682D'),
            strokeStyle: 'rgba(255,255,255,0.35)',
            lineWidth: 1,
            hidden: !ch.isDatasetVisible(i),
            datasetIndex: i,
            pointStyle: 'circle' as const,
          })),
      },
    });

    // 1. Combined 3-axis Timeline chart (only created when timeline panel is opened)
    if (timelineOpen && tlCanvasRef.current) {
      tlChartRef.current = new Chart(tlCanvasRef.current, {
        type: 'line',
        data: {
          labels: sim.timeline.hours,
          datasets: [
            {
              label: ui.legendBatt,
              data: sim.timeline.battSeries,
              yAxisID: 'y',
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              pointBackgroundColor: '#38bdf8',
              fill: true,
              tension: 0.35,
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
            {
              label: ui.legendGen,
              data: sim.timeline.genSeries,
              yAxisID: 'y1',
              borderColor: '#4ade80',
              backgroundColor: 'rgba(74, 222, 128, 0.08)',
              pointBackgroundColor: '#4ade80',
              fill: false,
              tension: 0.35,
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
            {
              label: ui.legendRad,
              data: sim.timeline.radSeries,
              yAxisID: 'y2',
              borderColor: '#f87171',
              backgroundColor: 'rgba(248, 113, 113, 0.10)',
              pointBackgroundColor: '#f87171',
              fill: false,
              tension: 0.35,
              borderWidth: 2,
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
            legend: makeLegend(),
            tooltip: { enabled: false, external: fixedRightChartTooltip },
          },
          scales: {
            x: {
              ticks: { color: '#8a807c', maxTicksLimit: 9, font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.04)' },
            },
            y: {
              position: 'left',
              min: 0,
              max: 100,
              ticks: { color: '#7dd3fc', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
            y1: {
              position: 'right',
              beginAtZero: true,
              ticks: { color: '#86efac', font: { size: 10 } },
              grid: { drawOnChartArea: false },
            },
            y2: {
              position: 'right',
              beginAtZero: true,
              display: false,
            },
          },
        },
      });
    }

    // 2. Generation vs Load Bar Chart (#stress-chart) with surplus/deficit + reactor tooltip
    if (barCanvasRef.current) {
      const netKW = Number((sim.evaluation.generationKW - sim.evaluation.loadKW).toFixed(1));
      const hasReactor = (sim.evaluation.modules.kilopower || 0) > 0;
      const siteLabel = context.siteHeaderLabel;

      barChartRef.current = new Chart(barCanvasRef.current, {
        type: 'bar',
        data: {
          labels: [ui.barGenLabel, ui.barLoadLabel],
          datasets: [
            {
              label: 'кВт',
              data: [sim.evaluation.generationKW, sim.evaluation.loadKW],
              backgroundColor: ['#4ade80', '#FF682D'],
              borderColor: ['#4ade80', '#FF682D'],
              borderRadius: 10,
              maxBarThickness: 72,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: false,
              external: fixedRightChartTooltip,
              callbacks: {
                label: (ctx) => `${ctx.label}: ${ctx.parsed.y} ${locale === 'en' ? 'kW' : 'кВт'}`,
                afterBody: () => {
                  const lines = [
                    netKW >= 0 ? ui.barSurplus(netKW) : ui.barDeficit(netKW),
                  ];
                  if (hasReactor) lines.push(ui.barReactorNote);
                  lines.push(ui.barSiteNote(siteLabel));
                  return lines;
                },
              },
            },
          },
          scales: {
            x: {
              ticks: { color: '#e6ddd9', font: { size: 11, weight: 600 } },
              grid: { display: false },
            },
            y: {
              beginAtZero: true,
              ticks: { color: '#9c928e', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
          },
        },
      });
    }

    // 3. Dedicated Battery Charge Over Time (%) chart (max: 100)
    if (battCanvasRef.current) {
      battChartRef.current = new Chart(battCanvasRef.current, {
        type: 'line',
        data: {
          labels: sim.timeline.hours,
          datasets: [
            {
              label: ui.legendBatt,
              data: sim.timeline.battSeries,
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              pointBackgroundColor: '#38bdf8',
              fill: true,
              tension: 0.35,
              borderWidth: 2.2,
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
            legend: makeLegend(),
            tooltip: { enabled: false, external: fixedRightChartTooltip },
          },
          scales: {
            x: {
              ticks: { color: '#8a807c', maxTicksLimit: 8, font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.04)' },
            },
            y: {
              min: 0,
              max: 100,
              ticks: { color: '#7dd3fc', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
          },
        },
      });
    }

    // 4. Hourly Power Balance (Generation vs Load kW)
    if (energyCanvasRef.current) {
      energyChartRef.current = new Chart(energyCanvasRef.current, {
        type: 'line',
        data: {
          labels: sim.timeline.hours,
          datasets: [
            {
              label: ui.legendGen,
              data: sim.timeline.genSeries,
              borderColor: '#4ade80',
              backgroundColor: 'rgba(74, 222, 128, 0.12)',
              pointBackgroundColor: '#4ade80',
              fill: true,
              tension: 0.35,
              borderWidth: 2.2,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
            {
              label: ui.legendLoad,
              data: sim.timeline.loadSeries,
              borderColor: '#FF682D',
              pointBackgroundColor: '#FF682D',
              borderDash: [5, 4],
              fill: false,
              tension: 0.1,
              borderWidth: 2,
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
            legend: makeLegend(),
            tooltip: { enabled: false, external: fixedRightChartTooltip },
          },
          scales: {
            x: {
              ticks: { color: '#8a807c', maxTicksLimit: 7, font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.04)' },
            },
            y: {
              beginAtZero: true,
              ticks: { color: '#9c928e', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
          },
        },
      });
    }

    // 5. Cumulative Radiation Dose vs 2.0 mSv Threshold
    if (radCanvasRef.current) {
      radChartRef.current = new Chart(radCanvasRef.current, {
        type: 'line',
        data: {
          labels: sim.timeline.hours,
          datasets: [
            {
              label: ui.legendRad,
              data: sim.timeline.radSeries,
              borderColor: '#f87171',
              backgroundColor: 'rgba(248, 113, 113, 0.16)',
              pointBackgroundColor: '#f87171',
              fill: true,
              tension: 0.35,
              borderWidth: 2.2,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
            {
              label: ui.legendRadLimit,
              data: sim.timeline.hours.map(() => 2.0),
              borderColor: '#fbbf24',
              pointBackgroundColor: '#fbbf24',
              borderDash: [5, 4],
              fill: false,
              borderWidth: 1.8,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: makeLegend(),
            tooltip: { enabled: false, external: fixedRightChartTooltip },
          },
          scales: {
            x: {
              ticks: { color: '#8a807c', maxTicksLimit: 7, font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.04)' },
            },
            y: {
              beginAtZero: true,
              ticks: { color: '#fca5a5', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
          },
        },
      });
    }

    // 6. Resource Autonomy (Days)
    if (resCanvasRef.current) {
      resChartRef.current = new Chart(resCanvasRef.current, {
        type: 'bar',
        data: {
          labels: [ui.resWater, ui.resO2, ui.resFood],
          datasets: [
            {
              label: ui.daysUnit,
              data: [sim.resourcesDays.water, sim.resourcesDays.oxygen, sim.resourcesDays.food],
              backgroundColor: ['#38bdf8', '#4ade80', '#FF682D'],
              borderRadius: 8,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { enabled: false, external: fixedRightChartTooltip },
          },
          scales: {
            x: {
              beginAtZero: true,
              ticks: { color: '#9c928e', font: { size: 10 } },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
            y: {
              ticks: { color: '#e6ddd9', font: { size: 11 } },
              grid: { display: false },
            },
          },
        },
      });
    }

    return () => {
      hideChartTooltip();
      tlChartRef.current?.destroy();
      tlChartRef.current = null;
      barChartRef.current?.destroy();
      barChartRef.current = null;
      battChartRef.current?.destroy();
      battChartRef.current = null;
      energyChartRef.current?.destroy();
      energyChartRef.current = null;
      radChartRef.current?.destroy();
      radChartRef.current = null;
      resChartRef.current?.destroy();
      resChartRef.current = null;
    };
  }, [sim, ui, locale, context.siteHeaderLabel, timelineOpen]);

  // Highlight active timeline hour dot across 3-axis timeline, battery, energy, and radiation charts
  useEffect(() => {
    if (!sim) return;
    const len = sim.timeline.hours.length;
    const h = Math.max(0, Math.min(len - 1, hour));

    const applyMultiDots = (ch: Chart | null, baseColors: string[]) => {
      if (!ch) return;
      ch.data.datasets.forEach((rawDs, dIdx) => {
        const baseCol = baseColors[dIdx] || '#38bdf8';
        const ds = rawDs as unknown as {
          pointRadius: number[];
          pointBackgroundColor: string[];
        };
        ds.pointRadius = Array.from({ length: len }, (_, idx) => (idx === h ? 5.5 : 0));
        ds.pointBackgroundColor = Array.from({ length: len }, (_, idx) =>
          idx === h ? '#facc15' : baseCol
        );
      });
      ch.update('none');
    };

    applyMultiDots(tlChartRef.current, ['#38bdf8', '#4ade80', '#f87171']);
    applyMultiDots(battChartRef.current, ['#38bdf8']);
    applyMultiDots(energyChartRef.current, ['#4ade80', '#FF682D']);
    applyMultiDots(radChartRef.current, ['#f87171', '#fbbf24']);
  }, [hour, sim, timelineOpen]);

  const handleApplyFix = (rec: StressFixRecommendation) => {
    if (!base || !sim) return;
    setPrevScore(sim.survivalScore);
    const updated = applyAutoFixToBase(base, rec);
    setBase(updated);
    onContextChange();
    onToast(ui.fixedToast(rec.fixLabel));
  };

  const curBattPct = sim ? (sim.timeline.battSeries[hour] ?? 100) : 100;
  const curNetKW = sim ? (sim.timeline.netSeries[hour] ?? 0) : 0;
  const isBlackout = Boolean(sim && curBattPct === 0);

  const secondOptions = useMemo(
    () => [
      { value: '', label: ui.none },
      ...STRESS_SCENARIOS.filter((id) => id !== scenario).map((id) => ({
        value: id,
        label: scLabels[id],
      })),
    ],
    [scenario, scLabels, ui.none]
  );

  const scoreTone = !sim
    ? 'text-white/50'
    : sim.survivalScore >= 75
      ? 'text-emerald-400'
      : sim.survivalScore >= 45
        ? 'text-amber-300'
        : 'text-rose-400';

  const scoreStatusText = !sim
    ? ''
    : sim.survivalScore >= 75
      ? ui.statusStable
      : sim.survivalScore >= 45
        ? ui.statusRisk
        : ui.statusCritical;

  return (
    <div className="space-y-5 pb-10">
      {/* 1. Scenario & Parameters Control Panel */}
      <section data-tutor-target="stress-controls" className="qyzyl-glass-card rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#fff5f2]">
              <Activity className="size-4 text-[#FF682D]" />
              {ui.configTitle}
            </h2>
            <p className="mt-0.5 text-xs text-white/55">{ui.configSub}</p>
          </div>
          <span className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-white/75">
            {context.siteHeaderLabel}
          </span>
        </div>

        {/* 5 Disaster Scenario Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {STRESS_SCENARIOS.map((id) => {
            const active = scenario === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setScenario(id);
                  if (secondScenario === id) setSecondScenario('');
                  setHour(0);
                  setPlaying(false);
                }}
                className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-xs font-semibold transition-all ${
                  active
                    ? 'border-[#FF682D]/70 bg-[#FF682D]/18 text-white shadow-[0_0_20px_rgba(255,104,45,0.24)]'
                    : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <span className={active ? 'text-[#FF682D]' : 'text-white/45'}>
                  {SCENARIO_ICONS[id]}
                </span>
                <span className="leading-snug">{scLabels[id]}</span>
              </button>
            );
          })}
        </div>

        {/* Sliders + Secondary Disaster Controls */}
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {/* Primary Intensity */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-white/60">{ui.intensity1}</span>
              <span className="font-mono font-bold text-[#FF682D]">{intensityPct}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={intensityPct}
              onChange={(e) => setIntensityPct(Number(e.target.value))}
              className="qyzyl-slider"
              style={{
                background: `linear-gradient(90deg, #FF682D ${((intensityPct - 10) / 90) * 100}%, rgba(255,255,255,0.12) 0%)`,
              }}
            />
          </div>

          {/* Duration */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-white/60">{ui.duration}</span>
              <span className="font-mono font-bold text-[#fff5f2]">
                {durationH} {ui.hourUnit}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={72}
              step={1}
              value={durationH}
              onChange={(e) => setDurationH(Number(e.target.value))}
              className="qyzyl-slider"
              style={{
                background: `linear-gradient(90deg, #FF682D ${((durationH - 1) / 71) * 100}%, rgba(255,255,255,0.12) 0%)`,
              }}
            />
          </div>

          {/* Crew */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-white/60">{ui.crew}</span>
              <span className="font-mono font-bold text-[#fff5f2]">
                {crew} {ui.crewUnit}
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={24}
              step={1}
              value={crew}
              onChange={(e) => setCrew(Number(e.target.value))}
              className="qyzyl-slider"
              style={{
                background: `linear-gradient(90deg, #FF682D ${((crew - 2) / 22) * 100}%, rgba(255,255,255,0.12) 0%)`,
              }}
            />
          </div>

          {/* Second Scenario (Custom Dark Glass Dropdown) */}
          <div>
            <div className="mb-1.5 text-xs text-white/60">{ui.secondEvent}</div>
            <LiquidSelect
              value={secondScenario}
              options={secondOptions}
              onChange={(val) => setSecondScenario(val as '' | StressScenarioId)}
            />
          </div>

          {/* Second Event Intensity */}
          <div className={secondScenario ? 'opacity-100' : 'opacity-45'}>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-white/60">{ui.intensity2}</span>
              <span className="font-mono font-bold text-[#FF682D]">
                {secondScenario ? `${secondIntensityPct}%` : '—'}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              disabled={!secondScenario}
              value={secondIntensityPct}
              onChange={(e) => setSecondIntensityPct(Number(e.target.value))}
              className="qyzyl-slider"
              style={{
                background: secondScenario
                  ? `linear-gradient(90deg, #FF682D ${((secondIntensityPct - 10) / 90) * 100}%, rgba(255,255,255,0.12) 0%)`
                  : 'rgba(255,255,255,0.10)',
              }}
            />
          </div>
        </div>

        {/* Power-save Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-white/80">
            <input
              type="checkbox"
              checked={powerSave}
              onChange={(e) => setPowerSave(e.target.checked)}
              className="size-4 accent-[#FF682D]"
            />
            <span>{ui.powerSave}</span>
          </label>
        </div>
      </section>

      {/* 2. Live 3D Catastrophe Simulation Card */}
      <section
        className={
          fullscreen
            ? 'fixed inset-0 z-[99975] flex flex-col bg-[#08090d] p-4'
            : 'qyzyl-glass-card overflow-hidden rounded-3xl p-4'
        }
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#fff5f2]">{ui.sceneTitle}</h3>
            <p className="mt-0.5 text-xs text-white/55">{ui.sceneSub}</p>
          </div>
          <div className="flex items-center gap-2">
            {sim && (
              <span className="hidden rounded-full border border-[#FF682D]/35 bg-[#FF682D]/14 px-3 py-1 font-mono text-[11px] font-semibold text-[#ffb494] sm:inline-block">
                {sim.scenarioLabel}
              </span>
            )}
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              title={ui.fullscreenTitle}
              className="lg-icon-btn rounded-full"
            >
              {fullscreen ? (
                <Minimize2 className="relative z-10 size-4" />
              ) : (
                <Maximize2 className="relative z-10 size-4" />
              )}
            </button>
          </div>
        </div>

        <div
          data-tutor-target="stress-3d"
          className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#090d14] ${
            fullscreen ? 'min-h-0 flex-1' : 'h-[400px]'
          }`}
        >
          <CanvasErrorBoundary>
            <StressScene3D
              base={base}
              scenario={scenario}
              secondScenario={secondScenario}
              intensity={intensityPct / 100}
              secondIntensity={secondIntensityPct / 100}
              blackout={isBlackout}
              fullscreen={fullscreen}
            />
          </CanvasErrorBoundary>

          {/* Clean Empty-State Overlay when no base is built yet */}
          {!base && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#080a10]/70 p-6 backdrop-blur-sm">
              <div
                data-tutor-target="stress-empty-cta"
                className="max-w-md rounded-3xl border border-white/14 bg-[#0b0d14]/90 p-6 text-center backdrop-blur-xl"
              >
                <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-[#FF682D]/35 bg-[#FF682D]/15 text-[#FF682D]">
                  <Box className="size-6" />
                </div>
                <h3 className="mt-3 text-base font-bold text-[#fff5f2]">{ui.emptyTitle}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-white/65">{ui.emptyDesc}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('ares')}
                    className={`${
                      context.activeMission ? 'lg-btn-accent' : 'lg-btn'
                    } h-9 rounded-full px-4 text-xs`}
                  >
                    <span className="relative z-10">{ui.btnDesigner}</span>
                  </button>
                  {context.activeMission ? (
                    <button
                      type="button"
                      onClick={onOpenTutor}
                      className="lg-btn h-9 rounded-full px-4 text-xs"
                    >
                      <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
                      <span className="relative z-10">
                        {locale === 'en'
                          ? 'Ask for a Hint'
                          : locale === 'kk'
                            ? 'Кеңес сұрау'
                            : 'Попросить подсказку'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('optimization')}
                      className="lg-btn-accent h-9 rounded-full px-5 text-xs"
                    >
                      <Sparkles className="relative z-10 size-3.5" />
                      <span className="relative z-10">{ui.btnOptimizer}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Dedicated Timeline Panel BELOW the 3D canvas: scrubber & 3-axis chart appear only after clicking Start Timeline */}
        {sim && (
          <div
            data-tutor-target="stress-timeline-btn"
            className="mt-3 rounded-2xl border border-white/10 bg-black/30 px-4 py-3"
          >
            {!timelineOpen ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setTimelineOpen(true);
                    if (hour >= durationH) setHour(0);
                    setPlaying(true);
                  }}
                  className="lg-btn-accent h-9 rounded-full px-5 text-xs"
                >
                  <Play className="relative z-10 size-3.5" />
                  <span className="relative z-10">{ui.btnPlay}</span>
                </button>
                <span className="text-xs text-white/50">{ui.chartTlSub}</span>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (playing) {
                          setPlaying(false);
                        } else {
                          if (hour >= durationH) setHour(0);
                          setPlaying(true);
                        }
                      }}
                      className="lg-btn-accent h-8 rounded-full px-4 text-xs"
                    >
                      {playing ? (
                        <Pause className="relative z-10 size-3.5" />
                      ) : (
                        <Play className="relative z-10 size-3.5" />
                      )}
                      <span className="relative z-10">{playing ? ui.btnPause : ui.btnPlay}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setHour(0);
                      }}
                      title={ui.btnReset}
                      className="lg-icon-btn rounded-full"
                    >
                      <RotateCcw className="relative z-10 size-3.5" />
                    </button>

                    <LiquidSegmentedControl<'1' | '2' | '4'>
                      role="radiogroup"
                      ariaLabel={ui.speedLabel}
                      value={speed}
                      onChange={setSpeed}
                      options={[
                        { value: '1', label: '1×' },
                        { value: '2', label: '2×' },
                        { value: '4', label: '4×' },
                      ]}
                      className="w-[112px]"
                      buttonClassName="h-6.5 font-mono text-[10.5px] font-bold"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-mono font-semibold text-[#fff5f2]">
                        {ui.tlInfo(hour, durationH, curBattPct, curNetKW)}
                      </span>
                      {isBlackout && (
                        <span className="rounded-full border border-rose-500/50 bg-rose-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                          BLACKOUT
                        </span>
                      )}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={durationH}
                      step={1}
                      value={hour}
                      onChange={(e) => {
                        setPlaying(false);
                        setHour(Number(e.target.value));
                      }}
                      className="qyzyl-slider"
                      style={{
                        background: `linear-gradient(90deg, #FF682D ${(hour / Math.max(1, durationH)) * 100}%, rgba(255,255,255,0.14) 0%)`,
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setTimelineOpen(false);
                    }}
                    title={
                      locale === 'en'
                        ? 'Close timeline'
                        : locale === 'kk'
                          ? 'Таймлайнды жабу'
                          : 'Свернуть таймлайн'
                    }
                    className="lg-icon-btn shrink-0 rounded-full"
                  >
                    <X className="relative z-10 size-3.5" />
                  </button>
                </div>

                {/* Combined 3-axis Timeline Chart (Battery % + Generation kW + Radiation mSv) */}
                <div
                  data-tutor-target="stress-chart-timeline"
                  className={fullscreen ? 'hidden' : 'rounded-2xl border-t border-white/8 pt-3'}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#fff5f2]">{ui.chartTlTitle}</span>
                    <span className="text-[11px] text-white/50">{ui.chartTlSub}</span>
                  </div>
                  <div className="h-[190px] w-full">
                    <canvas ref={tlCanvasRef} />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Survival Index Banner + One-Click Auto-Fix + KPIs + Charts + Event Log */}
      {sim && (
        <>
          {/* Survival Banner */}
          <section className="qyzyl-glass-card flex flex-col gap-4 rounded-3xl p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-[210px]">
              <div className="font-mono text-[10.5px] font-bold tracking-wider text-white/45 uppercase">
                {ui.survivalTitle}
              </div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className={`font-mono text-3xl font-extrabold ${scoreTone}`}>
                  {sim.survivalScore}%
                </span>
                <span className={`text-xs font-bold ${scoreTone}`}>{scoreStatusText}</span>
                {prevScore !== null && prevScore !== sim.survivalScore && (
                  <span
                    className={`font-mono text-xs font-semibold ${
                      sim.survivalScore >= prevScore ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    ({prevScore}% → {sim.survivalScore >= prevScore ? '+' : ''}
                    {sim.survivalScore - prevScore}%)
                  </span>
                )}
              </div>
            </div>

            <div className="flex-1 space-y-1.5 text-xs text-white/80">
              {sim.recommendations.length > 0 ? (
                sim.recommendations.map((rec, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                    <span>✦ {rec.text}</span>
                    <button
                      type="button"
                      data-tutor-target={i === 0 ? 'stress-autofix' : undefined}
                      onClick={() => handleApplyFix(rec)}
                      className="lg-btn-success h-9 shrink-0 rounded-full px-4 text-xs"
                    >
                      <Wrench className="relative z-10 size-3.5 text-emerald-300" />
                      <span className="relative z-10">
                        {ui.fixBtn}: <span className="font-bold text-white">{rec.fixLabel}</span>
                      </span>
                    </button>
                  </div>
                ))
              ) : (
                <div className="text-emerald-300">✦ {ui.allClearRec}</div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenTutor}
              className="lg-btn h-9 shrink-0 rounded-full px-4 text-xs"
            >
              <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
              <span className="relative z-10">{ui.btnAskAi}</span>
            </button>
          </section>

          {/* 5 KPI Cards */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="qyzyl-glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>{ui.kpiGen}</span>
                <Zap className="size-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-[#fff5f2]">
                {sim.evaluation.generationKW.toFixed(1)}{' '}
                <span className="text-xs font-normal text-white/50">
                  {locale === 'en' ? 'kW' : 'кВт'}
                </span>
              </div>
            </div>

            <div className="qyzyl-glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>{ui.kpiLoad}</span>
                <BatteryCharging className="size-3.5 text-[#FF682D]" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-[#fff5f2]">
                {sim.evaluation.loadKW.toFixed(1)}{' '}
                <span className="text-xs font-normal text-white/50">
                  {locale === 'en' ? 'kW' : 'кВт'}
                </span>
              </div>
            </div>

            <div className="qyzyl-glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>{ui.kpiNet}</span>
                <Activity className="size-3.5 text-sky-400" />
              </div>
              <div
                className={`mt-1.5 font-mono text-xl font-bold ${
                  sim.evaluation.netKW >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {sim.evaluation.netKW >= 0 ? '+' : ''}
                {sim.evaluation.netKW.toFixed(1)}{' '}
                <span className="text-xs font-normal text-white/50">
                  {locale === 'en' ? 'kW' : 'кВт'}
                </span>
              </div>
            </div>

            <div className="qyzyl-glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>{ui.kpiEquip}</span>
                <ShieldCheck className="size-3.5 text-amber-400" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-[#fff5f2]">
                {sim.equipmentAvailablePct}%
              </div>
            </div>

            <div className="qyzyl-glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>{ui.kpiRad}</span>
                <Radiation className="size-3.5 text-rose-400" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-amber-300">
                {sim.evaluation.radiationDoseMilliSv.toFixed(3)}{' '}
                <span className="text-xs font-normal text-white/50">
                  {locale === 'en' ? 'mSv' : 'мЗв'}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Charts Row: Generation vs Load Bar + Battery Charge (%) */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section
              data-tutor-target="stress-chart-power-bar"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.chartBarTitle}</h3>
              <p className="mt-0.5 text-[11px] text-white/55">{ui.chartBarSub}</p>
              <div className="mt-3 h-[220px] w-full">
                <canvas ref={barCanvasRef} />
              </div>
            </section>

            <section
              data-tutor-target="stress-chart-battery"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.chartBattTitle}</h3>
              <p className="mt-0.5 text-[11px] text-white/55">{ui.chartBattSub(sim.durationH)}</p>
              <div className="mt-3 h-[220px] w-full">
                <canvas ref={battCanvasRef} />
              </div>
            </section>
          </div>

          {/* Secondary Charts Row: Hourly Energy + Radiation Dose + Resource Autonomy */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section
              data-tutor-target="stress-chart-energy"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.chartEnergyTitle}</h3>
              <p className="mt-0.5 text-[11px] text-white/55">{ui.chartEnergySub}</p>
              <div className="mt-3 h-[220px] w-full">
                <canvas ref={energyCanvasRef} />
              </div>
            </section>

            <section
              data-tutor-target="stress-chart-radiation"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.chartRadTitle}</h3>
              <p className="mt-0.5 text-[11px] text-white/55">{ui.chartRadSub}</p>
              <div className="mt-3 h-[220px] w-full">
                <canvas ref={radCanvasRef} />
              </div>
            </section>

            <section
              data-tutor-target="stress-chart-resources"
              className="qyzyl-glass-card rounded-3xl p-5"
            >
              <h3 className="text-sm font-bold text-[#fff5f2]">{ui.chartResTitle}</h3>
              <p className="mt-0.5 text-[11px] text-white/55">{ui.chartResSub}</p>
              <div className="mt-3 h-[220px] w-full">
                <canvas ref={resCanvasRef} />
              </div>
            </section>
          </div>

          {/* Event Log & Vulnerabilities */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="qyzyl-glass-card rounded-3xl p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#fff5f2]">
                <Terminal className="size-4 text-[#FF682D]" />
                {ui.logTitle}
              </h3>
              <p className="mt-0.5 text-xs text-white/55">{ui.logSub}</p>
              <div className="mt-3 space-y-2">
                {sim.events.map((ev, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 text-xs ${
                      ev.level === 'critical'
                        ? 'border-rose-400/35 bg-rose-500/12 text-rose-200'
                        : ev.level === 'warn'
                          ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                          : 'border-white/10 bg-black/25 text-white/80'
                    }`}
                  >
                    <span className="shrink-0 font-mono text-[11px] font-bold opacity-80">
                      T+{String(ev.hour).padStart(2, '0')}
                      {ui.hourUnit}
                    </span>
                    <span>{ev.message}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="qyzyl-glass-card rounded-3xl p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#fff5f2]">
                {sim.issues.length > 0 ? (
                  <AlertTriangle className="size-4 text-amber-400" />
                ) : (
                  <CheckCircle2 className="size-4 text-emerald-400" />
                )}
                {ui.issuesTitle}
              </h3>
              <div className="mt-3 space-y-2">
                {sim.issues.length > 0 ? (
                  sim.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100/90"
                    >
                      {issue}
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                    <div className="font-bold">{ui.noIssuesTitle}</div>
                    <p className="mt-1 text-emerald-100/75">{ui.noIssuesDesc}</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
