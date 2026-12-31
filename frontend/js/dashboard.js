import { state } from './state.js';
import { assumptions, optimize, resourcesFor } from './models.js';
import { renderHabitat, disposeHabitat } from './habitat.js';

let dashChart = null;
let dashCleanup = null;

function disposeDashboardScene() {
  if (dashChart) {
    try { dashChart.destroy(); } catch {}
    dashChart = null;
  }
  if (dashCleanup) {
    try { dashCleanup(); } catch {}
    dashCleanup = null;
  }
}

function getSavedBase() {
  try {
    return JSON.parse(localStorage.getItem('aresplan_saved_base') || 'null');
  } catch {
    return null;
  }
}

function calcStatus(val, warnThreshold, critThreshold, higherIsBetter = true) {
  if (val === null || val === undefined || Number.isNaN(val)) return 'unknown';
  if (higherIsBetter) {
    if (val <= critThreshold) return 'critical';
    if (val <= warnThreshold) return 'warning';
    return 'normal';
  }
  if (val >= critThreshold) return 'critical';
  if (val >= warnThreshold) return 'warning';
  return 'normal';
}

const STATUS_LABEL = {
  normal: 'Normal',
  warning: 'Warning',
  critical: 'Critical',
  unknown: 'Unknown'
};

function renderBadge(status) {
  return `<span class="mc-status-badge is-${status}">${STATUS_LABEL[status] || 'Unknown'}</span>`;
}

function extractModulesFromSavedBase(savedBase) {
  if (!savedBase) return [];
  if (Array.isArray(savedBase.modules)) return savedBase.modules;
  const list = [];
  const pos = savedBase.pos || {};
  const counts = savedBase.modules && typeof savedBase.modules === 'object' ? savedBase.modules : {};
  const pushTyped = (type, count) => {
    for (let i = 0; i < (Number(count) || 0); i++) {
      const key = `${type}-${i}`;
      const p = pos[key] || pos[`${type}_${i}`] || pos[type] || null;
      list.push({
        type,
        label: `${type.toUpperCase()} #${i + 1}`,
        x: p?.x,
        y: p?.y,
        z: p?.z,
        rotY: p?.rotY
      });
    }
  };
  Object.entries(counts).forEach(([type, count]) => pushTyped(type, count));
  if (Array.isArray(savedBase.extras)) {
    savedBase.extras.forEach((ex, i) => {
      const type = String(ex?.type || ex?.kind || ex || 'extra').toLowerCase();
      const key = ex?.id || `${type}-${i}`;
      const p = pos[key] || ex?.pos || ex || {};
      list.push({
        type,
        label: ex?.label || ex?.name || `${type.toUpperCase()} #${i + 1}`,
        x: p?.x,
        y: p?.y,
        z: p?.z,
        rotY: p?.rotY
      });
    });
  } else if (savedBase.extras && typeof savedBase.extras === 'object') {
    Object.entries(savedBase.extras).forEach(([type, count]) => pushTyped(type, count));
  }
  return list;
}

function mount3DBaseOverview(host, infoEl, savedBase) {
  if (!window.THREE) {
    host.innerHTML = `<div class="mc-3d-empty">Three.js не загружен.</div>`;
    return () => {};
  }

  const modules = extractModulesFromSavedBase(savedBase);
  if (!modules.length) {
    host.innerHTML = `
      <div class="mc-3d-empty">
        <div>Сохранённая база пока не создана.</div>
        <button type="button" class="button" id="mc-empty-go-ares">Открыть Habitat Designer</button>
      </div>`;
    const btn = host.querySelector('#mc-empty-go-ares');
    if (btn) btn.onclick = () => { location.hash = 'ares'; };
    return () => {};
  }

  const width = host.clientWidth || 520;
  const height = host.clientHeight || 290;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c0a0a');
  scene.fog = new THREE.FogExp2('#0c0a0a', 0.018);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 300);
  camera.position.set(18, 14, 18);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  const controls = window.OrbitControls ? new THREE.OrbitControls(camera, renderer.domElement) : null;
  if (controls) {
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 6;
    controls.maxDistance = 60;
  }

  scene.add(new THREE.AmbientLight('#ffe8dc', 0.65));
  const dirLight = new THREE.DirectionalLight('#ffb088', 1.25);
  dirLight.position.set(20, 32, 16);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight('#7ec8e3', 0.35);
  rimLight.position.set(-18, 10, -14);
  scene.add(rimLight);

  const grid = new THREE.GridHelper(60, 30, '#4a281d', '#1f1817');
  scene.add(grid);

  const pickables = [];
  const palette = {
    living: '#e8e2de',
    research: '#7dd3fc',
    storage: '#fbbf24',
    corridor: '#94a3b8',
    solar: '#38bdf8',
    greenhouse: '#4ade80',
    reactor: '#FF682D'
  };

  modules.forEach((m, idx) => {
    const type = String(m.type || m.kind || 'living').toLowerCase();
    const color = palette[type] || '#cbd5e1';
    const x = Number(m.x ?? (idx % 4 - 1.5) * 4.5);
    const z = Number(m.z ?? (Math.floor(idx / 4) - 1) * 4.5);
    const y = Number(m.y ?? 0);

    let geom;
    if (type.includes('solar')) {
      geom = new THREE.BoxGeometry(2.6, 0.16, 1.6);
    } else if (type.includes('living') || type.includes('dome') || type.includes('green')) {
      geom = new THREE.SphereGeometry(1.4, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    } else if (type.includes('corridor')) {
      geom = new THREE.CylinderGeometry(0.45, 0.45, 2.8, 12);
      geom.rotateZ(Math.PI / 2);
    } else {
      geom = new THREE.CylinderGeometry(1.1, 1.25, 1.6, 16);
    }

    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.25 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y + (type.includes('solar') ? 0.4 : 0.8), z);
    if (m.rotY !== undefined) mesh.rotation.y = Number(m.rotY) || 0;
    mesh.userData = {
      name: m.label || m.name || type.toUpperCase(),
      type,
      x: x.toFixed(1),
      z: z.toFixed(1)
    };
    scene.add(mesh);
    pickables.push(mesh);
  });

  if (pickables.length) {
    const box = new THREE.Box3();
    pickables.forEach(obj => box.expandByObject(obj));
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 8);
    const dist = maxDim * 1.45;
    camera.position.set(center.x + dist * 0.78, center.y + dist * 0.62, center.z + dist * 0.78);
    if (controls) {
      controls.target.copy(center);
      controls.update();
    } else {
      camera.lookAt(center);
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const onClick = (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    if (hits.length && infoEl) {
      const d = hits[0].object.userData;
      infoEl.style.display = 'block';
      infoEl.textContent = `${d.name} · тип: ${d.type} · позиция: (${d.x}, ${d.z}) м`;
    }
  };
  renderer.domElement.addEventListener('click', onClick);

  let rafId = 0;
  const animate = () => {
    rafId = requestAnimationFrame(animate);
    if (controls) controls.update();
    renderer.render(scene, camera);
  };
  animate();

  const onResize = () => {
    const w = host.clientWidth || 520;
    const h = host.clientHeight || 290;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('click', onClick);
    if (controls) controls.dispose();
    renderer.dispose();
  };
}

function mountEnergyChart(canvas) {
  if (!window.Chart || !canvas) return;
  const a = assumptions.energy;
  const panels = Number(state.habitat.panels) || 0;
  const crew = Number(state.habitat.crew) || 0;
  const batteryCap = Math.max(1, Number(state.habitat.batteryKWh) || 120);
  const loadKW = Number((crew * a.crewKW + a.baseKW).toFixed(1));

  const labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
  const production = [];
  const consumption = [];
  const battery = [];
  let soc = 100;

  for (let h = 0; h < 24; h++) {
    const daylight = Math.max(0, Math.sin(((h - 6) / 12) * Math.PI));
    const gen = Number((panels * a.perPanelKW * daylight).toFixed(1));
    const net = gen - loadKW;
    soc = Math.max(0, Math.min(100, soc + (net / batteryCap) * 100));
    production.push(gen);
    consumption.push(loadKW);
    battery.push(Number(soc.toFixed(1)));
  }

  dashChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Energy Production',
          data: production,
          borderColor: '#FF682D',
          backgroundColor: 'rgba(255,104,45,0.14)',
          tension: 0.35,
          fill: true,
          borderWidth: 2,
          pointRadius: 0
        },
        {
          label: 'Energy Consumption',
          data: consumption,
          borderColor: '#94a3b8',
          borderDash: [5, 4],
          tension: 0.1,
          borderWidth: 1.8,
          pointRadius: 0
        },
        {
          label: 'Battery Charge',
          data: battery,
          borderColor: '#38bdf8',
          yAxisID: 'y1',
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 0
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
        x: {
          ticks: { color: '#8a807c', maxTicksLimit: 8, font: { size: 10 } },
          grid: { color: 'rgba(255,255,255,0.04)' }
        },
        y: {
          ticks: { color: '#9c928e', font: { size: 10 } },
          grid: { color: 'rgba(255,255,255,0.05)' }
        },
        y1: {
          position: 'right',
          min: 0,
          max: 100,
          ticks: { color: '#7dd3fc', font: { size: 10 }, callback: v => `${v}%` },
          grid: { drawOnChartArea: false }
        }
      }
    }
  });
}

export function renderDashboard(root) {
  disposeDashboardScene();

  const savedBase = getSavedBase();
  const r = resourcesFor(state.resources);
  const res = state.results;
  const crew = Number(state.habitat.crew) || 0;
  const panels = Number(state.habitat.panels) || 0;
  const shieldingM = Number(state.habitat.shieldingM) || 0;
  const livingMods = Number(state.habitat.modules?.living) || 0;
  const crewCap = livingMods > 0 ? livingMods * 6 : null;
  const crewPct = crewCap ? Math.min(100, Math.round((crew / crewCap) * 100)) : Math.min(100, Math.round((crew / 40) * 100));

  const hasDrill = Array.isArray(savedBase?.extras) && savedBase.extras.some(ex => String(ex?.type || '').toLowerCase() === 'drill');
  const genKW = panels * assumptions.energy.perPanelKW;
  const loadKW = crew * assumptions.energy.crewKW + assumptions.energy.baseKW + (hasDrill ? 3.5 : 0);
  const energyMargin = genKW - loadKW;
  const energyPct = Math.max(0, Math.min(100, Math.round((genKW / Math.max(1, loadKW)) * 100)));
  const energyStatus = energyMargin >= 0 ? 'normal' : energyMargin > -10 ? 'warning' : 'critical';

  const SHELTER_CAPACITY = 6;
  const shelterCount = Array.isArray(savedBase?.extras)
    ? savedBase.extras.filter(ex => String(ex?.type || '').toLowerCase() === 'shelter').length
    : 0;
  const shelterCap = shelterCount * SHELTER_CAPACITY;
  const radStatus = crew === 0 ? 'normal' : (shelterCap >= crew ? 'normal' : shelterCap > 0 ? 'warning' : 'critical');
  const radPct = crew === 0 ? 100 : Math.min(100, Math.round((shelterCap / crew) * 100));

  const commStatus = livingMods > 0
    ? (energyStatus === 'critical' ? 'warning' : 'normal')
    : 'critical';
  const waterRecStatus = (livingMods > 0 || hasDrill)
    ? (energyStatus === 'critical' ? 'warning' : 'normal')
    : 'warning';
  const thermalStatus = res?.scenario === 'temperature'
    ? (res.thermalDeltaC > 20 ? 'warning' : 'normal')
    : (energyStatus === 'critical' ? 'critical' : (shieldingM >= 1.5 ? 'normal' : 'warning'));

  const systems = [
    { name: 'Life Support', status: crew > 0 ? ((livingMods > 0 || hasDrill) ? 'normal' : 'warning') : 'unknown' },
    { name: 'Power System', status: energyStatus },
    { name: 'Communication', status: commStatus },
    { name: 'Radiation Shielding', status: radStatus },
    { name: 'Water Recycling', status: waterRecStatus },
    { name: 'Thermal Control', status: thermalStatus }
  ];

  const hasCrit = systems.some(s => s.status === 'critical');
  const hasWarn = systems.some(s => s.status === 'warning');
  const overallStatus = hasCrit ? 'critical' : hasWarn ? 'warning' : 'normal';
  const normalCount = systems.filter(s => s.status === 'normal').length;
  const healthPct = Math.round((normalCount / systems.length) * 100);

  const opt = optimize(state.habitat, 'balanced');
  const rec = opt?.selected || null;

  const issues = [];
  if (energyMargin < 0) issues.push(`Дефицит энергии: ${energyMargin.toFixed(1)} кВт (необходимо больше панелей или снижение нагрузки).`);
  if (crew > 0 && shelterCap < crew) issues.push(`Недостаточно мест в убежищах: ${shelterCap}/${crew} чел. (1 убежище = ${SHELTER_CAPACITY} мест).`);
  if (res?.issues?.length) res.issues.forEach(i => issues.push(i));

  const activity = [];
  if (state.project.updatedAt) activity.push({ text: 'Изменение параметров конфигурации базы', time: state.project.updatedAt.slice(0, 16).replace('T', ' ') });
  if (res) activity.push({ text: `Запуск стресс-теста: ${res.scenario.toUpperCase()} (${res.durationH} ч)`, time: 'Последний расчёт' });
  if (state.optimization.result?.selected) activity.push({ text: `Результат оптимизации: ${state.optimization.result.selected.panels} панелей · ${state.optimization.result.selected.shieldingM.toFixed(1)} м защиты`, time: 'Сохранено' });
  if (savedBase?.modules?.length) activity.push({ text: `Конфигурация 3D-базы: ${savedBase.modules.length} объектов`, time: 'В браузере' });

  root.innerHTML = `
    <div class="mc-header">
      <div>
        <div class="mc-eyebrow">QYZYL / MISSION CONTROL</div>
        <div class="mc-site-row">
          <span class="mc-site-name">${state.site.name}</span>
          <span class="mc-site-coords">${state.site.latitude.toFixed(2)}° N · ${state.site.longitude.toFixed(2)}° E</span>
        </div>
      </div>
    </div>

    <div class="mc-kpi-grid">
      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">Crew Capacity</span>${renderBadge(crewCap ? (crew <= crewCap ? 'normal' : 'warning') : 'unknown')}</div>
        <div class="mc-kpi-value">${crew}<span class="mc-kpi-unit">${crewCap ? `/ ${crewCap} чел.` : 'чел.'}</span></div>
        <div class="mc-bar"><span class="is-${crewCap ? (crew <= crewCap ? 'normal' : 'warning') : 'unknown'}" style="width:${crewPct}%"></span></div>
        <div class="mc-kpi-note">${livingMods} жилых модулей</div>
      </div>

      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">Energy Status</span>${renderBadge(energyStatus)}</div>
        <div class="mc-kpi-value">${energyMargin >= 0 ? '+' : ''}${energyMargin.toFixed(1)}<span class="mc-kpi-unit">кВт</span></div>
        <div class="mc-bar"><span class="is-${energyStatus}" style="width:${energyPct}%"></span></div>
        <div class="mc-kpi-note">${panels} панелей · нагрузка ${loadKW.toFixed(1)} кВт</div>
      </div>

      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">Water Reserves</span>${renderBadge('normal')}</div>
        <div class="mc-kpi-value">${Math.round(r.waterL).toLocaleString()}<span class="mc-kpi-unit">л</span></div>
        <div class="mc-bar"><span class="is-normal" style="width:82%"></span></div>
        <div class="mc-kpi-note">План на ${state.resources.durationDays} сут. (+${r.reservePct}% резерв)</div>
      </div>

      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">Oxygen Reserves</span>${renderBadge('normal')}</div>
        <div class="mc-kpi-value">${Math.round(r.oxygenKg).toLocaleString()}<span class="mc-kpi-unit">кг</span></div>
        <div class="mc-bar"><span class="is-normal" style="width:80%"></span></div>
        <div class="mc-kpi-note">${state.resources.oxygenKgPerPersonDay} кг/чел./сут.</div>
      </div>

      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">Radiation Protection</span>${renderBadge(radStatus)}</div>
        <div class="mc-kpi-value">${shelterCap}/${crew}<span class="mc-kpi-unit">мест</span></div>
        <div class="mc-bar"><span class="is-${radStatus}" style="width:${radPct}%"></span></div>
        <div class="mc-kpi-note">${shelterCount === 0 ? `Нет убежищ · нужно ${Math.ceil(crew / SHELTER_CAPACITY)} шт.` : `${shelterCount} убежищ · ${SHELTER_CAPACITY} чел./шт.`}</div>
      </div>

      <div class="mc-kpi-card">
        <div class="mc-kpi-top"><span class="mc-kpi-label">System Health</span>${renderBadge(overallStatus)}</div>
        <div class="mc-kpi-value">${healthPct}%<span class="mc-kpi-unit">${normalCount}/${systems.length} OK</span></div>
        <div class="mc-bar"><span class="is-${overallStatus}" style="width:${healthPct}%"></span></div>
        <div class="mc-kpi-note">Часть подсистем без датчиков (Unknown)</div>
      </div>
    </div>

    <div class="mc-main-grid">
      <section class="mc-card">
        <div class="mc-card-head">
          <div>
            <div class="mc-card-title">3D BASE OVERVIEW</div>
            <div class="mc-card-sub">Вращение камеры и zoom · клик по модулю покажет параметры</div>
          </div>
          <button type="button" class="button" data-go="ares">Habitat Designer</button>
        </div>
        <div class="mc-3d-wrap mc-3d-habitat-embed" id="mc-3d-card" style="position:relative"></div>
        <div class="mc-3d-info" id="mc-3d-info" style="display:none"></div>
      </section>

      <section class="mc-card">
        <div class="mc-card-head">
          <div>
            <div class="mc-card-title">SYSTEM HEALTH</div>
            <div class="mc-card-sub">Мониторинг подсистем по данным проекта</div>
          </div>
        </div>
        <div class="mc-health-list">
          ${systems.map(s => `
            <div class="mc-health-row">
              <div class="mc-health-name"><span class="mc-health-dot is-${s.status}"></span>${s.name}</div>
              ${renderBadge(s.status)}
            </div>
          `).join('')}
        </div>
      </section>
    </div>

    <div class="mc-bottom-grid">
      <section class="mc-card">
        <div class="mc-card-head">
          <div>
            <div class="mc-card-title">ENERGY ANALYTICS</div>
            <div class="mc-card-sub">Суточный профиль: производство / потребление / заряд батареи</div>
          </div>
        </div>
        <div class="mc-chart-box"><canvas id="mc-energy-chart"></canvas></div>
      </section>

      <section class="mc-card">
        <div class="mc-card-head">
          <div>
            <div class="mc-card-title">AI INSIGHTS</div>
            <div class="mc-card-sub">Анализ конфигурации и рекомендации</div>
          </div>
          <span class="mc-status-badge is-warning">Demo Recommendation</span>
        </div>
        <div class="mc-insights-list">
          ${issues.length
            ? issues.slice(0, 3).map(txt => `<div class="mc-insight-item">${txt}</div>`).join('')
            : `<div class="mc-insight-item">Критических проблем по текущим допущениям не выявлено.</div>`}
        </div>
        <div class="mc-compare-grid">
          <div class="mc-compare-box">
            <strong>ТЕКУЩАЯ</strong>
            Панели: ${panels} шт.<br>
            Защита: ${shieldingM.toFixed(1)} м<br>
            Баланс: ${energyMargin >= 0 ? '+' : ''}${energyMargin.toFixed(1)} кВт
          </div>
          <div class="mc-compare-box">
            <strong>РЕКОМЕНДУЕМАЯ</strong>
            ${rec
              ? `Панели: ${rec.panels} шт.<br>Защита: ${rec.shieldingM.toFixed(1)} м<br>Баланс (буря): +${rec.energyMarginKW.toFixed(1)} кВт`
              : `Нет подходящего варианта в текущих границах поиска.`}
          </div>
        </div>
        <button type="button" class="button button-quiet full" data-go="optimization">Открыть AI Optimization</button>
      </section>
    </div>

    <section class="mc-card">
      <div class="mc-card-head">
        <div>
          <div class="mc-card-title">MISSION ACTIVITY</div>
          <div class="mc-card-sub">Последние события, тесты и изменения конфигурации</div>
        </div>
      </div>
      ${activity.length
        ? `<div class="mc-activity-list">${activity.map(a => `<div class="mc-activity-row"><span>${a.text}</span><span class="mc-activity-time">${a.time}</span></div>`).join('')}</div>`
        : `<div class="mc-empty-note">История событий пуста. Сохраните базу или запустите стресс-тест.</div>`}
    </section>
  `;

  root.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { location.hash = b.dataset.go; }; });
  const mc3dCard = root.querySelector('#mc-3d-card');
  if (mc3dCard) {
    renderHabitat(mc3dCard);
    dashCleanup = () => disposeHabitat();
  }
  mountEnergyChart(root.querySelector('#mc-energy-chart'));
}
