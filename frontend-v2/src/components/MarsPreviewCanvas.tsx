import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SavedBase } from '@legacy/base-store.js';
import {
  createCoreModule3D,
  createExtraModule3D,
  createOrthogonalLink3D,
} from '@legacy/mars-models-3d.js';

interface MarsPreviewCanvasProps {
  savedBase: SavedBase | null;
}

const DEMO_FALLBACK_BASE: SavedBase = {
  savedAt: '',
  modules: { living: 2, research: 1, storage: 1 },
  extras: [
    { key: 'extra_kilopower_0', type: 'kilopower', x: -8, z: 8, ry: 0 },
    { key: 'extra_shelter_0', type: 'shelter', x: 8, z: 8, ry: 0 },
    { key: 'extra_solar_field_0', type: 'solar_field', x: -16, z: 0, ry: 0 },
  ],
  links: [
    ['living_0', 'research_0', 'corridor'],
    ['living_0', 'living_1', 'corridor'],
    ['research_0', 'storage_0', 'corridor'],
    ['living_0', 'extra_shelter_0', 'corridor'],
    ['extra_kilopower_0', 'living_0', 'power'],
    ['extra_solar_field_0', 'living_0', 'power'],
  ],
  pos: {
    living_0: { x: 0, z: 0, ry: 0 },
    living_1: { x: 8, z: 0, ry: 0 },
    research_0: { x: 0, z: -8, ry: 0 },
    storage_0: { x: 8, z: -8, ry: 0 },
    extra_kilopower_0: { x: -8, z: 8, ry: 0 },
    extra_shelter_0: { x: 8, z: 8, ry: 0 },
    extra_solar_field_0: { x: -16, z: 0, ry: 0 },
  },
};

export function MarsPreviewCanvas({ savedBase }: MarsPreviewCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    setRenderError(null);

    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let ro: ResizeObserver | null = null;

    try {
      const base = savedBase || DEMO_FALLBACK_BASE;
      const width = el.clientWidth || 640;
      const height = el.clientHeight || 320;

      const scene = new THREE.Scene();
      scene.fog = null;

      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 600);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      el.innerHTML = '';
      el.appendChild(renderer.domElement);

      // Crisp sunlit Mars lighting (no dark fog washing out modules)
      scene.add(new THREE.HemisphereLight(0xffe4d6, 0x35201a, 1.45));
      const dir = new THREE.DirectionalLight(0xfff0e4, 2.05);
      dir.position.set(26, 40, 22);
      scene.add(dir);
      const rim = new THREE.DirectionalLight(0xff682d, 0.85);
      rim.position.set(-24, 16, -22);
      scene.add(rim);

      const baseGroup = new THREE.Group();
      const posMap = base.pos || {};

      (['living', 'research', 'storage'] as const).forEach((type) => {
        const count = base.modules?.[type] || 0;
        for (let i = 0; i < count; i++) {
          const key = `${type}_${i}`;
          const p = posMap[key] || { x: i * 8, z: 0, ry: 0 };
          const built = createCoreModule3D(THREE, type, {
            isPrimary: type === 'living' && i === 0,
            castShadow: false,
          });
          const obj = built?.group ?? (built as unknown as THREE.Group);
          if (!obj?.position) continue;
          obj.position.set(p.x, 0, p.z);
          obj.rotation.y = p.ry || 0;
          baseGroup.add(obj);
        }
      });

      (base.extras || []).forEach((ex) => {
        const p = posMap[ex.key] || ex;
        const obj = createExtraModule3D(THREE, ex.type, { castShadow: false });
        if (!obj?.position) return;
        obj.position.set(p.x, 0, p.z);
        obj.rotation.y = p.ry || 0;
        baseGroup.add(obj);
      });

      (base.links || []).forEach(([k1, k2, kind]) => {
        const p1 = posMap[k1];
        const p2 = posMap[k2];
        if (!p1 || !p2) return;
        const linkObj = createOrthogonalLink3D(THREE, p1, p2, {
          kind: kind || 'corridor',
          castShadow: false,
        });
        if (linkObj) baseGroup.add(linkObj);
      });

      // Center the base group around origin
      const box = new THREE.Box3().setFromObject(baseGroup);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      baseGroup.position.set(-center.x, 0, -center.z);
      scene.add(baseGroup);

      // Dynamically sized Mars regolith pad & grid matching the station footprint
      const span = Math.max(size.x, size.z, 12);
      const padRadius = Math.max(28, Math.hypot(size.x, size.z) * 0.58 + 8);
      const ground = new THREE.Mesh(
        new THREE.CylinderGeometry(padRadius, padRadius + 2, 0.4, 56),
        new THREE.MeshStandardMaterial({ color: 0x1d1415, roughness: 0.92, metalness: 0.05 })
      );
      ground.position.y = -0.25;
      scene.add(ground);

      const gridSize = Math.ceil((padRadius * 1.9) / 8) * 8;
      const grid = new THREE.GridHelper(gridSize, Math.round(gridSize / 2), 0x6b3424, 0x2b2023);
      grid.position.y = 0.02;
      scene.add(grid);

      // Tighter, dramatic architectural framing (~1.8x closer than before)
      const radius = Math.max(15, span * 0.72);
      let angle = 0.65;
      const activeRenderer = renderer;

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        angle += 0.0022;
        camera.position.set(Math.cos(angle) * radius, radius * 0.5, Math.sin(angle) * radius);
        camera.lookAt(0, 1.2, 0);
        activeRenderer.render(scene, camera);
      };
      animate();

      ro = new ResizeObserver(() => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        activeRenderer.setSize(w, h);
      });
      ro.observe(el);
    } catch (err) {
      console.error('[MarsPreviewCanvas] 3D init failed:', err);
      setRenderError(err instanceof Error ? err.message : 'WebGL preview unavailable');
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, [savedBase]);

  if (renderError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center text-xs text-white/55">
        <span className="font-semibold text-[#ffd8c8]">3D-превью временно недоступно</span>
        <span className="font-mono text-[11px] text-white/40">{renderError}</span>
      </div>
    );
  }

  return <div ref={hostRef} className="h-full w-full" aria-label="3D Mars base preview" />;
}
