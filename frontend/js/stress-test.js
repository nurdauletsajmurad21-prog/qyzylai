import { state, update, subscribe } from './state.js';
import { simulate, assumptions } from './models.js';

let chart;
let lineChart;
let stressCleanup = () => {};
let stressStateSetter = null;
let stressUnsub = null;

export function disposeStress() {
  if (stressUnsub) {
    stressUnsub();
    stressUnsub = null;
  }
  chart?.destroy();
  chart = null;
  lineChart?.destroy();
  lineChart = null;
  stressCleanup();
  stressCleanup = () => {};
  stressStateSetter = null;
}

const SCENARIOS = [
  ['dust', 'Пылевая буря', '◌'],
  ['radiation', 'Радиационное событие', '✳'],
  ['temperature', 'Экстремальная температура', '≈'],
  ['power', 'Отказ энергосистемы', 'ϟ'],
  ['equipment', 'Отказ оборудования', '⌁']
];

const SC_NAME = Object.fromEntries(SCENARIOS.map(([id, n]) => [id, n]));

function loadSavedBase() {
  try {
    const raw = localStorage.getItem('aresplan_saved_base');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.pos || parsed.extras || parsed.links)) return parsed;
    }
  } catch (_) {}
  if (window.__aresPos && Object.keys(window.__aresPos).length) {
    return {
      modules: state.habitat?.modules || {},
      extras: window.__aresExtras || [],
      links: window.__aresLinks || [],
      pos: window.__aresPos || {}
    };
  }
  return null;
}

function saveBase(base) {
  try {
    localStorage.setItem('aresplan_saved_base', JSON.stringify(base));
  } catch (_) {}
}

function computeSimulation() {
  const sc = state.stress.scenario;
  const sc2 = window.__stressSecondScenario || '';
  const k = state.stress.intensity;
  const dur = state.stress.durationH;
  const powerSave = !!window.__stressPowerSave;
  const base = loadSavedBase();
  const extras = base?.extras || [];
  const count = t => extras.filter(e => e.type === t).length;

  const result = simulate(state.habitat, sc, k, dur);
  const solarCount = count('solar_field');
  const kiloCount = count('kilopower');
  const battCount = count('battery');
  const shelterCount = count('shelter');
  const greenCount = count('greenhouse');
  const sanCount = count('sanitation');

  const isDust = sc === 'dust' || sc2 === 'dust';
  const isRad = sc === 'radiation' || sc2 === 'radiation';
  const isTemp = sc === 'temperature' || sc2 === 'temperature';
  const isPower = sc === 'power' || sc2 === 'power';
  const isEquip = sc === 'equipment' || sc2 === 'equipment';

  const solarFactor = isDust ? Math.max(0.15, 1 - 0.8 * k) : 1;
  const powerFactor = isPower ? Math.max(0.2, 1 - 0.65 * k) : 1;
  const equipFactor = isEquip ? Math.max(0.45, 1 - 0.45 * k) : 1;

  const solarOut = solarCount * 12 * solarFactor * powerFactor;
  const kiloOut = kiloCount * 10 * equipFactor;
  result.generationKW = +((solarOut + kiloOut) > 0 ? (result.generationKW * powerFactor + solarOut + kiloOut) : (result.generationKW * powerFactor)).toFixed(1);

  const nonCritLoad = count('workshop') * 1.5 + count('gym') * 0.8 + count('charger') * 1.0 + count('telescope') * 0.5 + (state.habitat.modules?.research || 0) * 1.2;
  const critLoad = greenCount * 1.8 + sanCount * 1.2 + count('sabatier') * 2.5 + count('regolith') * 2.0 + (isTemp ? 4.5 * k : 0);
  const activeExtraLoad = critLoad + (powerSave ? 0 : nonCritLoad);

  result.loadKW = +(result.loadKW + activeExtraLoad - (powerSave ? Math.min(result.loadKW * 0.25, 2.5) : 0)).toFixed(1);
  result.netKW = +(result.generationKW - result.loadKW).toFixed(1);
  result.equipmentAvailablePct = Math.round((isEquip ? (100 - 40 * k) : 100));

  const totalBattKWh = (state.habitat.batteryKWh || 120) + battCount * 100;
  result.totalBattKWh = totalBattKWh;

  if (result.netKW < 0) {
    result.hoursToPowerLoss = +(totalBattKWh / Math.abs(result.netKW)).toFixed(1);
  } else {
    result.hoursToPowerLoss = null;
  }

  if (shelterCount > 0) {
    result.radiationDoseMilliSv = +(result.radiationDoseMilliSv * Math.pow(0.4, shelterCount)).toFixed(3);
  }

  // Crew capacity checks (living, shelter, sanitation, greenhouse)
  const crew = Number(state.habitat?.crew || 6);
  const livingCount = Math.max(
    Object.keys(base?.pos || {}).filter(k => k.startsWith('living_')).length,
    Number(base?.modules?.living || state.habitat?.modules?.living || 0)
  );
  const livingCap = livingCount * 6;
  const shelterCap = shelterCount * 8;
  const sanCap = sanCount * 10;
  const greenCap = greenCount * 8;

  // Build consistent Russian issues list (fixes mismatch between cards & findings!)
  const issues = [];
  if (crew > livingCap) {
    const needLiving = Math.ceil((crew - livingCap) / 6);
    issues.push(`Нехватка жилых мест: экипаж ${crew} чел., а жилые модули рассчитаны на ${livingCap} чел. (нужно ещё ${needLiving} × Жилой модуль).`);
  }
  if (isRad && shelterCount > 0 && crew > shelterCap) {
    issues.push(`Нехватка мест в радиац. убежище: экипаж ${crew} чел., вместимость ${shelterCap} чел.`);
  }
  if (sanCount > 0 && crew > sanCap) {
    issues.push(`Перегрузка санитарного блока: экипаж ${crew} чел., очистка рассчитана на ${sanCap} чел.`);
  }
  if (greenCount > 0 && crew > greenCap) {
    issues.push(`Нехватка оранжерей для еды/O₂: экипаж ${crew} чел., текущая мощность на ${greenCap} чел.`);
  }
  if (result.netKW < 0) {
    issues.push(`Дефицит мощности ${Math.abs(result.netKW).toFixed(1)} кВт; расчётная автономность аккумулятора ${result.hoursToPowerLoss.toFixed(1)} ч.`);
  }
  if (isRad && shelterCount === 0) {
    issues.push('Высокий риск радиации: отсутствует радиационное убежище.');
  }
  if (isDust && kiloCount === 0) {
    issues.push('Во время пылевой бури нет независимого источника энергии (реактор).');
  }
  if (isTemp) {
    issues.push(`Повышенная нагрузка на обогрев куполов (+${(4.5 * k).toFixed(1)} кВт).`);
  }
  if (isEquip) {
    issues.push(`Отказ оборудования: доступно только ${result.equipmentAvailablePct}% систем.`);
  }
  result.issues = issues;

  // Hourly timeline series for battery % and net power
  const hours = [];
  const battSeries = [];
  const netSeries = [];
  let battNow = totalBattKWh;
  for (let h = 0; h <= dur; h++) {
    hours.push(`${h} ч`);
    const wave = isDust ? (1 - 0.15 * Math.sin((h / Math.max(1, dur)) * Math.PI)) : 1;
    const netH = +(result.generationKW * wave - result.loadKW).toFixed(1);
    netSeries.push(netH);
    if (h > 0) battNow = Math.max(0, Math.min(totalBattKWh, battNow + netH));
    battSeries.push(Math.round((battNow / Math.max(1, totalBattKWh)) * 100));
  }
  result.timeline = { hours, battSeries, netSeries };

  // Survival score (0-100%)
  let score = 100;
  if (crew > livingCap) score -= Math.min(20, Math.ceil((crew - livingCap) / 6) * 10);
  if (isRad && shelterCount > 0 && crew > shelterCap) score -= 10;
  if (sanCount > 0 && crew > sanCap) score -= 8;
  if (result.netKW < 0) {
    const deficitRatio = Math.min(1, Math.abs(result.netKW) / Math.max(1, result.loadKW));
    score -= Math.round(deficitRatio * 45);
    if (result.hoursToPowerLoss && result.hoursToPowerLoss < dur) score -= 25;
  }
  if (isRad && shelterCount === 0) score -= 20;
  if (isDust && kiloCount === 0) score -= 15;
  if (greenCount === 0 && sanCount === 0) score -= 10;
  if (isEquip) score -= Math.round(12 * k);
  result.survivalScore = Math.max(0, Math.min(100, score));

  // Before / After delta
  const prevScore = typeof window.__lastStressScore === 'number' ? window.__lastStressScore : null;
  result.prevScore = prevScore;
  window.__lastStressScore = result.survivalScore;

  // AI Recommendations with one-click fix actions
  const recs = [];
  if (crew > livingCap) {
    const needLiving = Math.ceil((crew - livingCap) / 6);
    recs.push({
      text: `Нехватка жилых мест (${livingCap}/${crew} чел.) — добавьте <b>${needLiving} × Жилой модуль</b>.`,
      fixType: 'living',
      fixCount: needLiving
    });
  }
  if (sanCount > 0 && crew > sanCap) {
    recs.push({
      text: `Санитарный блок перегружен (${sanCap}/${crew} чел.) — добавьте <b>Санитарный блок</b>.`,
      fixType: 'sanitation',
      fixCount: 1,
      fixLabel: '+1 Санитарный блок'
    });
  }
  if (result.netKW < 0) {
    const needKilo = Math.max(1, Math.ceil(Math.abs(result.netKW) / 10));
    recs.push({
      text: `Дефицит ${Math.abs(result.netKW).toFixed(1)} кВт — добавьте <b>${needKilo} × Реактор</b>.`,
      fixType: 'kilopower',
      fixCount: needKilo,
      fixLabel: `+${needKilo} Реактор`
    });
  }
  if (result.hoursToPowerLoss && result.hoursToPowerLoss < dur) {
    recs.push({
      text: `Заряда батарей (${totalBattKWh} кВт·ч) хватит только на ${result.hoursToPowerLoss} ч из ${dur} ч — добавьте <b>Аккумуляторный блок</b>.`,
      fixType: 'battery',
      fixCount: 1,
      fixLabel: '+1 Аккумулятор'
    });
  }
  if (isRad && shelterCount === 0) {
    recs.push({
      text: 'Нет защиты от солнечной вспышки — добавьте <b>Радиац. убежище</b> (−60% к дозе).',
      fixType: 'shelter',
      fixCount: 1,
      fixLabel: '+1 Убежище'
    });
  }
  if (greenCount === 0 && sanCount === 0) {
    recs.push({
      text: 'Для автономного жизнеобеспечения добавьте <b>Санитарный блок</b>.',
      fixType: 'sanitation',
      fixCount: 1,
      fixLabel: '+1 Санитарный блок'
    });
  }
  result.aiRecs = recs;
  result.scLabel = sc2 ? `${SC_NAME[sc]} + ${SC_NAME[sc2]}` : (SC_NAME[sc] || sc);
  result.powerSave = powerSave;
  return result;
}

export function buildStressScene(container, scenario, intensity) {
  stressCleanup();
  stressCleanup = () => {};
  if (!container) return;
  const T = window.THREE;
  if (!T) {
    container.innerHTML = '<div style="padding:24px;color:#94a3b8;font-size:13px">Three.js не загружен.</div>';
    return;
  }

  const base = loadSavedBase();
  const canvasHost = container.querySelector('#stress-3d-host');
  const emptyMsg = container.querySelector('#stress-3d-empty');
  if (!canvasHost) return;
  canvasHost.innerHTML = '';

  const width = Math.max(300, canvasHost.clientWidth || 640);
  const height = Math.max(240, canvasHost.clientHeight || 380);

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  canvasHost.appendChild(renderer.domElement);

  const scene = new T.Scene();
  scene.background = new T.Color(0x0b1116);
  const fog = new T.FogExp2(0x0b1116, 0);
  scene.fog = null;

  const camera = new T.PerspectiveCamera(45, width / height, 0.1, 240);
  camera.position.set(16, 13, 18);
  camera.lookAt(0, 0, 0);

  let controls = null;
  if (T.OrbitControls) {
    controls = new T.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(0, 0, 0);
  }

  const hemi = new T.HemisphereLight(0x9bc6df, 0x2b1d19, 1.8);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xe8dcc8, 2.2);
  sun.position.set(-10, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fxLight = new T.PointLight(0xff2e55, 0, 120);
  fxLight.position.set(0, 20, 0);
  scene.add(fxLight);

  // High-res seamless 2048x2048 Martian regolith ground
  const marsCanvas = document.createElement('canvas');
  marsCanvas.width = 2048;
  marsCanvas.height = 2048;
  const mctx = marsCanvas.getContext('2d');
  mctx.fillStyle = '#6c3826';
  mctx.fillRect(0, 0, 2048, 2048);
  // Subtle wind-swept dunes / color patches
  for (let i = 0; i < 260; i++) {
    const gx = Math.random() * 2048;
    const gy = Math.random() * 2048;
    const gr = 70 + Math.random() * 260;
    const g = mctx.createRadialGradient(gx, gy, 6, gx, gy, gr);
    const warm = Math.random() > 0.45;
    g.addColorStop(0, warm ? 'rgba(142, 74, 46, 0.22)' : 'rgba(52, 24, 16, 0.26)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    mctx.fillStyle = g;
    mctx.beginPath();
    mctx.arc(gx, gy, gr, 0, Math.PI * 2);
    mctx.fill();
  }
  // Small soft crater shadows
  for (let i = 0; i < 45; i++) {
    const cx = Math.random() * 2048;
    const cy = Math.random() * 2048;
    const cr = 12 + Math.random() * 34;
    const cg = mctx.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
    cg.addColorStop(0, 'rgba(30, 14, 10, 0.28)');
    cg.addColorStop(0.72, 'rgba(155, 86, 56, 0.14)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    mctx.fillStyle = cg;
    mctx.beginPath();
    mctx.arc(cx, cy, cr, 0, Math.PI * 2);
    mctx.fill();
  }
  // Fine basalt & iron-oxide grain
  for (let i = 0; i < 32000; i++) {
    const px = Math.random() * 2048;
    const py = Math.random() * 2048;
    const sz = Math.random() * 2.4 + 0.6;
    mctx.fillStyle = Math.random() > 0.5 ? 'rgba(186, 106, 70, 0.15)' : 'rgba(32, 15, 11, 0.22)';
    mctx.fillRect(px, py, sz, sz);
  }
  const marsTex = new T.CanvasTexture(marsCanvas);
  marsTex.wrapS = T.ClampToEdgeWrapping;
  marsTex.wrapT = T.ClampToEdgeWrapping;
  marsTex.repeat.set(1, 1);
  marsTex.anisotropy = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;

  const groundGeo = new T.PlaneGeometry(140, 140, 72, 72);
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const y = gPos.getY(i);
    const dist = Math.hypot(x, y);
    // Keep central base pad flat so modules never sink or float
    const padBlend = Math.max(0, Math.min(1, (dist - 20) / 18));
    const h = (Math.sin(x * 0.11) * Math.cos(y * 0.11) * 1.4 + Math.sin(x * 0.27 + y * 0.19) * 0.55) * padBlend;
    gPos.setZ(i, h);
  }
  groundGeo.computeVertexNormals();

  const groundMat = new T.MeshStandardMaterial({
    map: marsTex,
    color: 0xb86848,
    roughness: 0.96,
    metalness: 0.02,
  });
  const grid = new T.Mesh(groundGeo, groundMat);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -0.16;
  grid.receiveShadow = true;
  scene.add(grid);

  const shadowPlane = new T.Mesh(
    new T.PlaneGeometry(56, 56),
    new T.ShadowMaterial({ opacity: 0.42 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.145;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  // Dust particles
  const dustCount = 3600;
  const dustGeo = new T.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 140;
    dustPos[i * 3 + 1] = Math.random() * 24;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
  }
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
  // Soft circular radial-gradient sprite for realistic dust particles
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 64;
  pCanvas.height = 64;
  const pCtx = pCanvas.getContext('2d');
  const pGrad = pCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  pGrad.addColorStop(0, 'rgba(255, 195, 145, 0.95)');
  pGrad.addColorStop(0.35, 'rgba(218, 118, 68, 0.55)');
  pGrad.addColorStop(1, 'rgba(120, 48, 22, 0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const dustTex = new T.CanvasTexture(pCanvas);

  const dustMat = new T.PointsMaterial({
    map: dustTex,
    color: 0xffa870,
    size: 0.85,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: T.NormalBlending
  });
  const dustPoints = new T.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  const colorMap = {
    living: 0xe6e0d4, research: 0x43b991, storage: 0x6cb6cf,
    solar_field: 0x0ea5e9, kilopower: 0xf59e0b, battery: 0xeab308,
    radiator: 0x94a3b8, greenhouse: 0x22c55e, regolith: 0xd97706,
    sabatier: 0xf97316, drill: 0x64748b, garage: 0x475569,
    charger: 0x38bdf8, droneport: 0xa855f7, junction: 0x7d8991,
    shelter: 0xef4444, workshop: 0xfb923c, gym: 0x2dd4bf,
    sanitation: 0x06b6d4, weather: 0xcbd5e1, blast_wall: 0x78716c,
    telescope: 0xe2e8f0
  };

  const posMap = base?.pos || {};
  const powerMeshes = [];
  const warningMeshes = [];

  const addDome = (x, z, ry, col, radius = 1.9) => {
    const g = new T.Group();
    const darkMat = new T.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65, metalness: 0.35 });
    const hullMat = new T.MeshStandardMaterial({ color: col, roughness: 0.36, metalness: 0.18 });
    const ribMat = new T.MeshStandardMaterial({ color: 0x262c34, roughness: 0.5, metalness: 0.5 });
    const winMat = new T.MeshStandardMaterial({ color: 0xffe4b5, emissive: 0xffa64d, emissiveIntensity: 0.85, roughness: 0.15 });

    // Layered base plinth
    const plinth = new T.Mesh(new T.CylinderGeometry(radius + 0.32, radius + 0.48, 0.38, 28), darkMat);
    plinth.position.y = 0.04;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const collar = new T.Mesh(new T.CylinderGeometry(radius + 0.06, radius + 0.14, 0.22, 28), new T.MeshStandardMaterial({ color: 0xd8c8b4, roughness: 0.55, metalness: 0.2 }));
    collar.position.y = 0.26;
    collar.castShadow = true;
    g.add(collar);

    // Main pressurized dome
    const dome = new T.Mesh(new T.SphereGeometry(radius, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), hullMat);
    dome.position.y = 0.34;
    dome.castShadow = true;
    dome.receiveShadow = true;
    g.add(dome);

    // 6 structural meridian ribs
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const rib = new T.Mesh(new T.TorusGeometry(radius + 0.02, 0.045, 6, 20, Math.PI), ribMat);
      rib.position.y = 0.34;
      rib.rotation.y = ang;
      g.add(rib);
    }

    // 6 glowing porthole windows around the lower ring
    for (let i = 0; i < 6; i++) {
      const ang = ((i + 0.5) / 6) * Math.PI * 2;
      const wx = Math.cos(ang) * (radius - 0.05);
      const wz = Math.sin(ang) * (radius - 0.05);
      const frame = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.14, 14), ribMat);
      frame.position.set(wx, 0.72, wz);
      frame.lookAt(wx * 2, 0.72, wz * 2);
      frame.rotateX(Math.PI / 2);
      g.add(frame);

      const glass = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.16, 14), winMat);
      glass.position.set(wx, 0.72, wz);
      glass.lookAt(wx * 2, 0.72, wz * 2);
      glass.rotateX(Math.PI / 2);
      g.add(glass);
    }

    // Top hatch & antenna beacon
    const cap = new T.Mesh(new T.CylinderGeometry(0.42, 0.5, 0.16, 16), ribMat);
    cap.position.y = radius + 0.3;
    g.add(cap);
    const mast = new T.Mesh(new T.CylinderGeometry(0.03, 0.04, 0.85, 8), ribMat);
    mast.position.y = radius + 0.75;
    g.add(mast);
    const beacon = new T.Mesh(new T.SphereGeometry(0.07, 10, 10), new T.MeshStandardMaterial({ color: 0xff5a4f, emissive: 0xff3b30, emissiveIntensity: 1.1 }));
    beacon.position.y = radius + 1.2;
    g.add(beacon);

    g.position.set(x, 0, z);
    g.rotation.y = ry || 0;
    scene.add(g);
    warningMeshes.push(dome);
  };

  const addExtra = (type, x, z, ry) => {
    const g = new T.Group();
    const col = colorMap[type] || 0x94a3b8;
    const mat = new T.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.25 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.3 });

    if (type === 'solar_field') {
      [-1.05, 1.05].forEach(ox => {
        const post = new T.Mesh(new T.CylinderGeometry(0.1, 0.14, 0.9, 10), darkMat);
        post.position.set(ox, 0.3, 0);
        g.add(post);
        const p = new T.Mesh(new T.BoxGeometry(1.75, 0.1, 2.2), new T.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.55, roughness: 0.2 }));
        p.position.set(ox, 0.78, 0);
        p.rotation.x = 0.28;
        p.castShadow = true;
        g.add(p);
      });
    } else if (type === 'battery') {
      const baseM = new T.Mesh(new T.BoxGeometry(3.6, 0.25, 2.2), darkMat);
      baseM.position.y = -0.02;
      g.add(baseM);
      [-1.2, -0.4, 0.4, 1.2].forEach(ox => {
        const cab = new T.Mesh(new T.BoxGeometry(0.62, 1.45, 1.5), darkMat);
        cab.position.set(ox, 0.8, 0);
        cab.castShadow = true;
        g.add(cab);
        const bar = new T.Mesh(new T.BoxGeometry(0.42, 0.12, 0.08), new T.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 1.1 }));
        bar.position.set(ox, 1.22, 0.76);
        g.add(bar);
        powerMeshes.push(bar.material);
      });
    } else if (type === 'garage') {
      const floor = new T.Mesh(new T.BoxGeometry(3.4, 0.18, 3.6), darkMat);
      floor.position.y = -0.05;
      g.add(floor);
      const arch = new T.Mesh(new T.CylinderGeometry(1.55, 1.55, 3.2, 20, 1, false, 0, Math.PI), new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 }));
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.position.y = 0.1;
      arch.castShadow = true;
      g.add(arch);
      const door = new T.Mesh(new T.BoxGeometry(2.1, 1.15, 0.14), new T.MeshStandardMaterial({ color: 0x090d16 }));
      door.position.set(0, 0.55, 1.55);
      g.add(door);
      const strip = new T.Mesh(new T.BoxGeometry(1.9, 0.1, 0.18), new T.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.9 }));
      strip.position.set(0, 1.22, 1.58);
      g.add(strip);
    } else if (type === 'drill') {
      const pad = new T.Mesh(new T.CylinderGeometry(1.6, 1.8, 0.22, 6), darkMat);
      pad.position.y = -0.04;
      g.add(pad);
      [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].forEach(ang => {
        const leg = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 2.9, 8), mat);
        leg.position.set(Math.cos(ang) * 0.55, 1.35, Math.sin(ang) * 0.55);
        leg.lookAt(0, 2.9, 0);
        leg.rotateX(Math.PI / 2);
        leg.castShadow = true;
        g.add(leg);
      });
      const bit = new T.Mesh(new T.CylinderGeometry(0.14, 0.04, 2.7, 10), new T.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 }));
      bit.position.y = 1.25;
      g.add(bit);
    } else if (type === 'sanitation') {
      const baseM = new T.Mesh(new T.BoxGeometry(3.0, 0.2, 2.0), darkMat);
      baseM.position.y = -0.04;
      g.add(baseM);
      [-0.7, 0.7].forEach(ox => {
        const tank = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 1.8, 18), new T.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.35, roughness: 0.25 }));
        tank.position.set(ox, 0.9, 0);
        tank.castShadow = true;
        g.add(tank);
      });
    } else if (type === 'radiator') {
      const baseM = new T.Mesh(new T.BoxGeometry(3.2, 0.18, 1.0), darkMat);
      baseM.position.y = -0.04;
      g.add(baseM);
      [-1.05, -0.35, 0.35, 1.05].forEach(ox => {
        const fin = new T.Mesh(new T.BoxGeometry(0.12, 2.1, 1.2), darkMat);
        fin.position.set(ox, 1.05, 0);
        fin.castShadow = true;
        g.add(fin);
      });
    } else if (type === 'kilopower') {
      const baseM = new T.Mesh(new T.CylinderGeometry(1.1, 1.3, 0.25, 16), darkMat);
      g.add(baseM);
      const core = new T.Mesh(new T.CylinderGeometry(0.45, 0.5, 1.3, 14), new T.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.6 }));
      core.position.y = 0.75;
      g.add(core);
      const umbrella = new T.Mesh(new T.ConeGeometry(1.6, 0.45, 16), new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }));
      umbrella.position.y = 1.9;
      g.add(umbrella);
    } else if (type === 'blast_wall') {
      const mesh = new T.Mesh(new T.BoxGeometry(4.5, 1.8, 0.7), mat);
      mesh.position.y = 0.75;
      mesh.castShadow = true;
      g.add(mesh);
    } else if (type === 'greenhouse' || type === 'gym' || type === 'shelter') {
      addDome(x, z, ry, col, 1.65);
      return;
    } else if (type === 'droneport') {
      const mesh = new T.Mesh(new T.CylinderGeometry(2.2, 2.3, 0.18, 28), mat);
      mesh.position.y = 0.0;
      mesh.castShadow = true;
      g.add(mesh);
    } else if (type === 'weather' || type === 'telescope') {
      const mesh = new T.Mesh(new T.CylinderGeometry(0.45, 0.65, 2.2, 16), mat);
      mesh.position.y = 1.0;
      mesh.castShadow = true;
      g.add(mesh);
    } else {
      const mesh = new T.Mesh(new T.BoxGeometry(2.0, 1.3, 1.6), mat);
      mesh.position.y = 0.55;
      mesh.castShadow = true;
      g.add(mesh);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry || 0;
    scene.add(g);
    warningMeshes.push(g);
  };

  let countPlaced = 0;
  if (base) {
    Object.entries(posMap).forEach(([key, p]) => {
      if (!p) return;
      if (key.startsWith('living_')) { addDome(p.x, p.z, p.ry, colorMap.living, 2.0); countPlaced++; }
      else if (key.startsWith('research_')) { addDome(p.x, p.z, p.ry, colorMap.research, 1.85); countPlaced++; }
      else if (key.startsWith('storage_')) { addDome(p.x, p.z, p.ry, colorMap.storage, 1.75); countPlaced++; }
    });
    (base.extras || []).forEach(e => {
      const p = posMap[e.key] || e;
      addExtra(e.type, p.x || 0, p.z || 0, p.ry || 0);
      countPlaced++;
    });

    (base.links || []).forEach(l => {
      const [k1, k2, kind = 'corridor'] = Array.isArray(l) ? l : [l.from, l.to, l.type || 'corridor'];
      const p1 = posMap[k1];
      const p2 = posMap[k2];
      if (!p1 || !p2) return;
      const a = new T.Vector3(p1.x, kind === 'corridor' ? 0.55 : 0.12, p1.z);
      const b = new T.Vector3(p2.x, kind === 'corridor' ? 0.55 : 0.12, p2.z);
      const len = a.distanceTo(b);
      if (len < 0.05) return;
      const r = kind === 'corridor' ? 0.42 : 0.09;
      const lCol = kind === 'power' ? 0xeab308 : kind === 'water' ? 0x06b6d4 : 0x94a3b8;
      const lMat = new T.MeshStandardMaterial({
        color: lCol,
        emissive: kind === 'power' ? 0xca8a04 : kind === 'water' ? 0x0891b2 : 0x000000,
        emissiveIntensity: kind === 'corridor' ? 0 : 0.65,
        roughness: 0.4
      });
      const seg = new T.Mesh(new T.CylinderGeometry(r, r, len, 12), lMat);
      seg.position.copy(a).add(b).multiplyScalar(0.5);
      seg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      seg.castShadow = true;
      scene.add(seg);
      if (kind === 'power') powerMeshes.push(lMat);
    });
  }

  if (emptyMsg) emptyMsg.style.display = countPlaced === 0 ? 'flex' : 'none';

  let curScenario = scenario;
  let curIntensity = intensity;
  stressStateSetter = (sc, inten) => { curScenario = sc; curIntensity = inten; };

  let raf = 0;
  let t = 0;
  const animate = () => {
    raf = requestAnimationFrame(animate);
    t += 0.016;
    if (controls) controls.update();
    const k = Math.max(0.1, Math.min(1, curIntensity));

    dustMat.opacity = 0;
    fxLight.intensity = 0;
    sun.intensity = 2.2;
    hemi.intensity = 1.8;
    scene.background.setHex(0x0b1116);
    fog.color.setHex(0x0b1116);
    fog.density = 0.008;
    powerMeshes.forEach(m => { m.emissiveIntensity = 0.75; });

    const sc2 = window.__stressSecondScenario || '';
    const k2 = Math.max(0.1, Math.min(1, Number(window.__stressSecondIntensity ?? 0.65)));
    const activeScenarios = [[curScenario, k]];
    if (sc2 && sc2 !== curScenario) activeScenarios.push([sc2, k2]);

    for (const [sc, sk] of activeScenarios) {
      if (sc === 'dust') {
        const chaos = Math.pow(sk, 2);
        const gust = 1 + chaos * 0.18 * Math.sin(t * 1.1);
        scene.background.setHex(sk > 0.85 ? 0x3b1608 : 0x2a180d);
        fog.color.setHex(0x8a3a14);
        fog.density = Math.max(fog.density, 0.018 + sk * 0.055 + chaos * 0.03);
        sun.intensity = Math.min(sun.intensity, Math.max(0.28, 2.2 - sk * 1.65));
        dustMat.opacity = Math.max(dustMat.opacity, Math.min(1, 0.35 + sk * 0.65));
        dustMat.size = Math.max(dustMat.size, 0.85 + chaos * 0.95);
        if (fxLight && fxLight.intensity < chaos * 1.6) {
          fxLight.color.setHex(0xff5a1f);
          fxLight.intensity = chaos * 1.6;
        }
        const arr = dustGeo.attributes.position.array;
        const windX = (0.14 + sk * 0.55 + chaos * 1.15) * gust;
        const windZ = 0.06 + sk * 0.12 + chaos * 0.22;
        const waveY = 0.02 + chaos * 0.08;
        const waveZ = 0.01 + chaos * 0.05;
        for (let i = 0; i < dustCount; i++) {
          const ix = i * 3;
          arr[ix] += windX;
          arr[ix + 1] += Math.sin(t * 1.4 + i * 0.37) * waveY;
          arr[ix + 2] += windZ + Math.cos(t * 1.2 + i * 0.29) * waveZ;
          if (arr[ix] > 70) arr[ix] = -70;
          if (arr[ix] < -70) arr[ix] = 70;
          if (arr[ix + 1] > 24) arr[ix + 1] = 0.5;
          if (arr[ix + 1] < 0) arr[ix + 1] = 23.5;
          if (arr[ix + 2] > 70) arr[ix + 2] = -70;
          if (arr[ix + 2] < -70) arr[ix + 2] = 70;
        }
        dustGeo.attributes.position.needsUpdate = true;
      }
      if (sc === 'radiation') {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6);
        fxLight.color.setHex(0xff2e55);
        fxLight.intensity = Math.max(fxLight.intensity, (2 + sk * 5) * (0.6 + 0.4 * pulse));
        fog.color.setHex(0x2b0b14);
        fog.density = Math.max(fog.density, 0.012 + sk * 0.018);
      }
      if (sc === 'temperature') {
        scene.background.setHex(0x081926);
        fog.color.setHex(0x164e63);
        fog.density = Math.max(fog.density, 0.014 + sk * 0.025);
        hemi.color.setHex(0x67e8f9);
        sun.intensity = Math.min(sun.intensity, 1.1);
      }
      if (sc === 'power') {
        const flicker = Math.sin(t * 18) > (0.6 - sk * 0.4) ? 0.1 : 0.75;
        sun.intensity = Math.min(sun.intensity, Math.max(0.25, 1.4 - sk * 1.0));
        hemi.intensity = Math.min(hemi.intensity, Math.max(0.35, 1.3 - sk * 0.85));
        powerMeshes.forEach(m => { m.emissiveIntensity = flicker * (1 - sk * 0.8); });
      }
      if (sc === 'equipment') {
        const pulse = 0.5 + 0.5 * Math.sin(t * 9);
        fxLight.color.setHex(0xf59e0b);
        fxLight.intensity = Math.max(fxLight.intensity, (1.5 + sk * 3.5) * pulse);
      }
    }

    renderer.render(scene, camera);
  };
  animate();

  const onResize = () => {
    const w = Math.max(300, canvasHost.clientWidth || 640);
    const h = Math.max(240, canvasHost.clientHeight || 380);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(canvasHost);

  stressCleanup = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    renderer.dispose();
  };
}

export function renderStress(root) {
  disposeStress();
  const sc2 = window.__stressSecondScenario || '';
  const powerSave = !!window.__stressPowerSave;

  root.innerHTML = `
    <div class="section-row">
      <div>
        <h2>Моделирование сценариев</h2>
        <p>Интерактивная проверка устойчивости сохранённой 3D-базы · демо-модель</p>
      </div>
    </div>
    <section class="card">
      <div class="card-head">
        <div>
          <div class="card-title">Выберите сценарий</div>
          <div class="card-sub">Интенсивность от 10% до 100%; длительность в часах</div>
        </div>
      </div>
      <div class="scenario-grid">${SCENARIOS.map(([id, n, ico]) => `<button class="scenario ${state.stress.scenario === id ? 'active' : ''}" data-scenario="${id}"><span class="scenario-icon">${ico}</span>${n}</button>`).join('')}</div>
      <div class="grid grid-3" style="margin-top:12px">
        <div class="form-row">
          <label>Интенсивность сценария</label>
          <div class="range-line">
            <input id="intensity" type="range" min="0.1" max="1" step="0.05" value="${state.stress.intensity}">
            <output>${Math.round(state.stress.intensity * 100)}%</output>
          </div>
        </div>
        <div class="form-row">
          <label>Длительность · часы</label>
          <div class="range-line">
            <input id="duration" type="range" min="1" max="72" step="1" value="${state.stress.durationH}">
            <output>${state.stress.durationH} ч</output>
          </div>
        </div>
        <div class="form-row">
          <label>Количество людей (экипаж)</label>
          <div class="range-line">
            <input id="stress-crew" type="range" min="2" max="40" step="1" value="${state.habitat.crew || 6}">
            <output>${state.habitat.crew || 6} чел.</output>
          </div>
        </div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:8px;margin-bottom:14px">
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#e8e2e0;cursor:pointer">
          <input type="checkbox" id="stress-power-save" ${powerSave ? 'checked' : ''} style="accent-color:#ff6a33;width:15px;height:15px;border-radius:4px;cursor:pointer">
          Режим энергосбережения (авто-отключение второстепенных модулей)
        </label>
        <div style="display:flex;align-items:center;gap:10px;font-size:12px;color:#e8e2e0;position:relative">
          <span>Второе событие:</span>
          <div id="stress-sc2-wrap" style="position:relative">
            <button type="button" id="stress-second-sc" style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:170px;background:rgba(16,17,22,0.85);border:1px solid rgba(255,255,255,0.16);color:#f0ebe9;border-radius:9999px;padding:7px 14px;font-size:12px;cursor:pointer">
              <span id="stress-sc2-text">${sc2 ? (SC_NAME[sc2] || sc2) : 'Нет'}</span>
              <span style="font-size:11px;opacity:0.75">⌄</span>
            </button>
            <div id="stress-sc2-menu" style="display:none;flex-direction:column;gap:4px;position:absolute;top:calc(100% + 6px);left:0;min-width:210px;background:rgba(14,15,20,0.96);border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:6px;box-shadow:0 16px 36px rgba(0,0,0,0.68);z-index:60;overflow:hidden">
              <button type="button" data-sc2-val="" style="width:100%;text-align:left;padding:7px 10px;border:none;border-radius:8px;background:${!sc2 ? 'rgba(224,96,62,0.22)' : 'transparent'};color:#f0ebe9;font-size:12px;cursor:pointer">Нет</button>
              ${SCENARIOS.filter(([id]) => id !== state.stress.scenario).map(([id, n]) => `<button type="button" data-sc2-val="${id}" style="width:100%;text-align:left;padding:7px 10px;border:none;border-radius:8px;background:${sc2 === id ? 'rgba(224,96,62,0.22)' : 'transparent'};color:#f0ebe9;font-size:12px;cursor:pointer">${n}</button>`).join('')}
            </div>
          </div>
        </div>
      </div>
      <div id="stress-sc2-params" class="grid grid-2" style="display:${sc2 ? 'grid' : 'none'};margin-bottom:12px;padding:10px 14px;background:rgba(14,15,20,0.72);border:1px solid rgba(255,255,255,0.10);border-radius:12px">
        <div class="form-row" style="margin:0">
          <label>Интенсивность 2-го события</label>
          <div class="range-line">
            <input id="intensity2" type="range" min="0.1" max="1" step="0.05" value="${window.__stressSc2Intensity ?? 0.5}">
            <output>${Math.round((window.__stressSc2Intensity ?? 0.5) * 100)}%</output>
          </div>
        </div>
        <div class="form-row" style="margin:0">
          <label>Длительность 2-го события · часы</label>
          <div class="range-line">
            <input id="duration2" type="range" min="1" max="72" step="1" value="${window.__stressSc2Duration ?? 6}">
            <output>${window.__stressSc2Duration ?? 6} ч</output>
          </div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <button id="run-simulation" class="button" style="display:inline-flex;align-items:center;gap:8px;padding:9px 18px;border-radius:9999px;background:linear-gradient(135deg,#c2410c 0%,#e0603e 100%);border:1px solid rgba(255,152,102,0.65);box-shadow:0 0 18px rgba(224,96,62,0.32);color:#fff;font-weight:600;font-size:12px;cursor:pointer">▶ Запустить моделирование</button>
        <button id="tl-play" class="button button-quiet" type="button" style="display:inline-flex;align-items:center;gap:8px;padding:9px 18px;border-radius:9999px;background:rgba(16,17,22,0.82);border:1px solid rgba(255,255,255,0.16);color:#f0ebe9;font-size:12px;cursor:pointer">▶ Таймлайн (Play)</button>
        <span id="tl-label" style="font-size:12px;color:#d6cecb;margin-left:auto"></span>
      </div>
    </section>

    <section class="card" id="stress-3d-card" style="margin-top:14px;position:relative;padding:0;overflow:hidden;border-radius:18px">
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.08)">
        <div>
          <div class="card-title" style="font-size:13px">3D-симуляция сохранённой базы</div>
          <div class="card-sub" style="font-size:11px">Реакция базы на выбранный сценарий в реальном времени</div>
        </div>
        <button type="button" id="stress-fs-btn" title="На весь экран" aria-label="Fullscreen" style="width:32px;height:32px;padding:0;display:grid;place-items:center;border-radius:10px;background:rgba(12,14,19,0.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.14);color:rgba(240,235,233,0.9);cursor:pointer;box-shadow:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;display:block"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>
      </div>
      <div id="stress-split-wrap" style="display:flex;width:100%;height:380px;background:#090b0f">
        <div id="stress-3d-host" style="position:relative;flex:1;min-width:0;height:100%;background:#090b0f"></div>
        <div id="stress-tl-panel" style="display:none;flex-direction:column;width:44%;min-width:280px;margin:10px 10px 10px 0;height:auto;align-self:stretch;border:1px solid rgba(255,255,255,0.14);background:rgba(10,12,17,0.96);border-radius:16px;padding:12px 14px;gap:10px;box-sizing:border-box">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <div style="font-size:12px;font-weight:700;color:#e6ddd9">Таймлайн и заряд батареи</div>
            <button type="button" id="tl-panel-close" style="background:none;border:none;color:#9c928e;font-size:15px;cursor:pointer;padding:0 4px">✕</button>
          </div>
          <div style="flex:1;min-height:0;position:relative">
            <canvas id="stress-tl-canvas"></canvas>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;background:rgba(16,18,24,0.82);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:8px 10px">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#e6ddd9">
              <span id="tl-cur-info">Час 0 · Батарея: 100% · Баланс: 0 кВт</span>
              <button type="button" id="tl-panel-play" class="liquid-glass-skip" style="padding:4px 12px;font-size:11px;font-weight:600;border-radius:8px;border:1px solid #2563eb;background:rgba(30,58,138,0.55);color:#bfdbfe;cursor:pointer">⏸ Пауза</button>
            </div>
            <input type="range" id="tl-scrubber" min="0" max="${state.stress.durationH}" step="1" value="0" style="width:100%;cursor:pointer">
          </div>
        </div>
      </div>
      <div id="stress-3d-empty" style="display:none;position:absolute;inset:52px 0 0 0;align-items:center;justify-content:center;pointer-events:none;color:#94a3b8;font-size:13px;background:rgba(11,17,22,0.55)">
        Нет сохранённой базы — соберите её в «Проектирование базы» и нажмите «💾 Сохранить».
      </div>
    </section>

    <div id="stress-results" style="margin-top:14px"></div>
  `;

  const card3d = root.querySelector('#stress-3d-card');
  const splitWrap = root.querySelector('#stress-split-wrap');
  const host3d = root.querySelector('#stress-3d-host');
  const fsBtn = root.querySelector('#stress-fs-btn');
  let isFs = false;
  fsBtn.onclick = () => {
    isFs = !isFs;
    if (isFs) {
      card3d.style.cssText = 'position:fixed;inset:0;z-index:9998;margin:0;border-radius:0;padding:0;overflow:hidden;background:#0b1116;display:flex;flex-direction:column';
      if (splitWrap) { splitWrap.style.height = '100%'; splitWrap.style.flex = '1'; splitWrap.style.minHeight = '0'; }
      host3d.style.height = '100%';
      host3d.style.flex = '1';
      fsBtn.textContent = '⤡';
      fsBtn.title = 'Выйти из полного экрана';
    } else {
      card3d.style.cssText = 'margin-top:14px;position:relative;padding:0;overflow:hidden';
      if (splitWrap) { splitWrap.style.height = '380px'; splitWrap.style.flex = ''; splitWrap.style.minHeight = ''; }
      host3d.style.height = '100%';
      host3d.style.flex = '1';
      fsBtn.textContent = '⤢';
      fsBtn.title = 'На весь экран';
    }
  };
  if (window.__stressFsKeyHandler) {
    document.removeEventListener('keydown', window.__stressFsKeyHandler);
  }
  window.__stressFsKeyHandler = (e) => {
    if (!document.body.contains(fsBtn)) {
      document.removeEventListener('keydown', window.__stressFsKeyHandler);
      window.__stressFsKeyHandler = null;
      return;
    }
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyF') {
      e.preventDefault();
      fsBtn.onclick();
    }
  };
  document.addEventListener('keydown', window.__stressFsKeyHandler);

  buildStressScene(card3d, state.stress.scenario, state.stress.intensity);

  root.querySelectorAll('[data-scenario]').forEach(b => b.onclick = () => {
    update('stress.scenario', b.dataset.scenario);
    renderStress(root);
  });
  root.querySelector('#stress-power-save').onchange = e => {
    window.__stressPowerSave = e.target.checked;
  };
  const sc2Params = root.querySelector('#stress-sc2-params');
  const sc2Btn = root.querySelector('#stress-second-sc');
  const sc2Menu = root.querySelector('#stress-sc2-menu');
  const sc2Text = root.querySelector('#stress-sc2-text');
  if (sc2Btn && sc2Menu) {
    sc2Btn.onclick = ev => {
      ev.stopPropagation();
      sc2Menu.style.display = sc2Menu.style.display === 'flex' ? 'none' : 'flex';
    };
    sc2Menu.querySelectorAll('[data-sc2-val]').forEach(opt => {
      opt.onmouseenter = () => { opt.style.background = '#1e2f38'; };
      opt.onmouseleave = () => { opt.style.background = (window.__stressSecondScenario || '') === opt.dataset.sc2Val ? '#1e2f38' : 'transparent'; };
      opt.onclick = ev => {
        ev.stopPropagation();
        const val = opt.dataset.sc2Val;
        window.__stressSecondScenario = val;
        if (sc2Text) sc2Text.textContent = val ? (SC_NAME[val] || val) : 'Нет';
        if (sc2Params) sc2Params.style.display = val ? 'grid' : 'none';
        sc2Menu.style.display = 'none';
      };
    });
    document.addEventListener('click', () => { if (sc2Menu) sc2Menu.style.display = 'none'; }, { once: false });
  }
  const int2 = root.querySelector('#intensity2');
  if (int2) int2.oninput = e => {
    const val = +e.target.value;
    window.__stressSc2Intensity = val;
    e.target.nextElementSibling.value = Math.round(val * 100) + '%';
  };
  const dur2 = root.querySelector('#duration2');
  if (dur2) dur2.oninput = e => {
    const val = +e.target.value;
    window.__stressSc2Duration = val;
    e.target.nextElementSibling.value = val + ' ч';
  };
  for (const [id, key, mult, suffix] of [['intensity', 'intensity', 100, '%'], ['duration', 'durationH', 1, ' ч']]) {
    root.querySelector('#' + id).oninput = e => {
      const val = +e.target.value;
      update('stress.' + key, val);
      e.target.nextElementSibling.value = key === 'intensity' ? Math.round(val * mult) + suffix : val + suffix;
      if (key === 'intensity' && stressStateSetter) stressStateSetter(state.stress.scenario, val);
    };
  }

  const crewSlider = root.querySelector('#stress-crew');
  if (crewSlider) crewSlider.oninput = e => {
    const val = +e.target.value;
    update('habitat.crew', val);
    e.target.nextElementSibling.value = `${val} чел.`;
  };
  const runNow = () => {
    const result = computeSimulation();
    update('results', result);
    showResults(root.querySelector('#stress-results'), result, runNow, card3d);
  };
  root.querySelector('#run-simulation').onclick = runNow;

  // Timeline Play/Pause simulation + split-screen interactive chart
  let tlTimer = null;
  let tlPanelChart = null;
  let tlCurResult = null;
  const tlBtn = root.querySelector('#tl-play');
  const tlLabel = root.querySelector('#tl-label');
  const tlPanel = root.querySelector('#stress-tl-panel');
  const tlClose = root.querySelector('#tl-panel-close');
  const tlPlayBtn = root.querySelector('#tl-panel-play');
  const tlScrubber = root.querySelector('#tl-scrubber');
  const tlCurInfo = root.querySelector('#tl-cur-info');

  const updateTlHour = (h) => {
    if (!tlCurResult || !tlCurResult.timeline) return;
    const maxH = state.stress.durationH;
    const hh = Math.max(0, Math.min(maxH, h));
    const battPct = tlCurResult.timeline.battSeries[hh] ?? 0;
    const net = tlCurResult.timeline.netSeries[hh] ?? 0;
    const text = `Час ${hh}/${maxH} · Батарея: ${battPct}% · Баланс: ${net >= 0 ? '+' : ''}${net} кВт`;
    if (tlLabel) tlLabel.textContent = text;
    if (tlCurInfo) tlCurInfo.textContent = text;
    if (tlScrubber) tlScrubber.value = hh;
    if (tlPanelChart) {
      const baseColors = ['#38bdf8', '#55e0ac', '#f87171'];
      tlPanelChart.data.datasets.forEach((ds, dIdx) => {
        const baseColor = baseColors[dIdx] || '#38bdf8';
        ds.pointRadius = tlCurResult.timeline.hours.map((_, idx) => idx === hh ? 5 : 0);
        ds.pointBackgroundColor = tlCurResult.timeline.hours.map((_, idx) => idx === hh ? '#facc15' : baseColor);
      });
      tlPanelChart.update('none');
    }
  };

  const stopTl = () => {
    if (tlTimer) { cancelAnimationFrame(tlTimer); tlTimer = null; }
    tlBtn.textContent = '▶ Таймлайн (Play)';
    if (tlPlayBtn) tlPlayBtn.textContent = '▶ Play';
  };

  const startTl = (fromHour = 0) => {
    if (!tlCurResult) return;
    stopTl();
    const maxH = state.stress.durationH;
    let lastH = fromHour;
    const startTime = performance.now() - fromHour * 280;
    tlBtn.textContent = '⏸ Пауза';
    if (tlPlayBtn) tlPlayBtn.textContent = '⏸ Пауза';
    const step = (now) => {
      if (!tlTimer) return;
      const cur = Math.floor((now - startTime) / 280);
      if (cur > maxH) { stopTl(); return; }
      if (cur !== lastH) {
        lastH = cur;
        updateTlHour(cur);
      }
      tlTimer = requestAnimationFrame(step);
    };
    tlTimer = requestAnimationFrame(step);
  };

  if (tlClose) tlClose.onclick = () => {
    stopTl();
    if (tlPanel) tlPanel.style.display = 'none';
  };
  if (tlPlayBtn) tlPlayBtn.onclick = () => {
    if (tlTimer) stopTl();
    else startTl(Number(tlScrubber?.value || 0) >= state.stress.durationH ? 0 : Number(tlScrubber?.value || 0));
  };
  if (tlScrubber) tlScrubber.oninput = e => {
    stopTl();
    updateTlHour(Number(e.target.value));
  };

  tlBtn.onclick = () => {
    if (tlTimer) { stopTl(); return; }
    const r = computeSimulation();
    tlCurResult = r;
    update('results', r);
    showResults(root.querySelector('#stress-results'), r, runNow, card3d);

    if (tlPanel) tlPanel.style.display = 'flex';
    if (tlScrubber) { tlScrubber.max = state.stress.durationH; tlScrubber.value = 0; }
    if (tlPanelChart) { tlPanelChart.destroy(); tlPanelChart = null; }
    const cv = root.querySelector('#stress-tl-canvas');
    if (cv && window.Chart && r.timeline) {
      const hrs = r.timeline.hours || [];
      const hasKiloTl = !!state.habitat?.hasKilopower;
      const genSeriesTl = hrs.map((_, i) => {
        const wave = Math.sin((i / Math.max(1, hrs.length - 1)) * Math.PI);
        const factor = state.stress?.scenario === 'dust' ? (0.45 + 0.55 * (1 - wave * (state.stress.intensity || 0.6))) : 1;
        return Number((r.generationKW * factor + (hasKiloTl ? 2.5 : 0)).toFixed(3));
      });
      const shieldBonusTl = state.habitat?.hasShelter ? 0.55 : 1.0;
      const totalRadTl = Math.max(0.05, Number(r.radiationDoseMilliSv || 0.2) * shieldBonusTl);
      const radSeriesTl = hrs.map((_, i) => Number(((totalRadTl * (i + 1)) / Math.max(1, hrs.length)).toFixed(3)));

      tlPanelChart = new Chart(cv, {
        type: 'line',
        data: {
          labels: hrs,
          datasets: [
            {
              label: 'Заряд батареи',
              data: r.timeline.battSeries,
              yAxisID: 'y',
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56,189,248,0.12)',
              borderWidth: 2,
              fill: true,
              tension: 0.4,
              pointRadius: hrs.map((_, i) => i === 0 ? 5 : 0),
              pointHoverRadius: 4,
              pointBackgroundColor: hrs.map((_, i) => i === 0 ? '#facc15' : '#38bdf8')
            },
            {
              label: 'Выработка',
              data: genSeriesTl,
              yAxisID: 'y1',
              borderColor: '#55e0ac',
              backgroundColor: 'rgba(85,224,172,0.10)',
              borderWidth: 2,
              fill: true,
              tension: 0.4,
              pointRadius: 0,
              pointHoverRadius: 4
            },
            {
              label: 'Радиация',
              data: radSeriesTl,
              yAxisID: 'y2',
              borderColor: '#f87171',
              backgroundColor: 'rgba(248,113,113,0.12)',
              borderWidth: 2,
              fill: true,
              tension: 0.4,
              pointRadius: 0,
              pointHoverRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 7 } },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              align: 'center',
              labels: {
                color: '#e6ddd9',
                font: { size: 11, weight: '500' },
                usePointStyle: true,
                pointStyle: 'rectRounded',
                boxWidth: 10,
                boxHeight: 10,
                padding: 18,
                generateLabels: chart => chart.data.datasets.map((ds, i) => ({
                  text: ds.label,
                  fontColor: '#e6ddd9',
                  fillStyle: ds.borderColor,
                  strokeStyle: 'rgba(255,255,255,0.85)',
                  lineWidth: 1.5,
                  lineDash: [],
                  borderRadius: 3,
                  hidden: !chart.isDatasetVisible(i),
                  datasetIndex: i,
                  pointStyle: 'rectRounded'
                }))
              }
            },
            tooltip: {
              backgroundColor: 'rgba(8,9,13,0.94)',
              borderColor: 'rgba(255,255,255,0.12)',
              borderWidth: 1,
              titleColor: '#fff5f2',
              bodyColor: '#e6ddd9',
              padding: 10,
              cornerRadius: 10,
              usePointStyle: true,
              boxWidth: 8,
              boxHeight: 8,
              boxPadding: 6,
              callbacks: {
                labelColor: ctx => ({
                  borderColor: 'rgba(255,255,255,0.85)',
                  backgroundColor: ctx.dataset.borderColor,
                  borderWidth: 1.2,
                  borderRadius: 3
                })
              }
            }
          },
          scales: {
            x: { ticks: { color: '#8a807c', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
            y: { beginAtZero: true, max: 100, position: 'left', ticks: { color: '#7dd3fc', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } },
            y1: { beginAtZero: true, position: 'right', ticks: { color: '#55e0ac', font: { size: 10 } }, grid: { drawOnChartArea: false } },
            y2: { beginAtZero: true, position: 'right', display: false }
          }
        }
      });
    }
    updateTlHour(0);
    startTl(0);
  };

  if (state.results) showResults(root.querySelector('#stress-results'), state.results, runNow, card3d);
}

function showResults(node, r, onRerun, card3d) {
  chart?.destroy();
  chart = null;
  lineChart?.destroy();
  lineChart = null;

  const sc = typeof r.survivalScore === 'number' ? r.survivalScore : (r.netKW >= 0 ? 92 : 45);
  const scColor = sc >= 75 ? '#4ade80' : sc >= 45 ? '#facc15' : '#f87171';
  const scLabel = sc >= 75 ? '🟢 УСТОЙЧИВА' : sc >= 45 ? '🟡 РИСК' : '🔴 КРИТИЧНО';
  const recs = Array.isArray(r.aiRecs) ? r.aiRecs : [];
  const deltaHtml = (typeof r.prevScore === 'number' && r.prevScore !== sc)
    ? `<span style="font-size:12px;color:${sc >= r.prevScore ? '#4ade80' : '#f87171'};margin-left:8px">(было ${r.prevScore}% → ${sc >= r.prevScore ? '+' : ''}${sc - r.prevScore}%)</span>`
    : '';

  node.innerHTML = `
    <div class="card" style="margin-bottom:14px;border-color:${scColor}55;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap">
      <div style="min-width:190px">
        <div class="metric-label">ИНДЕКС ВЫЖИВАЕМОСТИ БАЗЫ</div>
        <div style="font-size:28px;font-weight:800;color:${scColor};line-height:1.15">${sc}% <span style="font-size:13px;font-weight:700;margin-left:6px">${scLabel}</span>${deltaHtml}</div>
      </div>
      <div style="flex:1;min-width:260px;font-size:12px;color:#cbd5e1;line-height:1.5;display:flex;flex-direction:column;gap:6px">
        ${recs.length ? recs.map(x => `<div>✦ ${typeof x === 'string' ? x : x.text}</div>`).join('') : '<div>✦ Отличная конфигурация: база стабильно выдерживает этот сценарий.</div>'}
      </div>
      ${recs.some(x => x && x.fixType) ? `
      <div style="display:flex;flex-direction:column;gap:6px;align-items:stretch;min-width:170px">
        ${recs.map((x, idx) => (x && x.fixType) ? `<button type="button" class="button" data-fix-idx="${idx}" style="padding:6px 14px;font-size:11px;background:#16a34a;border-color:#22c55e;color:#fff;white-space:nowrap;text-align:center">Исправить</button>` : '').join('')}
      </div>` : ''}
    </div>
    <div class="grid grid-4">
      <div class="card metric"><div class="metric-label">ВЫРАБОТКА ЭНЕРГИИ</div><div class="metric-value">${r.generationKW.toFixed(1)} <span style="font-size:11px">кВт</span></div><div class="metric-note">С учётом 3D-модулей</div></div>
      <div class="card metric"><div class="metric-label">ПОТРЕБЛЕНИЕ ЭНЕРГИИ</div><div class="metric-value">${r.loadKW.toFixed(1)} <span style="font-size:11px">кВт</span></div><div class="metric-note">${r.powerSave ? 'Энергосбережение ВКЛ' : 'Экипаж + модули'}</div></div>
      <div class="card metric"><div class="metric-label">БАЛАНС МОЩНОСТИ</div><div class="metric-value ${r.netKW >= 0 ? 'good' : 'bad'}">${r.netKW >= 0 ? '+' : ''}${r.netKW.toFixed(1)} <span style="font-size:11px">кВт</span></div><div class="metric-note">Оценка сценария</div></div>
      <div class="card metric"><div class="metric-label">ДОСТУПНО ОБОРУДОВАНИЯ</div><div class="metric-value">${r.equipmentAvailablePct.toFixed(0)}<span style="font-size:11px">%</span></div><div class="metric-note">Коэффициент сценария</div></div>
    </div>
    <div class="grid grid-2" style="margin-top:14px">
      <section class="card"><div class="card-head"><div><div class="card-title">Сравнение энергобаланса</div><div class="card-sub">кВт · выработка и нагрузка</div></div></div><div class="chart-wrap"><canvas id="stress-chart"></canvas></div></section>
      <section class="card"><div class="card-head"><div><div class="card-title">Заряд батареи во времени (%)</div><div class="card-sub">Динамика разряда за ${r.durationH} ч</div></div></div><div class="chart-wrap"><canvas id="stress-line-chart"></canvas></div></section>
    </div>
    <section class="card" style="margin-top:14px;padding:12px 16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <span style="font-size:12px;color:#cbd5e1">Синхронизация графиков по времени: <strong id="stress-sync-lbl" style="color:#7dd3fc">0 ч</strong></span>
        <input type="range" id="stress-hour-sync" min="0" max="${Math.max(1, (r.timeline?.hours?.length || 1) - 1)}" value="0" style="flex:1;min-width:180px;accent-color:#38bdf8">
      </div>
    </section>
    <div class="grid grid-3" style="margin-top:14px">
      <section class="card"><div class="card-head"><div><div class="card-title">Энергобаланс по часам</div><div class="card-sub">Выработка vs потребление (кВт)</div></div></div><div class="chart-wrap"><canvas id="stress-energy-chart"></canvas></div></section>
      <section class="card"><div class="card-head"><div><div class="card-title">Доза радиации</div><div class="card-sub">Накопленная мЗв и порог 2.0</div></div></div><div class="chart-wrap"><canvas id="stress-rad-chart"></canvas></div></section>
      <section class="card"><div class="card-head"><div><div class="card-title">Запас ресурсов</div><div class="card-sub">Дни автономности экипажа</div></div></div><div class="chart-wrap"><canvas id="stress-res-chart"></canvas></div></section>
    </div>
    <section class="card" style="margin-top:14px">
      <div class="card-head"><div><div class="card-title">Результаты проверки</div><div class="card-sub">${r.issues.length} предупреждений · ${r.scLabel || r.scenario} · ${r.durationH} ч</div></div></div>
      <div class="result-list">
        ${r.issues.length ? r.issues.map(x => `<div class="result"><strong class="warn">ПРОВЕРИТЬ</strong><p>${x}</p></div>`).join('') : '<div class="result"><strong class="good">Пороговые ограничения не нарушены</strong><p>Это упрощённая модель и не является сертификацией безопасности.</p></div>'}
        <div class="result"><strong>Оценка дозы радиации</strong><p>${r.radiationDoseMilliSv.toFixed(3)} мЗв за сценарий (упрощённая модель ослабления)</p></div>
        ${r.hoursToPowerLoss ? `<div class="result"><strong>Автономность аккумулятора</strong><p>${r.hoursToPowerLoss.toFixed(1)} ч при текущем дефиците (${Math.abs(r.netKW).toFixed(1)} кВт)</p></div>` : ''}
      </div>
    </section>
    <div class="data-note">${assumptions.energy.label} ${assumptions.radiation.label}</div>
    <div class="footnote">${r.provenance}</div>
  `;

  // Smart AI architectural auto-integrator for one-click "Исправить" buttons
  node.querySelectorAll('[data-fix-idx]').forEach(btn => {
    btn.onclick = () => {
      const rec = recs[Number(btn.dataset.fixIdx)];
      if (!rec || !rec.fixType) return;
      const base = loadSavedBase() || { modules: state.habitat?.modules || {}, extras: [], links: [], pos: {} };
      base.extras = Array.isArray(base.extras) ? base.extras : [];
      base.links = Array.isArray(base.links) ? base.links : [];
      base.pos = base.pos || {};

      const allPos = () => Object.values(base.pos).filter(Boolean);
      const findNearestKey = (fromPos, filterFn) => {
        let bestK = null, bestD = Infinity;
        Object.entries(base.pos).forEach(([k, p]) => {
          if (!p || !filterFn(k)) return;
          const d = Math.hypot((p.x || 0) - fromPos.x, (p.z || 0) - fromPos.z);
          if (d < bestD) { bestD = d; bestK = k; }
        });
        return bestK;
      };
      const addLink = (k1, k2, kind) => {
        if (!k1 || !k2 || k1 === k2) return;
        const exists = base.links.some(l => {
          const [a, b, t = 'corridor'] = Array.isArray(l) ? l : [l.from, l.to, l.type || 'corridor'];
          return t === kind && ((a === k1 && b === k2) || (a === k2 && b === k1));
        });
        if (!exists) base.links.push([k1, k2, kind]);
      };
      const pickFreeSpot = (anchorX, anchorZ, minR, maxR) => {
        const pts = allPos();
        for (let r = minR; r <= maxR; r += 2) {
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            const cx = Math.round(anchorX + Math.cos(ang) * r);
            const cz = Math.round(anchorZ + Math.sin(ang) * r);
            const free = pts.every(p => Math.hypot((p.x || 0) - cx, (p.z || 0) - cz) >= 4.5);
            if (free) return { x: cx, z: cz };
          }
        }
        return { x: Math.round(anchorX + minR), z: Math.round(anchorZ + minR) };
      };

      const livingKey = findNearestKey({ x: 0, z: 0 }, k => k.startsWith('living_')) || Object.keys(base.pos)[0];
      const livingPos = livingKey ? base.pos[livingKey] : { x: 0, z: 0 };
      const battKey = findNearestKey(livingPos, k => k.includes('battery'));
      const battPos = battKey ? base.pos[battKey] : livingPos;
      const powerHubKey = battKey || livingKey;

      for (let i = 0; i < (rec.fixCount || 1); i++) {
        const t = rec.fixType;
        if (t === 'living') {
          base.modules = base.modules || { living: 0, research: 0, storage: 0, corridor: 0 };
          const curLiving = Object.keys(base.pos).filter(k => k.startsWith('living_')).length;
          const nextIdx = curLiving;
          const key = `living_${nextIdx}`;
          const spot = pickFreeSpot(livingPos.x || 0, livingPos.z || 0, 7, 18);
          base.pos[key] = { x: spot.x, z: spot.z, ry: 0 };
          base.modules.living = curLiving + 1;
          update('habitat.modules.living', base.modules.living);
          if (livingKey && livingKey !== key) addLink(livingKey, key, 'corridor');
          addLink(powerHubKey, key, 'power');
          const sanK = findNearestKey(spot, k => k.includes('sanitation'));
          if (sanK) addLink(sanK, key, 'water');
          continue;
        }
        const key = `extra_${t}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        let spot;
        if (t === 'kilopower') {
          spot = pickFreeSpot(battPos.x || 0, battPos.z || 0, 8, 22);
        } else if (t === 'battery') {
          spot = pickFreeSpot(livingPos.x || 0, livingPos.z || 0, 7, 18);
        } else if (t === 'sanitation' || t === 'greenhouse' || t === 'shelter') {
          spot = pickFreeSpot(livingPos.x || 0, livingPos.z || 0, 6, 16);
        } else {
          spot = pickFreeSpot(livingPos.x || 0, livingPos.z || 0, 6, 20);
        }
        base.extras.push({ key, type: t, x: spot.x, z: spot.z, ry: 0 });
        base.pos[key] = { x: spot.x, z: spot.z, ry: 0 };

        // Auto-wire architectural connections
        if (t === 'kilopower') {
          addLink(key, powerHubKey, 'power');
        } else if (t === 'battery') {
          addLink(key, livingKey, 'power');
          const solarK = findNearestKey(spot, k => k.includes('solar_field') || k.includes('kilopower'));
          if (solarK) addLink(solarK, key, 'power');
        } else if (t === 'sanitation' || t === 'greenhouse') {
          addLink(livingKey, key, 'corridor');
          addLink(key, livingKey, 'water');
          addLink(powerHubKey, key, 'power');
        } else if (t === 'shelter') {
          addLink(livingKey, key, 'corridor');
          addLink(powerHubKey, key, 'power');
        } else {
          addLink(powerHubKey, key, 'power');
        }
      }

      saveBase(base);
      window.__aresPos = base.pos;
      window.__aresExtras = base.extras;
      window.__aresLinks = base.links;
      if (card3d) buildStressScene(card3d, state.stress.scenario, state.stress.intensity);
      if (onRerun) onRerun();
    };
  });

  if (window.Chart) {
    const netKW = Number((r.generationKW - r.loadKW).toFixed(1));
    const hasKilo = !!state.habitat?.hasKilopower;
    const siteName = state.site?.name || 'выбранный участок';
    const scName = SC_NAME[state.stress?.scenario] || state.stress?.scenario || 'сценарий';

    chart = new Chart(node.querySelector('#stress-chart'), {
      type: 'bar',
      data: { labels: ['Выработка', 'Нагрузка'], datasets: [{ data: [r.generationKW, r.loadKW], backgroundColor: ['#55e0ac', '#f2a66c'], borderRadius: 4 }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            padding: 12,
            cornerRadius: 10,
            titleMarginBottom: 6,
            bodySpacing: 6,
            footerMarginTop: 6,
            backgroundColor: 'rgba(10,14,20,0.96)',
            borderColor: 'rgba(85,224,172,0.35)',
            borderWidth: 1,
            callbacks: {
              afterBody: () => {
                const lines = [];
                if (netKW >= 0) {
                  lines.push(`Профицит +${netKW} кВт — база заряжает батареи.`);
                } else {
                  lines.push(`Дефицит ${netKW} кВт — нехватку покрывают аккумуляторы.`);
                }
                if (hasKilo) lines.push('Учтён реактор (стабильный поток).');
                lines.push(`Участок: ${siteName}`);
                return lines;
              }
            }
          }
        },
        scales: { x: { ticks: { color: '#9baab0' }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: '#80909c' }, grid: { color: '#243139' } } }
      }
    });
    if (r.timeline) {
      lineChart = new Chart(node.querySelector('#stress-line-chart'), {
        type: 'line',
        data: {
          labels: r.timeline.hours,
          datasets: [{
            label: 'Заряд батареи',
            data: r.timeline.battSeries,
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56,189,248,0.12)',
            fill: true,
            tension: 0.35,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 7 } },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              align: 'center',
              labels: {
                color: '#e6ddd9',
                font: { size: 11, weight: '500' },
                usePointStyle: true,
                pointStyle: 'rectRounded',
                boxWidth: 10,
                boxHeight: 10,
                padding: 22,
                generateLabels: chart => chart.data.datasets.map((ds, i) => ({
                  text: ds.label,
                  fontColor: '#e6ddd9',
                  fillStyle: ds.borderColor,
                  strokeStyle: 'rgba(255,255,255,0.85)',
                  lineWidth: 1.5,
                  lineDash: [],
                  borderRadius: 3,
                  hidden: !chart.isDatasetVisible(i),
                  datasetIndex: i
                }))
              }
            },
            tooltip: {
              enabled: false,
              external: (ctx) => {
                const { chart: ch, tooltip: tt } = ctx;
                const parent = ch.canvas.parentNode;
                let el = parent.querySelector('.stress-tt-box');
                if (!el) {
                  el = document.createElement('div');
                  el.className = 'stress-tt-box';
                  el.style.cssText = 'position:absolute;pointer-events:none;z-index:20;min-width:190px;max-width:250px;background:rgba(10,14,20,0.96);border:1px solid rgba(56,189,248,0.35);border-radius:12px;padding:10px 12px;color:#e6f0f5;font:12px/1.4 "Exo 2",system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.55);transition:opacity .12s ease;';
                  parent.style.position = 'relative';
                  parent.appendChild(el);
                }
                if (tt.opacity === 0) {
                  el.style.opacity = '0';
                  return;
                }
                const dp = tt.dataPoints?.[0];
                const idx = dp?.dataIndex ?? 0;
                const label = dp?.label ?? `${idx} ч`;
                const series = r.timeline.battSeries || [];
                const cur = Number(series[idx] ?? 0);
                const prev = idx > 0 ? Number(series[idx - 1]) : cur;
                const delta = cur - prev;
                let note = 'Баланс — выработка почти равна нагрузке.';
                if (idx === 0) note = `Старт сценария «${scName}», ${Math.round(cur)}%.`;
                else if (delta < -0.5) note = `Спад ${delta.toFixed(1)}% — нагрузка выше выработки (${hasKilo ? 'страхует реактор' : 'панели просели'}).`;
                else if (delta > 0.5) note = `Восстановление +${delta.toFixed(1)}% — пик прошёл, избыток идёт в батареи.`;
                else if (cur >= 99) note = 'Батареи полные ≈100%, запас энергии в норме.';

                el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px">
                  <strong style="font-size:13px;color:#fff">${label}</strong>
                  <span style="font-size:12px;color:#7dd3fc;font-weight:600">${Math.round(cur)}%</span>
                </div>
                <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.09);border-radius:8px;padding:7px 9px;font-size:11.5px;color:#cbd5e1;line-height:1.35">${note}</div>`;

                parent.style.overflow = 'visible';
                const boxH = el.offsetHeight || 96;
                const x = Math.max(8, tt.caretX + 12);
                const y = Math.min(Math.max(8, parent.clientHeight - boxH - 8), Math.max(8, tt.caretY - boxH / 2));
                el.style.left = `${x}px`;
                el.style.top = `${y}px`;
                el.style.opacity = '1';
              }
            }
          },
          scales: {
            x: { ticks: { color: '#80909c', maxTicksLimit: 10 }, grid: { display: false } },
            y: { beginAtZero: true, max: 100, ticks: { color: '#80909c' }, grid: { color: '#243139' } }
          }
        }
      });

      // 1. Энергобаланс по часам (Выработка vs Потребление, кВт)
      const hrs = r.timeline.hours || [];
      const genSeries = hrs.map((_, i) => {
        const wave = Math.sin((i / Math.max(1, hrs.length - 1)) * Math.PI);
        const factor = state.stress?.scenario === 'dust' ? (0.45 + 0.55 * (1 - wave * (state.stress.intensity || 0.6))) : 1;
        return Number((r.generationKW * factor + (hasKilo ? 2.5 : 0)).toFixed(1));
      });
      const loadSeries = hrs.map(() => Number(r.loadKW.toFixed(1)));
      const energyEl = node.querySelector('#stress-energy-chart');
      let energyChart = null;
      if (energyEl) {
        energyChart = new Chart(energyEl, {
          type: 'line',
          data: {
            labels: hrs,
            datasets: [
              { label: 'Выработка', data: genSeries, borderColor: '#FF682D', backgroundColor: 'rgba(255,104,45,0.14)', fill: true, tension: 0.35, borderWidth: 2, pointRadius: 0 },
              { label: 'Потребление', data: loadSeries, borderColor: '#94a3b8', borderDash: [5, 4], fill: false, tension: 0.1, borderWidth: 1.8, pointRadius: 0 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 7 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                align: 'center',
                labels: {
                  color: '#e6ddd9',
                  font: { size: 11, weight: '500' },
                  usePointStyle: true,
                  pointStyle: 'rectRounded',
                  boxWidth: 10,
                  boxHeight: 10,
                  padding: 22,
                  generateLabels: chart => chart.data.datasets.map((ds, i) => ({
                    text: ds.label,
                    fontColor: '#e6ddd9',
                    fillStyle: ds.borderColor,
                    strokeStyle: 'rgba(255,255,255,0.85)',
                    lineWidth: 1.5,
                    lineDash: [],
                    borderRadius: 3,
                    hidden: !chart.isDatasetVisible(i),
                    datasetIndex: i,
                    pointStyle: 'rectRounded'
                  }))
                }
              },
              tooltip: {
                enabled: false,
                external: (ctx) => {
                  const { chart: ch, tooltip: tt } = ctx;
                  let el = document.getElementById('stress-tt-energy');
                  if (!el) {
                    el = document.createElement('div');
                    el.id = 'stress-tt-energy';
                    el.style.cssText = 'position:fixed;pointer-events:none;z-index:99999;white-space:nowrap;background:rgba(8,9,13,0.96);border:1px solid rgba(255,255,255,0.14);border-radius:10px;padding:8px 11px;color:#e6ddd9;font:12px/1.45 "Exo 2",system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.65);transition:opacity .08s ease;opacity:0;';
                    document.body.appendChild(el);
                  }
                  if (tt.opacity === 0) { el.style.opacity = '0'; return; }
                  const title = tt.title?.[0] || '';
                  const rows = (tt.dataPoints || []).map(dp => {
                    const col = dp.dataset.borderColor || '#FF682D';
                    return `<div style="display:flex;align-items:center;gap:7px"><span style="width:8px;height:8px;border-radius:2px;background:${col};border:1px solid rgba(255,255,255,0.85);display:inline-block"></span><span>${dp.dataset.label}: <strong>${dp.formattedValue}</strong></span></div>`;
                  }).join('');
                  el.innerHTML = `<div style="font-weight:700;color:#fff5f2;margin-bottom:3px">${title}</div>${rows}`;
                  const rect = ch.canvas.getBoundingClientRect();
                  const boxH = el.offsetHeight || 56;
                  el.style.left = `${rect.left + tt.caretX + 12}px`;
                  el.style.top = `${rect.top + tt.caretY - boxH / 2}px`;
                  el.style.opacity = '1';
                }
              }
            },
            scales: {
              x: { ticks: { color: '#8a807c', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
              y: { beginAtZero: true, ticks: { color: '#9c928e', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } }
            }
          }
        });
      }

      // 2. Накопленная доза радиации (мЗв) и безопасный порог 2.0 мЗв
      const shieldBonus = state.habitat?.hasShelter ? 0.55 : 1.0;
      const totalRad = Math.max(0.05, Number(r.radiationDoseMilliSv || 0.2) * shieldBonus);
      const radSeries = hrs.map((_, i) => Number(((totalRad * (i + 1)) / Math.max(1, hrs.length)).toFixed(3)));
      const radLimit = hrs.map(() => 2.0);
      const radEl = node.querySelector('#stress-rad-chart');
      let radChart = null;
      if (radEl) {
        radChart = new Chart(radEl, {
          type: 'line',
          data: {
            labels: hrs,
            datasets: [
              { label: 'Доза', data: radSeries, borderColor: '#f87171', backgroundColor: 'rgba(248,113,113,0.14)', fill: true, tension: 0.35, borderWidth: 2, pointRadius: 0 },
              { label: 'Лимит 2.0', data: radLimit, borderColor: '#fbbf24', borderDash: [5, 4], pointRadius: 0, fill: false, borderWidth: 1.8 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 7 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                align: 'center',
                labels: {
                  color: '#e6ddd9',
                  font: { size: 11, weight: '500' },
                  usePointStyle: true,
                  pointStyle: 'rectRounded',
                  boxWidth: 10,
                  boxHeight: 10,
                  padding: 22,
                  generateLabels: chart => chart.data.datasets.map((ds, i) => ({
                    text: ds.label,
                    fontColor: '#e6ddd9',
                    fillStyle: ds.borderColor,
                    strokeStyle: 'rgba(255,255,255,0.85)',
                    lineWidth: 1.5,
                    lineDash: [],
                    borderRadius: 3,
                    hidden: !chart.isDatasetVisible(i),
                    datasetIndex: i,
                    pointStyle: 'rectRounded'
                  }))
                }
              },
              tooltip: {
                enabled: false,
                external: (ctx) => {
                  const { chart: ch, tooltip: tt } = ctx;
                  let el = document.getElementById('stress-tt-rad');
                  if (!el) {
                    el = document.createElement('div');
                    el.id = 'stress-tt-rad';
                    el.style.cssText = 'position:fixed;pointer-events:none;z-index:99999;white-space:nowrap;background:rgba(8,9,13,0.96);border:1px solid rgba(255,255,255,0.14);border-radius:10px;padding:8px 11px;color:#e6ddd9;font:12px/1.45 "Exo 2",system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.65);transition:opacity .08s ease;opacity:0;';
                    document.body.appendChild(el);
                  }
                  if (tt.opacity === 0) { el.style.opacity = '0'; return; }
                  const title = tt.title?.[0] || '';
                  const rows = (tt.dataPoints || []).map(dp => {
                    const col = dp.dataset.borderColor || '#f87171';
                    return `<div style="display:flex;align-items:center;gap:7px"><span style="width:8px;height:8px;border-radius:2px;background:${col};border:1px solid rgba(255,255,255,0.85);display:inline-block"></span><span>${dp.dataset.label}: <strong>${dp.formattedValue}</strong></span></div>`;
                  }).join('');
                  el.innerHTML = `<div style="font-weight:700;color:#fff5f2;margin-bottom:3px">${title}</div>${rows}`;
                  const rect = ch.canvas.getBoundingClientRect();
                  const boxH = el.offsetHeight || 56;
                  el.style.left = `${rect.left + tt.caretX + 12}px`;
                  el.style.top = `${rect.top + tt.caretY - boxH / 2}px`;
                  el.style.opacity = '1';
                }
              }
            },
            scales: {
              x: { ticks: { color: '#8a807c', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
              y: { beginAtZero: true, ticks: { color: '#9c928e', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } }
            }
          }
        });
      }

      // 3. Запас ресурсов (дни автономности экипажа)
      const crewN = Math.max(1, Number(state.habitat?.crew || state.resources?.crew || 6));
      const ghBonus = state.habitat?.hasGreenhouse ? 1.45 : 1.0;
      const waterDays = Math.round((crewN * 25 * 45) / (crewN * 25));
      const o2Days = Math.round(52 * ghBonus);
      const foodDays = Math.round(38 * ghBonus);
      const resEl = node.querySelector('#stress-res-chart');
      if (resEl) {
        new Chart(resEl, {
          type: 'bar',
          data: {
            labels: ['Вода', 'Кислород', 'Еда'],
            datasets: [{ label: 'Дни', data: [waterDays, o2Days, foodDays], backgroundColor: ['#38bdf8', '#55e0ac', '#f2a66c'], borderRadius: 6 }]
          },
          options: {
            indexAxis: 'y',
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { beginAtZero: true, ticks: { color: '#80909c' }, grid: { color: '#243139' } },
              y: { ticks: { color: '#cbd5e1' }, grid: { display: false } }
            }
          }
        });
      }

      // 4. Синхронный ползунок часа сразу для всех временных графиков
      const syncSlider = node.querySelector('#stress-hour-sync');
      const syncLbl = node.querySelector('#stress-sync-lbl');
      if (syncSlider) {
        syncSlider.oninput = () => {
          const i = Number(syncSlider.value) || 0;
          if (syncLbl) syncLbl.textContent = hrs[i] || `${i} ч`;
          [lineChart, energyChart, radChart].forEach(ch => {
            if (!ch) return;
            ch.setActiveElements([{ datasetIndex: 0, index: i }]);
            ch.tooltip?.setActiveElements([{ datasetIndex: 0, index: i }], { x: 0, y: 0 });
            ch.update('none');
          });
        };
      }
    }
  }
}
