import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { Locale } from '@/lib/i18n';
import type { MarsPreset, TerrainPatchSample } from '@/lib/terrain-engine';

export type PresetModelKey = MarsPreset['modelKey'];

interface PresetModelConfig {
  key: PresetModelKey;
  title: string;
  format: 'gltf' | 'fbx' | 'obj';
  url: string;
  heavy?: boolean;
  textureUrl?: string;
}

export const PRESET_3D_MODELS: Record<PresetModelKey, PresetModelConfig> = {
  jezero: {
    key: 'jezero',
    title: 'Jezero Crater · 3D Mesh',
    format: 'gltf',
    url: '/legacy-3d/textures/source/jezero.gltf',
  },
  olympus: {
    key: 'olympus',
    title: 'Olympus Mons · PBR 3D Mesh',
    format: 'fbx',
    url: '/legacy-3d/source/OlympusMons_LP.fbx',
  },
  valles: {
    key: 'valles',
    title: 'Valles Marineris · 3D Canyon',
    format: 'gltf',
    url: '/legacy-3d/valles-marineris.glb',
  },
  gale: {
    key: 'gale',
    title: 'Gale Crater · High-Res 3D Mesh',
    format: 'obj',
    url: '/legacy-3d/source/gale/model.obj',
    textureUrl: '/legacy-3d/textures/texture.png',
    heavy: true,
  },
};

// Module-level cache of already-loaded & normalized 3D models so switching between presets is instant!
const loadedModelsCache = new Map<PresetModelKey, THREE.Object3D>();
const inflightLoads = new Map<PresetModelKey, Promise<THREE.Object3D>>();

export function isPresetModelCached(key: PresetModelKey): boolean {
  return loadedModelsCache.has(key);
}

function normalizeModelScale(obj: THREE.Object3D): THREE.Object3D {
  const wrapper = new THREE.Group();
  wrapper.add(obj);

  // Detect Z-up GIS/Blender terrain slabs (like Gale Crater OBJ) where Z is the thin elevation axis,
  // and lay them flat horizontally onto Three.js's XZ ground plane (+Z -> +Y up).
  const rawBox = new THREE.Box3().setFromObject(obj);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (rawSize.z < Math.min(rawSize.x, rawSize.y) * 0.65) {
    obj.rotation.x = -Math.PI / 2;
    obj.updateMatrixWorld(true);
  }

  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = 24 / maxDim;
  obj.scale.multiplyScalar(scale);
  obj.position.sub(center.multiplyScalar(scale));
  return wrapper;
}

function loadPresetModel(
  key: PresetModelKey,
  onProgress?: (label: string) => void
): Promise<THREE.Object3D> {
  const cached = loadedModelsCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = inflightLoads.get(key);
  if (existing) return existing;

  const cfg = PRESET_3D_MODELS[key];
  const promise = new Promise<THREE.Object3D>((resolve, reject) => {
    const handleProgress = (xhr: ProgressEvent<EventTarget>) => {
      if (!onProgress) return;
      if (xhr.total && xhr.total > 0) {
        const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
        onProgress(
          `${pct}% (${(xhr.loaded / 1048576).toFixed(1)} / ${(xhr.total / 1048576).toFixed(1)} MB)`
        );
      } else if (xhr.loaded > 0) {
        onProgress(`${(xhr.loaded / 1048576).toFixed(1)} MB`);
      }
    };

    if (cfg.format === 'fbx') {
      const texLoader = new THREE.TextureLoader();
      const baseColor = texLoader.load('/legacy-3d/textures/1_Base_Color.jpg');
      baseColor.colorSpace = THREE.SRGBColorSpace;
      const normalMap = texLoader.load('/legacy-3d/textures/1_Normal_DirectX.jpg');
      const roughnessMap = texLoader.load('/legacy-3d/textures/1_Roughness.jpg');
      const aoMap = texLoader.load('/legacy-3d/textures/1_Mixed_AO.jpg');

      const loader = new FBXLoader();
      loader.load(
        cfg.url,
        (fbx) => {
          fbx.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.material = new THREE.MeshStandardMaterial({
                map: baseColor,
                normalMap,
                roughnessMap,
                aoMap,
                roughness: 0.9,
                metalness: 0.05,
              });
            }
          });
          const normalized = normalizeModelScale(fbx);
          loadedModelsCache.set(key, normalized);
          inflightLoads.delete(key);
          resolve(normalized);
        },
        handleProgress,
        (err) => {
          inflightLoads.delete(key);
          reject(err);
        }
      );
    } else if (cfg.format === 'obj') {
      const tex = cfg.textureUrl ? new THREE.TextureLoader().load(cfg.textureUrl) : null;
      if (tex) tex.colorSpace = THREE.SRGBColorSpace;
      const loader = new OBJLoader();
      loader.load(
        cfg.url,
        (obj) => {
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.material = new THREE.MeshStandardMaterial({
                map: tex || undefined,
                color: tex ? 0xffffff : 0xb87654,
                roughness: 0.9,
                metalness: 0.05,
              });
            }
          });
          const normalized = normalizeModelScale(obj);
          loadedModelsCache.set(key, normalized);
          inflightLoads.delete(key);
          resolve(normalized);
        },
        handleProgress,
        (err) => {
          inflightLoads.delete(key);
          reject(err);
        }
      );
    } else {
      const loader = new GLTFLoader();
      loader.load(
        cfg.url,
        (gltf) => {
          const normalized = normalizeModelScale(gltf.scene);
          loadedModelsCache.set(key, normalized);
          inflightLoads.delete(key);
          resolve(normalized);
        },
        handleProgress,
        (err) => {
          inflightLoads.delete(key);
          reject(err);
        }
      );
    }
  });

  inflightLoads.set(key, promise);
  return promise;
}

function microNoise(x: number, z: number, seed: number) {
  const s1 = Math.sin(x * 0.65 + seed * 1.7) * Math.cos(z * 0.65 - seed * 1.1);
  const s2 = Math.sin(x * 1.45 - z * 1.2 + seed * 2.3) * 0.5;
  const s3 = Math.cos(x * 2.9 + z * 2.6 - seed * 0.9) * 0.25;
  return (s1 + s2 + s3) / 1.75;
}

interface Terrain3DViewerProps {
  presetModelKey: PresetModelKey | null;
  patch: TerrainPatchSample;
  lat: number;
  lon: number;
  locale: Locale;
  heightClassName?: string;
}

export function Terrain3DViewer({
  presetModelKey,
  patch,
  lat,
  lon,
  locale,
  heightClassName = 'h-[290px]',
}: Terrain3DViewerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const molaGroupRef = useRef<THREE.Group | null>(null);
  const molaMeshRef = useRef<THREE.Mesh | null>(null);
  const beaconRef = useRef<THREE.Group | null>(null);
  const modelMountRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Mount Three.js scene ONCE with strict cleanup on unmount
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090b11);
    scene.fog = new THREE.FogExp2(0x090b11, 0.011);
    sceneRef.current = scene;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 1000);
    camera.position.set(22, 16, 24);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 8;
    controls.maxDistance = 75;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xd8e2f0, 0x3b241c, 1.15));
    const sun = new THREE.DirectionalLight(0xffe6cc, 1.85);
    sun.position.set(28, 38, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    // Mount group for real NASA 3D preset models
    const modelMount = new THREE.Group();
    scene.add(modelMount);
    modelMountRef.current = modelMount;

    // Fallback group for local MOLA DEM 64x64 relief patch (used on arbitrary custom points)
    const molaGroup = new THREE.Group();
    const geo = new THREE.PlaneGeometry(28, 28, 63, 63);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
    });
    const molaMesh = new THREE.Mesh(geo, mat);
    molaMesh.castShadow = true;
    molaMesh.receiveShadow = true;
    molaGroup.add(molaMesh);

    const beacon = new THREE.Group();
    const pinGeo = new THREE.CylinderGeometry(0.14, 0.14, 3.2, 12);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x65e4b1 });
    const pin = new THREE.Mesh(pinGeo, pinMat);
    pin.position.y = 1.6;
    const ringGeo = new THREE.RingGeometry(0.75, 1.05, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff682d,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.15;
    beacon.add(pin, ring);
    molaGroup.add(beacon);

    scene.add(molaGroup);
    molaGroupRef.current = molaGroup;
    molaMeshRef.current = molaMesh;
    beaconRef.current = beacon;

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
      controls.dispose();
      // Detach cached models cleanly WITHOUT disposing their shared cached geometries/textures
      modelMount.clear();
      geo.dispose();
      mat.dispose();
      pinGeo.dispose();
      pinMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      molaGroupRef.current = null;
      molaMeshRef.current = null;
      beaconRef.current = null;
      modelMountRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  // Switch between real high-detail NASA 3D model (for Jezero, Olympus, Valles, Gale) and MOLA DEM patch
  useEffect(() => {
    const modelMount = modelMountRef.current;
    const molaGroup = molaGroupRef.current;
    if (!modelMount || !molaGroup) return;

    let cancelled = false;
    setLoadError(null);

    if (!presetModelKey) {
      modelMount.clear();
      molaGroup.visible = true;
      setLoadingText(null);
      return;
    }

    const cfg = PRESET_3D_MODELS[presetModelKey];
    const cached = loadedModelsCache.get(presetModelKey);
    if (cached) {
      modelMount.clear();
      // Clone if the same cached model is mounted simultaneously in inline + fullscreen modal
      modelMount.add(cached.clone(true));
      molaGroup.visible = false;
      setLoadingText(null);
      if (cameraRef.current && controlsRef.current) {
        cameraRef.current.position.set(0, 19, 28);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
      return;
    }

    // While loading the real 3D model, keep MOLA patch hidden or dim behind loading badge
    const baseLabel =
      locale === 'en'
        ? `Loading 3D ${cfg.title}…`
        : locale === 'kk'
          ? `3D жүктелуде: ${cfg.title}…`
          : `Загрузка 3D-модели ${cfg.title}…`;
    setLoadingText(baseLabel);

    void loadPresetModel(presetModelKey, (pct) => {
      if (!cancelled) setLoadingText(`${baseLabel} ${pct}`);
    })
      .then((loadedObj) => {
        if (cancelled || !modelMountRef.current || !molaGroupRef.current) return;
        modelMountRef.current.clear();
        modelMountRef.current.add(loadedObj.clone(true));
        molaGroupRef.current.visible = false;
        setLoadingText(null);
        if (cameraRef.current && controlsRef.current) {
          cameraRef.current.position.set(0, 16, 30);
          controlsRef.current.target.set(0, 0, 0);
          controlsRef.current.update();
        }
      })
      .catch((err) => {
        console.error('[Terrain3DViewer] Model load failed:', err);
        if (cancelled) return;
        setLoadingText(null);
        setLoadError(
          locale === 'en'
            ? '3D mesh unavailable — showing MOLA DEM relief'
            : locale === 'kk'
              ? '3D-модель жүктелмеді — MOLA DEM рельефі көрсетілуде'
              : 'Не удалось загрузить 3D-модель — показан рельеф MOLA DEM'
        );
        if (modelMountRef.current && molaGroupRef.current) {
          modelMountRef.current.clear();
          molaGroupRef.current.visible = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [presetModelKey, locale]);

  // Update MOLA DEM 64x64 fallback vertices whenever custom coordinates change
  useEffect(() => {
    const mesh = molaMeshRef.current;
    if (!mesh || !patch) return;
    const geo = mesh.geometry as THREE.PlaneGeometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const elevs = patch.elevations;
    const seed = lat * 0.13 + lon * 0.29 || 1;

    let minE = Infinity;
    let maxE = -Infinity;
    for (let i = 0; i < elevs.length; i++) {
      if (elevs[i] < minE) minE = elevs[i];
      if (elevs[i] > maxE) maxE = elevs[i];
    }
    const span = Math.max(1, maxE - minE);
    const relScale = Math.min(6.4, Math.max(1.8, span / 950));

    let centerY = 0;
    const centerIdx = Math.floor(count / 2);

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const e = elevs[i] ?? minE;
      const norm = (e - minE) / span;
      const y = norm * relScale + microNoise(x, z, seed) * 0.18;
      pos.setY(i, y);
      if (i === centerIdx) centerY = y;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    if (beaconRef.current) {
      beaconRef.current.position.set(0, centerY, 0);
    }

    const norms = geo.attributes.normal as THREE.BufferAttribute;
    let colorsAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
    if (!colorsAttr) {
      colorsAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
      geo.setAttribute('color', colorsAttr);
    }
    const flatLow = new THREE.Color(0x9e4b2e);
    const flatHigh = new THREE.Color(0xd27a4d);
    const rockCol = new THREE.Color(0x4d2a20);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ny = Math.max(0, Math.min(1, norms.getY(i)));
      const slopeFactor = Math.pow(1 - ny, 0.85);
      const e = elevs[i] ?? minE;
      const normH = (e - minE) / span;
      tmp
        .copy(flatLow)
        .lerp(flatHigh, normH)
        .lerp(rockCol, Math.min(1, slopeFactor * 1.9));
      colorsAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    colorsAttr.needsUpdate = true;
  }, [patch, lat, lon]);

  return (
    <div
      className={`relative ${heightClassName} w-full overflow-hidden rounded-2xl border border-white/10 bg-[#090b11]`}
    >
      <div ref={hostRef} className="size-full" />

      {loadingText && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#08090e]/70 backdrop-blur-sm">
          <div className="rounded-full border border-[#FF682D]/45 bg-[#121015]/90 px-4 py-2 font-mono text-xs text-[#ffd8c8] shadow-xl">
            {loadingText}
          </div>
        </div>
      )}

      {loadError && !loadingText && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-amber-400/35 bg-black/75 px-3 py-1 font-mono text-[10px] text-amber-200 backdrop-blur-md">
          {loadError}
        </div>
      )}
    </div>
  );
}
