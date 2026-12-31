// Lightweight Three.js terrain patch renderer (PlaneGeometry 64x64 + micro-detail + vertexColors)

let scene, camera, renderer, controls, mesh, rafId = 0, resizeObs = null;

function microNoise(x, z, seed) {
  const s1 = Math.sin(x * 0.65 + seed * 1.7) * Math.cos(z * 0.65 - seed * 1.1);
  const s2 = Math.sin(x * 1.45 - z * 1.2 + seed * 2.3) * 0.5;
  const s3 = Math.cos(x * 2.9 + z * 2.6 - seed * 0.9) * 0.25;
  return (s1 + s2 + s3) / 1.75;
}

export function createTerrain3D(container) {
  const T = window.THREE;
  if (!T || !container) return null;

  scene = new T.Scene();
  scene.background = new T.Color(0x0c0d12);

  const w = Math.max(1, container.clientWidth);
  const h = Math.max(1, container.clientHeight);
  camera = new T.PerspectiveCamera(42, w / h, 0.1, 400);
  camera.position.set(22, 16, 22);

  renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  if (T.OrbitControls) {
    controls = new T.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.48;
  }

  scene.add(new T.HemisphereLight(0xd4a38a, 0x1c0f0c, 0.65));
  const sun = new T.DirectionalLight(0xffdfc2, 1.15);
  sun.position.set(24, 28, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  scene.add(sun);

  const size = 28;
  const segs = 63; // 64x64 vertices matching patch gridSize=64
  const geo = new T.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.05,
    flatShading: false,
  });

  mesh = new T.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const animate = () => {
    rafId = requestAnimationFrame(animate);
    if (controls) controls.update();
    renderer.render(scene, camera);
  };
  animate();

  const onResize = () => {
    if (!container || !renderer || !camera) return;
    const nw = Math.max(1, container.clientWidth);
    const nh = Math.max(1, container.clientHeight);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };
  resizeObs = new ResizeObserver(onResize);
  resizeObs.observe(container);

  return {
    updatePatch: (patch, lat = 0, lon = 0) => updateTerrainPatch(patch, lat, lon),
    dispose: () => disposeTerrain3D(),
  };
}

export function updateTerrainPatch(patch, lat = 0, lon = 0) {
  if (!mesh || !patch) return;
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const count = pos.count;
  const elevs = patch.elevations;
  const seed = (lat * 0.13 + lon * 0.29) || 1;

  let minE = Infinity;
  let maxE = -Infinity;
  for (let i = 0; i < elevs.length; i++) {
    if (elevs[i] < minE) minE = elevs[i];
    if (elevs[i] > maxE) maxE = elevs[i];
  }
  const span = Math.max(1, maxE - minE);
  const relScale = Math.min(6.5, Math.max(1.8, span / 950));

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const e = elevs[i] ?? minE;
    const norm = (e - minE) / span;
    const micro = microNoise(x, z, seed) * 0.18;
    pos.setY(i, norm * relScale + micro);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  // Vertex colors by elevation & slope (warm ochre-rust regolith -> darker rocky slopes)
  const norms = geo.attributes.normal;
  const T = window.THREE;
  let colorsAttr = geo.attributes.color;
  if (!colorsAttr) {
    colorsAttr = new T.BufferAttribute(new Float32Array(count * 3), 3);
    geo.setAttribute('color', colorsAttr);
  }
  const flatLow = new T.Color(0x9e4b2e);
  const flatHigh = new T.Color(0xd27a4d);
  const rockCol = new T.Color(0x4d2a20);
  const tmp = new T.Color();

  for (let i = 0; i < count; i++) {
    const ny = Math.max(0, Math.min(1, norms.getY(i)));
    const slopeFactor = Math.pow(1 - ny, 0.85);
    const e = elevs[i] ?? minE;
    const normH = (e - minE) / span;
    tmp.copy(flatLow).lerp(flatHigh, normH).lerp(rockCol, Math.min(1, slopeFactor * 1.9));
    colorsAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  colorsAttr.needsUpdate = true;
}

export function disposeTerrain3D() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (resizeObs) {
    resizeObs.disconnect();
    resizeObs = null;
  }
  if (controls) {
    controls.dispose();
    controls = null;
  }
  if (mesh) {
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) mesh.material.dispose();
    mesh = null;
  }
  if (renderer) {
    renderer.dispose();
    renderer = null;
  }
  scene = null;
  camera = null;
}
