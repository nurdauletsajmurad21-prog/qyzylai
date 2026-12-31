import { state, update } from './state.js';

let renderer, frame, observer, keyHandler, cleanup = () => {};
const labels = {
  living: 'Living module',
  research: 'Research lab',
  storage: 'Storage',
  corridor: 'Corridor'
};

const EXTRA_SECTIONS = [
  {
    title: 'Энергетика и тепло',
    items: [
      { id: 'solar_field', name: 'Солнечные панели', color: '#0ea5e9', icon: '▦', desc: 'Основной источник энергии днём, с поворотом к солнцу.' },
      { id: 'kilopower', name: 'Реактор', color: '#f59e0b', icon: '☢', desc: 'Компактный ядерный генератор для ночи и пылевых бурь.' },
      { id: 'battery', name: 'Аккумуляторный блок', color: '#eab308', icon: '▮', desc: 'Накопители энергии для сглаживания перепадов день/ночь.' },
      { id: 'radiator', name: 'Радиаторы охлаждения', color: '#94a3b8', icon: '▤', desc: 'Внешние панели для сброса лишнего тепла от оборудования.' },
    ],
  },
  {
    title: 'Производство и ресурсы (ISRU)',
    items: [
      { id: 'greenhouse', name: 'Оранжерея / Теплица', color: '#22c55e', icon: '❋', desc: 'Гидропоника: выращивание еды и переработка CO₂ в O₂.' },
      { id: 'regolith', name: 'Переработка реголита', color: '#d97706', icon: '◧', desc: 'Добыча воды из льда/грунта и сырьё для 3D-печати.' },
      { id: 'sabatier', name: 'Топливный завод', color: '#f97316', icon: '⬡', desc: 'Реактор Сабатье: производство метана (CH₄) и LOX.' },
      { id: 'drill', name: 'Буровая установка (ISRU 3-в-1)', color: '#64748b', icon: '▲', desc: 'Комплекс 3-в-1: бурение льда и грунта, плавление и фильтрация воды, электролиз H₂O → O₂ + H₂.' },
    ],
  },
  {
    title: 'Транспорт и логистика',
    items: [
      { id: 'garage', name: 'Гараж для роверов', color: '#475569', icon: '⌂', desc: 'Бокс для обслуживания, ремонта и зарядки марсоходов.' },
      { id: 'charger', name: 'Зарядная станция', color: '#38bdf8', icon: '⚡', desc: 'Выносная площадка для подзарядки дронов и роверов.' },
      { id: 'droneport', name: 'Дрон-порт', color: '#a855f7', icon: '✦', desc: 'Площадка для марсианских вертолётов и дронов разведки.' },
    ],
  },
  {
    title: 'Жильё и безопасность',
    items: [
      { id: 'junction', name: 'Узел коридоров (T/X)', color: '#7d8991', icon: '╋', desc: 'Перекрёсток для соединения модулей в сетку и кольца.' },
      { id: 'shelter', name: 'Радиац. убежище', color: '#ef4444', icon: '⛨', desc: 'Укреплённый отсек с реголитом/водой на случай вспышек.' },
      { id: 'workshop', name: 'Мастерская (3D-печать)', color: '#fb923c', icon: '⚙', desc: 'Цех для ремонта скафандров, инструментов и деталей.' },
      { id: 'gym', name: 'Спортзал / Отдых', color: '#2dd4bf', icon: '◉', desc: 'Купол с тренажёрами для поддержки формы при 0.38g.' },
      { id: 'sanitation', name: 'Санитарный блок', color: '#06b6d4', icon: '≋', desc: 'Замкнутый цикл очистки воды и утилизации отходов.' },
    ],
  },
  {
    title: 'Внешние защитные и научные',
    items: [
      { id: 'weather', name: 'Метеостанция', color: '#cbd5e1', icon: '⌖', desc: 'Датчики ветра, давления, радиации и пылевых бурь.' },
      { id: 'blast_wall', name: 'Защитная стена', color: '#78716c', icon: '▬', desc: 'Насыпь от выхлопа между площадкой и модулями базы.' },
      { id: 'telescope', name: 'Обсерватория', color: '#e2e8f0', icon: '◎', desc: 'Выносной телескоп вдали от засветки и вибраций базы.' },
    ],
  },
];

const EXTRA_SVG = {
  solar_field: `<rect x="18" y="34" width="28" height="28" rx="2" fill="#0ea5e9" opacity="0.82" stroke="#bae6fd" stroke-width="1.5"/><rect x="54" y="34" width="28" height="28" rx="2" fill="#0ea5e9" opacity="0.82" stroke="#bae6fd" stroke-width="1.5"/><line x1="32" y1="34" x2="32" y2="62" stroke="#0c4a6e" stroke-width="1.5"/><line x1="68" y1="34" x2="68" y2="62" stroke="#0c4a6e" stroke-width="1.5"/><rect x="30" y="62" width="4" height="10" fill="#64748b"/><rect x="66" y="62" width="4" height="10" fill="#64748b"/>`,
  kilopower: `<ellipse cx="50" cy="68" rx="22" ry="6" fill="#25313a" stroke="#64748b" stroke-width="1.5"/><rect x="44" y="42" width="12" height="24" rx="2" fill="#f59e0b" opacity="0.9"/><rect x="47" y="31" width="6" height="12" fill="#94a3b8"/><path d="M22,32 L50,22 L78,32 Z" fill="#e2e8f0" opacity="0.92" stroke="#cbd5e1" stroke-width="1"/>`,
  battery: `<ellipse cx="50" cy="68" rx="30" ry="6" fill="#1e293b" stroke="#475569" stroke-width="1.5"/><rect x="24" y="40" width="11" height="26" rx="2" fill="#334155" stroke="#64748b"/><rect x="38" y="40" width="11" height="26" rx="2" fill="#334155" stroke="#64748b"/><rect x="52" y="40" width="11" height="26" rx="2" fill="#334155" stroke="#64748b"/><rect x="66" y="40" width="11" height="26" rx="2" fill="#334155" stroke="#64748b"/><rect x="26" y="46" width="7" height="4" fill="#facc15"/><rect x="40" y="46" width="7" height="4" fill="#facc15"/><rect x="54" y="46" width="7" height="4" fill="#facc15"/><rect x="68" y="46" width="7" height="4" fill="#facc15"/>`,
  radiator: `<rect x="20" y="64" width="60" height="6" rx="2" fill="#334155"/><rect x="26" y="28" width="6" height="36" fill="#cbd5e1" opacity="0.88"/><rect x="40" y="28" width="6" height="36" fill="#cbd5e1" opacity="0.88"/><rect x="54" y="28" width="6" height="36" fill="#cbd5e1" opacity="0.88"/><rect x="68" y="28" width="6" height="36" fill="#cbd5e1" opacity="0.88"/><line x1="22" y1="54" x2="78" y2="54" stroke="#38bdf8" stroke-width="2.5"/>`,
  greenhouse: `<ellipse cx="50" cy="64" rx="30" ry="8" fill="#14532d" stroke="#22c55e" stroke-width="1.5"/><path d="M24,62 A26,26 0 0,1 76,62 Z" fill="#22c55e" opacity="0.52" stroke="#86efac" stroke-width="1.8"/><path d="M50,36 L50,62 M34,42 L50,62 M66,42 L50,62" stroke="#bbf7d0" stroke-width="1.4" opacity="0.7"/>`,
  regolith: `<rect x="20" y="62" width="60" height="6" rx="2" fill="#1f2933"/><path d="M24,34 L46,34 L41,62 L29,62 Z" fill="#d97706" opacity="0.88" stroke="#fcd34d" stroke-width="1.2"/><rect x="46" y="46" width="22" height="5" transform="rotate(18 46 46)" fill="#94a3b8"/><rect x="64" y="32" width="14" height="30" rx="2" fill="#cbd5e1" opacity="0.85"/>`,
  sabatier: `<rect x="18" y="64" width="64" height="6" rx="2" fill="#1f2933"/><circle cx="28" cy="50" r="13" fill="#e2e8f0" opacity="0.9"/><circle cx="72" cy="50" r="13" fill="#38bdf8" opacity="0.88"/><rect x="43" y="30" width="14" height="34" rx="3" fill="#f97316" opacity="0.9" stroke="#fdba74" stroke-width="1.2"/>`,
  drill: `<polygon points="50,20 28,68 72,68" fill="none" stroke="#94a3b8" stroke-width="3"/><line x1="50" y1="24" x2="50" y2="68" stroke="#f59e0b" stroke-width="4"/><ellipse cx="50" cy="68" rx="22" ry="5" fill="#25313a"/>`,
  garage: `<rect x="18" y="64" width="64" height="6" rx="2" fill="#1f2933"/><path d="M22,64 A28,26 0 0,1 78,64 Z" fill="#475569" stroke="#94a3b8" stroke-width="1.8"/><rect x="34" y="46" width="32" height="18" rx="2" fill="#090d14"/><line x1="36" y1="44" x2="64" y2="44" stroke="#38bdf8" stroke-width="2.5"/>`,
  charger: `<ellipse cx="50" cy="64" rx="28" ry="8" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/><ellipse cx="50" cy="64" rx="16" ry="4" fill="none" stroke="#7dd3fc" stroke-width="2"/><rect x="26" y="38" width="6" height="24" fill="#94a3b8"/><path d="M52,30 L44,44 L51,44 L47,56 L58,41 L51,41 Z" fill="#38bdf8"/>`,
  droneport: `<ellipse cx="50" cy="62" rx="30" ry="10" fill="#1e293b" stroke="#a855f7" stroke-width="2"/><ellipse cx="50" cy="62" rx="17" ry="5" fill="none" stroke="#d8b4fe" stroke-width="2"/><circle cx="24" cy="59" r="2.5" fill="#d8b4fe"/><circle cx="76" cy="59" r="2.5" fill="#d8b4fe"/><circle cx="50" cy="52" r="2.5" fill="#d8b4fe"/>`,
  junction: `<rect x="18" y="44" width="64" height="16" rx="5" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5"/><rect x="42" y="24" width="16" height="54" rx="5" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5"/><circle cx="50" cy="52" r="10" fill="#475569" stroke="#e2e8f0" stroke-width="1.5"/>`,
  shelter: `<polygon points="24,66 32,38 68,38 76,66" fill="#3f3f46" stroke="#a1a1aa" stroke-width="1.5"/><line x1="27" y1="53" x2="73" y2="53" stroke="#ef4444" stroke-width="4"/><rect x="44" y="54" width="12" height="12" fill="#18181b"/>`,
  workshop: `<rect x="20" y="38" width="60" height="30" rx="3" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/><line x1="20" y1="46" x2="80" y2="46" stroke="#fb923c" stroke-width="3.5"/><rect x="62" y="24" width="8" height="14" fill="#94a3b8"/>`,
  gym: `<ellipse cx="50" cy="64" rx="30" ry="8" fill="#134e4a" stroke="#2dd4bf" stroke-width="1.5"/><path d="M24,62 A26,26 0 0,1 76,62 Z" fill="#2dd4bf" opacity="0.68" stroke="#99f6e4" stroke-width="1.8"/><ellipse cx="50" cy="62" rx="26" ry="5" fill="none" stroke="#5eead4" stroke-width="1.8"/>`,
  sanitation: `<rect x="22" y="64" width="56" height="6" rx="2" fill="#1f2933"/><rect x="28" y="32" width="18" height="32" rx="6" fill="#06b6d4" opacity="0.88" stroke="#67e8f9" stroke-width="1.5"/><rect x="54" y="32" width="18" height="32" rx="6" fill="#06b6d4" opacity="0.88" stroke="#67e8f9" stroke-width="1.5"/><line x1="46" y1="40" x2="54" y2="40" stroke="#e2e8f0" stroke-width="3"/>`,
  weather: `<ellipse cx="50" cy="68" rx="14" ry="4" fill="#334155"/><rect x="48" y="26" width="4" height="42" fill="#cbd5e1"/><line x1="34" y1="38" x2="66" y2="38" stroke="#e2e8f0" stroke-width="2.5"/><circle cx="50" cy="24" r="4" fill="#38bdf8"/>`,
  blast_wall: `<rect x="14" y="42" width="72" height="24" rx="2" fill="#78716c" stroke="#a8a29e" stroke-width="1.5"/><rect x="24" y="46" width="8" height="20" fill="#57534e"/><rect x="46" y="46" width="8" height="20" fill="#57534e"/><rect x="68" y="46" width="8" height="20" fill="#57534e"/>`,
  telescope: `<rect x="34" y="46" width="32" height="22" rx="2" fill="#334155" stroke="#64748b" stroke-width="1.5"/><path d="M32,46 A18,18 0 0,1 68,46 Z" fill="#e2e8f0" stroke="#cbd5e1" stroke-width="1.5"/><line x1="54" y1="36" x2="72" y2="20" stroke="#475569" stroke-width="6" stroke-linecap="round"/>`,
};

export function disposeHabitat() {
  cleanup();
}

export function renderHabitat(root) {
  disposeHabitat();
  const sim = { dust: false, flare: false, showInfra: false };
  if (!window.__aresRestoredOnce) {
    window.__aresRestoredOnce = true;
    try {
      const saved = JSON.parse(localStorage.getItem('aresplan_saved_base') || 'null');
      if (saved && (saved.pos || saved.extras || saved.links)) {
        window.__aresPos = saved.pos || {};
        window.__aresExtras = Array.isArray(saved.extras) ? saved.extras : [];
        window.__aresLinks = Array.isArray(saved.links) ? saved.links : [];
        if (saved.modules) {
          if (typeof saved.modules.living === 'number') update('habitat.modules.living', saved.modules.living);
          if (typeof saved.modules.research === 'number') update('habitat.modules.research', saved.modules.research);
          if (typeof saved.modules.storage === 'number') update('habitat.modules.storage', saved.modules.storage);
        }
      }
    } catch (_) {}
  }

  root.innerHTML = `
    <div class="section-row">
      <div>
        <h2>Habitat configuration</h2>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <div id="top-crew-wrap" style="display:flex;align-items:center;gap:6px;padding:0 10px 0 12px;height:36px;border-radius:10px;background:rgba(12,13,18,0.88);border:1px solid rgba(255,255,255,0.14);color:#e6deda;font-size:12px">
          <span style="opacity:0.75">Экипаж:</span>
          <button type="button" id="top-crew-dec" style="width:22px;height:22px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#fff;cursor:pointer;line-height:1;padding:0">−</button>
          <span id="top-crew-val" style="min-width:22px;text-align:center;font-weight:700;color:#fff5f2">${state.habitat.crew || 6}</span>
          <button type="button" id="top-crew-inc" style="width:22px;height:22px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#fff;cursor:pointer;line-height:1;padding:0">+</button>
          <span style="opacity:0.6">чел.</span>
        </div>
        <button type="button" class="button" id="top-save-btn" style="background:#c84b2a;border-color:#e0603e;color:#fff5f2;font-weight:600">Сохранить</button>
        <button class="button button-quiet" id="clear-layout" style="background:rgba(12,13,18,0.88);border:1px solid rgba(255,255,255,0.14);color:#e6deda;backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:none">Очистить</button>
      </div>
    </div>
    <div class="split" style="display:block">
      <section class="card" style="width:100%">
        <div class="card-head">
          <div>
            <div class="card-title">Site-linked 3D layout preview</div>
          </div>

        </div>
        <div class="canvas3d" id="habitat-canvas">
          <div class="toolbar">
            <button id="view-top" title="Top view (7)" style="min-width:86px;height:30px;display:inline-flex;align-items:center;justify-content:center">Top</button>
            <button id="view-front" title="Front view (1)" style="min-width:86px;height:30px;display:inline-flex;align-items:center;justify-content:center">Front</button>
            <button id="view-iso" title="Reset view (0)" style="min-width:86px;height:30px;display:inline-flex;align-items:center;justify-content:center">Iso</button>
            <button type="button" id="ux-measure-btn" title="Измерить расстояние (Esc — выход)" style="min-width:86px;height:30px;display:inline-flex;align-items:center;justify-content:center">Измерить</button>
          </div>
          <button type="button" id="toggle-fullscreen" title="На весь экран (F)" aria-label="Fullscreen" style="position:absolute;top:12px;right:12px;z-index:20;width:32px;height:32px;padding:0;display:grid;place-items:center;border-radius:10px;background:rgba(12,14,19,0.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.14);color:rgba(240,235,233,0.9);cursor:pointer;box-shadow:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;display:block"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>
          <div id="corridor-mode-pill" style="display:none;position:absolute;top:52px;left:50%;transform:translateX(-50%);z-index:30;background:rgba(14,32,26,0.96);border:1px solid #43b991;border-radius:999px;padding:6px 14px;font-size:12px;color:#a7f3d0;box-shadow:0 8px 24px rgba(0,0,0,0.5);pointer-events:none">🔗 Режим коридора: выбери 1-й модуль</div>
          <button type="button" id="fs-drawer-toggle" title="Скрыть / показать панель" aria-label="Toggle module panel" style="display:none;position:fixed;top:50%;right:280px;transform:translateY(-50%);z-index:10001;width:22px;height:52px;padding:0;align-items:center;justify-content:center;font-size:15px;border-radius:8px 0 0 8px;border:1px solid #2d5a48;border-right:none;background:rgba(10,16,23,0.92);color:#9be7c7;cursor:pointer;transition:right 0.28s cubic-bezier(0.22,1,0.36,1)">›</button>
          <aside id="habitat-fs-drawer" style="display:none;position:fixed;top:0;right:0;bottom:0;width:280px;z-index:10000;background:rgba(10,16,23,0.96);backdrop-filter:blur(12px);border-left:1px solid #2d5a48;padding:16px;overflow-y:auto;flex-direction:column;gap:12px;box-shadow:-12px 0 40px rgba(0,0,0,0.55);transform:translateX(0);transition:transform 0.28s cubic-bezier(0.22,1,0.36,1)">
            <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #1e2d35;padding-bottom:10px">
              <div>
                <div style="font-weight:700;font-size:14px;color:#e6f4ee">Модули и элементы</div>
                <div style="font-size:11px;color:#7fa395">Нажми, чтобы добавить в 3D</div>
              </div>
              <button type="button" class="button button-quiet" id="fs-drawer-close" style="padding:4px 9px">✕</button>
            </div>
            <div style="font-size:10px;font-weight:700;color:#7fa395;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:-4px">Соединения</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
              <button type="button" data-fs-link="corridor" title="Коридор для людей (только между герметичными модулями)" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #3c4850;background:radial-gradient(circle at 50% 45%,rgba(125,137,145,0.24),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:6px;display:flex;flex-direction:column;justify-content:flex-end;text-align:center">
                <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                  <rect x="14" y="38" width="72" height="18" rx="7" fill="#7d8991" stroke="#cbd5e1" stroke-width="2" opacity="0.9"/>
                  <line x1="36" y1="38" x2="36" y2="56" stroke="#1e293b" stroke-width="3" opacity="0.6"/>
                  <line x1="64" y1="38" x2="64" y2="56" stroke="#1e293b" stroke-width="3" opacity="0.6"/>
                </svg>
                <span style="position:relative;z-index:1;font-weight:700;font-size:10px;color:#f1f5f9;text-shadow:0 1px 4px #000">Коридор</span>
              </button>
              <button type="button" data-fs-link="power" title="Электрокабель (жёлтый)" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #854d0e;background:radial-gradient(circle at 50% 45%,rgba(234,179,8,0.22),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:6px;display:flex;flex-direction:column;justify-content:flex-end;text-align:center">
                <span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:28px;color:#eab308;padding-bottom:14px;pointer-events:none">⚡</span>
                <span style="position:relative;z-index:1;font-weight:700;font-size:10px;color:#fef08a;text-shadow:0 1px 4px #000">Кабель</span>
              </button>
              <button type="button" data-fs-link="water" title="Водопровод (бирюзовый)" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #0e7490;background:radial-gradient(circle at 50% 45%,rgba(6,182,212,0.22),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:6px;display:flex;flex-direction:column;justify-content:flex-end;text-align:center">
                <span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:28px;color:#22d3ee;padding-bottom:14px;pointer-events:none">💧</span>
                <span style="position:relative;z-index:1;font-weight:700;font-size:10px;color:#a5f3fc;text-shadow:0 1px 4px #000">Вода</span>
              </button>
            </div>
            <div style="font-size:10px;font-weight:700;color:#7fa395;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:-4px">Базовые модули</div>
            <div id="fs-module-palette" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <button type="button" data-fs-add="living" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #35474f;background:radial-gradient(circle at 50% 42%,rgba(185,169,152,0.22),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;text-align:left">
                <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                  <ellipse cx="50" cy="64" rx="30" ry="9" fill="#25313a" stroke="#475569" stroke-width="1.5"/>
                  <path d="M24,62 A26,26 0 0,1 76,62 Z" fill="#b9a998" opacity="0.9"/>
                  <ellipse cx="50" cy="62" rx="26" ry="5" fill="none" stroke="#e2d5c7" stroke-width="2" opacity="0.7"/>
                  <rect x="44" y="48" width="12" height="14" rx="2" fill="#1f2933" opacity="0.75"/>
                </svg>
                <span style="position:relative;z-index:1;font-weight:700;font-size:12px;color:#f1f5f9;text-shadow:0 1px 4px #000">Жилой модуль</span>
              </button>
              <button type="button" data-fs-add="research" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #2b5a49;background:radial-gradient(circle at 50% 42%,rgba(67,185,145,0.25),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;text-align:left">
                <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                  <ellipse cx="50" cy="64" rx="30" ry="9" fill="#1f2e30" stroke="#3b7d65" stroke-width="1.5"/>
                  <path d="M24,62 A26,26 0 0,1 76,62 Z" fill="#43b991" opacity="0.7"/>
                  <path d="M50,36 L50,62 M34,42 L66,62 M66,42 L34,62" stroke="#a7f3d0" stroke-width="1.2" opacity="0.55"/>
                  <ellipse cx="50" cy="62" rx="26" ry="5" fill="none" stroke="#55e0ac" stroke-width="2" opacity="0.85"/>
                </svg>
                <span style="position:relative;z-index:1;font-weight:700;font-size:12px;color:#e6f4ee;text-shadow:0 1px 4px #000">Лаборатория</span>
              </button>
              <button type="button" data-fs-add="storage" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #2d4e5f;background:radial-gradient(circle at 50% 42%,rgba(108,182,207,0.25),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;text-align:left">
                <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                  <ellipse cx="50" cy="64" rx="30" ry="9" fill="#1e2d3a" stroke="#47748b" stroke-width="1.5"/>
                  <path d="M24,62 A26,26 0 0,1 76,62 Z" fill="#6cb6cf" opacity="0.88"/>
                  <rect x="38" y="47" width="24" height="15" rx="2" fill="#0f172a" opacity="0.35" stroke="#bae6fd" stroke-width="1"/>
                  <ellipse cx="50" cy="62" rx="26" ry="5" fill="none" stroke="#7dd3fc" stroke-width="2" opacity="0.75"/>
                </svg>
                <span style="position:relative;z-index:1;font-weight:700;font-size:12px;color:#e6f4ee;text-shadow:0 1px 4px #000">Склад</span>
              </button>
              <button type="button" data-fs-add="corridor" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid #3c4850;background:radial-gradient(circle at 50% 45%,rgba(125,137,145,0.24),rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;text-align:left">
                <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                  <rect x="14" y="40" width="72" height="20" rx="8" fill="#7d8991" stroke="#cbd5e1" stroke-width="1.5" opacity="0.9"/>
                  <line x1="34" y1="40" x2="34" y2="60" stroke="#1e293b" stroke-width="2.5" opacity="0.6"/>
                  <line x1="50" y1="40" x2="50" y2="60" stroke="#1e293b" stroke-width="2.5" opacity="0.6"/>
                  <line x1="66" y1="40" x2="66" y2="60" stroke="#1e293b" stroke-width="2.5" opacity="0.6"/>
                </svg>
                <span style="position:relative;z-index:1;font-weight:700;font-size:12px;color:#f1f5f9;text-shadow:0 1px 4px #000">Коридор</span>
              </button>
            </div>
            ${EXTRA_SECTIONS.map(sec => `
              <hr class="divider" style="margin:6px 0">
              <div style="font-size:10px;font-weight:700;color:#7fa395;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:2px">${sec.title}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                ${sec.items.map(it => `
                  <button type="button" data-fs-extra="${it.id}" title="${it.desc}" style="position:relative;aspect-ratio:1/1;border-radius:10px;border:1px solid ${it.color}55;background:radial-gradient(circle at 50% 42%,${it.color}28,rgba(13,20,27,0.95));overflow:hidden;cursor:pointer;padding:7px;display:flex;flex-direction:column;justify-content:flex-end;text-align:left">
                    <svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">${EXTRA_SVG[it.id] || ''}</svg>
                    <span style="position:relative;z-index:1;font-weight:700;font-size:11px;line-height:1.15;color:#f1f5f9;text-shadow:0 1px 4px #000">${it.name}</span>
                  </button>
                `).join('')}
              </div>
            `).join('')}
          </aside>
          <div id="fs-top-actions" style="display:none;position:fixed;top:12px;right:292px;z-index:10002;gap:8px;align-items:center;transition:right 0.28s cubic-bezier(0.22,1,0.36,1)">
            <button type="button" class="button" id="fs-save-btn" style="padding:7px 12px;font-size:12px;background:#c84b2a;border-color:#e0603e;color:#fff">Сохранить</button>
            <button type="button" class="button button-quiet" id="fs-clear-btn" style="padding:7px 12px;font-size:12px">🗑 Очистить базу</button>
            <button type="button" class="button" id="fs-exit-btn" title="Выйти из полного экрана" aria-label="Выйти из полного экрана" style="width:34px;height:34px;padding:0;display:flex;align-items:center;justify-content:center;font-size:16px">⤡</button>
          </div>
          <div class="habitat-markers" id="habitat-markers"></div>
          <div class="habitat-fx dust-fx" id="habitat-dust-fx"></div>
          <div class="habitat-fx flare-fx" id="habitat-flare-fx"></div>
        </div>
      </section>
    </div>
    <div id="ai-modal" style="display:none;position:fixed;inset:0;z-index:50;background:rgba(4,8,14,0.78);backdrop-filter:blur(8px);align-items:center;justify-content:center;padding:16px">
      <div class="card" style="width:100%;max-width:440px;border-color:#2d5a48;box-shadow:0 24px 60px rgba(0,0,0,0.65)">
        <div class="card-head">
          <div>
            <div class="card-title">✦ AI Mission Base Generator</div>
            <div class="card-sub">Задай параметры миссии — алгоритм соберёт оптимальную базу</div>
          </div>
          <button type="button" class="button button-quiet" id="ai-modal-close" style="padding:4px 9px">✕</button>
        </div>
        <div class="form-row">
          <label>Экипаж (чел.)</label>
          <input id="ai-crew" type="number" min="4" max="40" step="2" value="${state.habitat.crew}">
        </div>
        <div class="grid grid-2">
          <div class="form-row">
            <label>Длительность миссии (дней)</label>
            <input id="ai-duration" type="number" min="30" max="1500" step="30" value="500">
          </div>
          <div class="form-row">
            <label>Посадочные площадки</label>
            <input id="ai-pads" type="number" min="1" max="4" step="1" value="1">
          </div>
        </div>
        <div class="grid grid-2">
          <div class="form-row">
            <label>Приоритет миссии</label>
            <select id="ai-focus">
              <option value="balanced">Сбалансированный</option>
              <option value="science">Наука и лаборатории</option>
              <option value="survival">Макс. защита / склады</option>
            </select>
          </div>
          <div class="form-row">
            <label>Уровень радиации (защита)</label>
            <select id="ai-rad">
              <option value="standard">Стандарт (2.0+ м)</option>
              <option value="high">Высокий (3.0+ м)</option>
              <option value="low">Низкий / лав. трубка (1.2+ м)</option>
            </select>
          </div>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button type="button" class="button button-quiet" id="ai-cancel">Отмена</button>
          <button type="button" class="button" id="ai-confirm">Сгенерировать базу</button>
        </div>
      </div>
    </div>
  `;

  const list = root.querySelector('#component-list');
  const dustBtn = root.querySelector('#toggle-dust');
  const flareBtn = root.querySelector('#toggle-flare');
  const dustFx = root.querySelector('#habitat-dust-fx');
  const flareFx = root.querySelector('#habitat-flare-fx');

  const syncFxButtons = () => {
    if (dustBtn) dustBtn.classList.toggle('is-active-warn', sim.dust);
    if (flareBtn) flareBtn.classList.toggle('is-active-danger', sim.flare);
    if (dustFx) dustFx.classList.toggle('active', sim.dust);
    if (flareFx) flareFx.classList.toggle('active', sim.flare);
  };

  const refresh = () => {
    if (list) {
      list.innerHTML = Object.entries(state.habitat.modules)
        .map(
          ([id, n]) => `
          <div class="component-item">
            <div>
              <strong>${labels[id]}</strong>
              <small>${id === 'corridor' ? 'connecting segment' : 'pressurized volume'} · demo geometry</small>
            </div>
            <div class="counter">
              <button data-step="-1" data-id="${id}">−</button>
              <b>${n}</b>
              <button data-step="1" data-id="${id}">+</button>
            </div>
          </div>`
        )
        .join('');
    }
    buildScene(root.querySelector('#habitat-canvas'), sim);

    // Mirror summary into state.habitat (keeping window.__ares* intact for 3D rendering)
    const extras = window.__aresExtras || [];
    const livingCount = Number(state.habitat.modules?.living) || 0;
    const solarCount = extras.filter(e => e.type === 'solar_field').length;
    const batteryCount = extras.filter(e => e.type === 'battery').length;
    update('habitat.crew', livingCount * 6);
    update('habitat.panels', solarCount);
    update('habitat.batteryKWh', batteryCount > 0 ? batteryCount * 60 : (state.habitat.batteryKWh || 120));
    update('habitat.hasShelter', extras.some(e => e.type === 'shelter'));
    update('habitat.hasKilopower', extras.some(e => e.type === 'kilopower'));
    update('habitat.hasGreenhouse', extras.some(e => e.type === 'greenhouse'));
  };

  // AI Base Auto-Generator Modal
  const aiModal = root.querySelector('#ai-modal');
  const closeAiModal = () => { if (aiModal) aiModal.style.display = 'none'; };
  const aiBtn = root.querySelector('#btn-ai-generate');
  if (aiBtn) aiBtn.onclick = () => {
    root.querySelector('#ai-crew').value = state.habitat.crew;
    if (aiModal) aiModal.style.display = 'flex';
  };
  root.querySelector('#ai-modal-close').onclick = closeAiModal;
  root.querySelector('#ai-cancel').onclick = closeAiModal;
  aiModal.onclick = e => { if (e.target === aiModal) closeAiModal(); };

  root.querySelector('#ai-confirm').onclick = () => {
    const crew = Math.max(4, Math.min(40, Number(root.querySelector('#ai-crew').value) || state.habitat.crew));
    const duration = Math.max(30, Number(root.querySelector('#ai-duration').value) || 500);
    const pads = Math.max(1, Math.min(4, Number(root.querySelector('#ai-pads').value) || 1));
    const focus = root.querySelector('#ai-focus').value;
    const rad = root.querySelector('#ai-rad').value;

    const living = Math.max(1, Math.ceil(crew / 6));
    const research = Math.max(1, Math.ceil(crew / (focus === 'science' ? 6 : 12)) + (focus === 'science' ? 1 : 0));
    const storage = Math.max(1, Math.ceil((crew * duration) / 4500) + (focus === 'survival' ? 1 : 0));
    const corridor = living + research + storage - 1;
    const panels = Math.min(16, Math.max(4, Math.ceil((crew * 0.9 + research * 2 + pads * 1.5 + 4) / 1.8)));
    const baseShield = rad === 'high' ? 3.1 : rad === 'low' ? 1.2 : 2.1;
    const shielding = Number(Math.min(4.0, Math.max(0.5, baseShield + (focus === 'survival' ? 0.4 : 0))).toFixed(1));
    const battery = Math.round(crew * 18 + duration * 0.08 + pads * 40);

    update('habitat.crew', crew);
    update('habitat.modules.living', living);
    update('habitat.modules.research', research);
    update('habitat.modules.storage', storage);
    update('habitat.modules.corridor', corridor);
    update('habitat.panels', panels);
    update('habitat.shieldingM', shielding);
    update('habitat.batteryKWh', battery);

    const crewCtrlAi = root.querySelector('#crew-control');
    if (crewCtrlAi) { crewCtrlAi.value = crew; crewCtrlAi.nextElementSibling.value = crew; }
    const panelCtrlAi = root.querySelector('#panel-control');
    if (panelCtrlAi) { panelCtrlAi.value = panels; panelCtrlAi.nextElementSibling.value = panels; }
    const shieldCtrlAi = root.querySelector('#shield-control');
    if (shieldCtrlAi) { shieldCtrlAi.value = shielding; shieldCtrlAi.nextElementSibling.value = shielding.toFixed(1); }
    const batteryCtrlAi = root.querySelector('#battery-control');
    if (batteryCtrlAi) batteryCtrlAi.value = battery;
    closeAiModal();
    refresh();
  };

  const crewCtrl = root.querySelector('#crew-control');
  if (crewCtrl) crewCtrl.oninput = e => {
    update('habitat.crew', +e.target.value);
    e.target.nextElementSibling.value = e.target.value;
    buildScene(root.querySelector('#habitat-canvas'), sim);
  };
  const shieldCtrl = root.querySelector('#shield-control');
  if (shieldCtrl) shieldCtrl.oninput = e => {
    update('habitat.shieldingM', +e.target.value);
    e.target.nextElementSibling.value = (+e.target.value).toFixed(1);
    buildScene(root.querySelector('#habitat-canvas'), sim);
  };
  const panelCtrl = root.querySelector('#panel-control');
  if (panelCtrl) panelCtrl.oninput = e => {
    update('habitat.panels', +e.target.value);
    e.target.nextElementSibling.value = e.target.value;
    buildScene(root.querySelector('#habitat-canvas'), sim);
  };
  const batteryCtrl = root.querySelector('#battery-control');
  if (batteryCtrl) batteryCtrl.onchange = e => {
    update('habitat.batteryKWh', Math.max(0, +e.target.value || 0));
  };

  if (dustBtn) dustBtn.onclick = () => {
    sim.dust = !sim.dust;
    syncFxButtons();
  };
  if (flareBtn) flareBtn.onclick = () => {
    sim.flare = !sim.flare;
    syncFxButtons();
  };

  if (list) list.onclick = e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const id = b.dataset.id;
    update(`habitat.modules.${id}`, Math.max(0, state.habitat.modules[id] + Number(b.dataset.step)));
    refresh();
  };
  const startLinkMode = (kind) => {
    window.__aresCorridorMode = true;
    window.__aresLinkType = kind;
    window.__aresCorridorFirst = null;
    const hint = root.querySelector('#corridor-mode-pill');
    const lbl = kind === 'power' ? '⚡ Электрокабель' : kind === 'water' ? '💧 Водопровод' : '🔗 Коридор';
    if (hint) { hint.style.display = 'block'; hint.textContent = `${lbl}: выбери 1-й модуль (Esc — отмена)`; }
  };
  root.querySelectorAll('[data-add]').forEach(b => {
    b.onclick = () => {
      if (b.dataset.add === 'corridor') { startLinkMode('corridor'); return; }
      update(`habitat.modules.${b.dataset.add}`, state.habitat.modules[b.dataset.add] + 1);
      refresh();
    };
  });
  const pwrBtn = root.querySelector('#add-power-line');
  const wtrBtn = root.querySelector('#add-water-line');
  if (pwrBtn) pwrBtn.onclick = () => startLinkMode('power');
  if (wtrBtn) wtrBtn.onclick = () => startLinkMode('water');
  const clearAll = () => {
    sim.dust = false;
    sim.flare = false;
    sim.showInfra = false;
    window.__aresPos = {};
    window.__aresLinks = [];
    window.__aresExtras = [];
    window.__aresCorridorMode = false;
    window.__aresCorridorFirst = null;
    syncFxButtons();
    for (const id of Object.keys(state.habitat.modules)) {
      update(`habitat.modules.${id}`, 0);
    }
    update('habitat.panels', 0);
    const panelCtrl = root.querySelector('#panel-control');
    if (panelCtrl) {
      panelCtrl.value = 0;
      panelCtrl.nextElementSibling.value = 0;
    }
    refresh();
  };

  root.querySelector('#clear-layout').onclick = clearAll;

  // Fullscreen 3D mode + right-hand module drawer
  const canvasBox = root.querySelector('#habitat-canvas');
  const fsBtn = root.querySelector('#toggle-fullscreen');
  const fsDrawer = root.querySelector('#habitat-fs-drawer');
  const fsToggle = root.querySelector('#fs-drawer-toggle');
  const fsTopActions = root.querySelector('#fs-top-actions');
  let isFullscreen = false;
  let drawerOpen = true;

  const syncDrawer = () => {
    const enterFsBtn = root.querySelector('#toggle-fullscreen');
    if (!isFullscreen) {
      document.body.classList.remove('habitat-fs-active');
      if (enterFsBtn) enterFsBtn.style.display = 'flex';
      if (fsDrawer) fsDrawer.style.display = 'none';
      if (fsToggle) fsToggle.style.display = 'none';
      if (fsTopActions) fsTopActions.style.display = 'none';
      canvasBox.style.cssText = '';
      return;
    }
    document.body.classList.add('habitat-fs-active');
    if (enterFsBtn) enterFsBtn.style.display = 'none';
    if (fsDrawer) {
      fsDrawer.style.display = 'flex';
      fsDrawer.style.height = '100vh';
      fsDrawer.style.maxHeight = '100vh';
      fsDrawer.style.top = '0';
      fsDrawer.style.right = '0';
      fsDrawer.style.bottom = '0';
      fsDrawer.style.zIndex = '10002';
      fsDrawer.style.transform = drawerOpen ? 'translateX(0)' : 'translateX(100%)';
    }
    if (fsToggle) {
      fsToggle.style.display = 'flex';
      fsToggle.style.right = drawerOpen ? '280px' : '0px';
      fsToggle.style.zIndex = '10003';
      fsToggle.textContent = drawerOpen ? '›' : '‹';
    }
    if (fsTopActions) {
      fsTopActions.style.display = 'flex';
      fsTopActions.style.right = drawerOpen ? '292px' : '12px';
      fsTopActions.style.zIndex = '10001';
    }
    canvasBox.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9998;border-radius:0;border:none;margin:0;';
  };

  const setFullscreen = (on) => {
    isFullscreen = on;
    if (on) {
      drawerOpen = true;
      if (fsBtn) { fsBtn.textContent = '⤡'; fsBtn.title = 'Выйти из полного экрана'; }
    } else {
      if (fsBtn) { fsBtn.textContent = '⤢'; fsBtn.title = 'На весь экран'; }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    }
    syncDrawer();
    window.dispatchEvent(new Event('resize'));
  };

  if (fsBtn) fsBtn.onclick = () => setFullscreen(!isFullscreen);
  const onFsKey = (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
      if (!document.body.contains(canvasBox)) { window.removeEventListener('keydown', onFsKey); return; }
      e.preventDefault();
      setFullscreen(!isFullscreen);
    }
  };
  window.addEventListener('keydown', onFsKey);
  if (fsToggle) fsToggle.onclick = () => { drawerOpen = !drawerOpen; syncDrawer(); };
  const fsClose = root.querySelector('#fs-drawer-close');
  if (fsClose) fsClose.onclick = () => { drawerOpen = false; syncDrawer(); };
  const fsExit = root.querySelector('#fs-exit-btn');
  if (fsExit) fsExit.onclick = () => setFullscreen(false);
  const fsClear = root.querySelector('#fs-clear-btn');
  if (fsClear) fsClear.onclick = clearAll;
  const fsSave = root.querySelector('#fs-save-btn');
  const topSave = root.querySelector('#top-save-btn');
  if (topSave && fsSave) topSave.onclick = () => fsSave.click();
  const topCrewVal = root.querySelector('#top-crew-val');
  const setTopCrew = (delta) => {
    const cur = Number(state.habitat.crew) || 6;
    const next = Math.max(2, Math.min(40, cur + delta));
    update('habitat.crew', next);
    if (topCrewVal) topCrewVal.textContent = next;
    const aiCrew = root.querySelector('#ai-crew');
    if (aiCrew) aiCrew.value = next;
  };
  const topCrewDec = root.querySelector('#top-crew-dec');
  const topCrewInc = root.querySelector('#top-crew-inc');
  if (topCrewDec) topCrewDec.onclick = () => setTopCrew(-1);
  if (topCrewInc) topCrewInc.onclick = () => setTopCrew(1);
  if (fsSave) {
    fsSave.onclick = () => {
      const mods = state.habitat?.modules || {};
      const extras = window.__aresExtras || [];
      const links = window.__aresLinks || [];
      const hasExtra = t => extras.some(e => e.type === t);
      const countLiving = mods.living || 0;
      const countResearch = mods.research || 0;
      const countStorage = mods.storage || 0;

      const errors = [];
      // Base-wide requirements
      if (countLiving < 1) errors.push('Нет жилого модуля (нужен минимум 1).');
      if (!hasExtra('solar_field') && !hasExtra('kilopower')) {
        errors.push('Нет источника питания (добавьте Солнечные панели или Реактор).');
      }
      if (!hasExtra('sanitation') && !hasExtra('regolith') && !hasExtra('drill') && !hasExtra('greenhouse')) {
        errors.push('Нет источника/системы воды (добавьте Санитарный блок, Переработку реголита, Буровую установку или Оранжерею).');
      }
      if (!hasExtra('droneport') && !hasExtra('garage')) {
        errors.push('Нет посадочной/транспортной площадки (добавьте Дрон-порт или Гараж для роверов).');
      }

      // Helper to check connections for a given module key or type
      const getConnTypes = (key) => {
        const set = new Set();
        links.forEach(l => {
          const [k1, k2, kind = 'corridor'] = Array.isArray(l) ? l : [l.from, l.to, l.type || 'corridor'];
          if (k1 === key || k2 === key) set.add(kind);
        });
        return set;
      };
      const namesRu = {
        living: 'Жилой модуль', research: 'Лаборатория', storage: 'Склад',
        greenhouse: 'Оранжерея', shelter: 'Радиац. убежище', workshop: 'Мастерская',
        gym: 'Спортзал', sanitation: 'Санитарный блок', garage: 'Гараж для роверов',
        sabatier: 'Топливный завод', regolith: 'Переработка реголита', drill: 'Буровая установка (ISRU 3-в-1)',
        charger: 'Зарядная станция', droneport: 'Дрон-порт', weather: 'Метеостанция',
        telescope: 'Обсерватория', radiator: 'Радиаторы охлаждения'
      };

      // Check core modules
      const posKeys = Object.keys(window.__aresPos || {});
      const checkCore = (type, reqs) => {
        const keys = posKeys.filter(k => k.startsWith(type + '_'));
        keys.forEach((k, idx) => {
          const conns = getConnTypes(k);
          const missing = reqs.filter(r => !conns.has(r));
          if (missing.length) {
            const mNames = missing.map(r => r === 'power' ? '⚡ Кабель' : r === 'water' ? '💧 Вода' : 'Коридор').join(', ');
            errors.push(`${namesRu[type] || type} #${idx + 1}: не подключено (${mNames}).`);
          }
        });
      };
      checkCore('living', ['power', 'water']);
      checkCore('research', ['power', 'corridor']);

      // Check extra modules
      const extraReqs = {
        garage: ['corridor', 'power'],
        greenhouse: ['corridor', 'power', 'water'],
        shelter: ['corridor', 'power'],
        workshop: ['corridor', 'power'],
        gym: ['corridor', 'power'],
        sanitation: ['corridor', 'power', 'water'],
        sabatier: ['power'],
        regolith: ['power'],
        drill: ['power'],
        charger: ['power'],
        droneport: ['power'],
        weather: ['power'],
        telescope: ['power'],
        radiator: ['power']
      };
      extras.forEach(e => {
        const reqs = extraReqs[e.type];
        if (!reqs) return;
        const conns = getConnTypes(e.key);
        const missing = reqs.filter(r => !conns.has(r));
        if (missing.length) {
          const mNames = missing.map(r => r === 'power' ? '⚡ Кабель' : r === 'water' ? '💧 Вода' : 'Коридор').join(', ');
          errors.push(`${namesRu[e.type] || e.type}: не подключено (${mNames}).`);
        }
      });

      // Remove existing modal if any
      const old = document.getElementById('ares-save-modal');
      if (old) old.remove();

      const modal = document.createElement('div');
      modal.id = 'ares-save-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(5,10,14,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px';
      const ok = errors.length === 0;
      if (ok) {
        try {
          localStorage.setItem('aresplan_saved_base', JSON.stringify({
            savedAt: new Date().toISOString(),
            modules: { living: countLiving, research: countResearch, storage: countStorage },
            extras,
            links,
            pos: window.__aresPos || {}
          }));
        } catch (_) {}
      }
      modal.innerHTML = `
        <div style="width:100%;max-width:440px;background:#0f171d;border:1px solid ${ok ? '#22c55e' : '#ef4444'};border-radius:12px;padding:18px 20px;color:#e6f4ee;box-shadow:0 20px 50px rgba(0,0,0,0.6)">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
            <div style="font-weight:700;font-size:15px;color:${ok ? '#4ade80' : '#f87171'}">${ok ? '✓ База успешно сохранена!' : '⚠ Нельзя сохранить базу'}</div>
            <button type="button" id="ares-save-close" style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;padding:0 4px">✕</button>
          </div>
          ${ok
            ? '<div style="font-size:13px;color:#cbd5e1;line-height:1.45">Все минимальные требования соблюдены: есть жильё, питание, вода, транспорт и нужные подключения. Конфигурация сохранена в браузере.</div>'
            : `<div style="font-size:12px;color:#cbd5e1;margin-bottom:8px">Исправьте следующие ошибки перед сохранением:</div>
               <ul style="margin:0;padding-left:18px;font-size:12px;color:#fca5a5;line-height:1.5;max-height:220px;overflow-y:auto">${errors.map(err => `<li>${err}</li>`).join('')}</ul>`
          }
          <div style="display:flex;justify-content:flex-end;margin-top:14px">
            <button type="button" id="ares-save-ok" class="button" style="padding:6px 14px;font-size:12px${ok ? ';background:rgba(34,197,94,0.18);border-color:#22c55e;color:#4ade80' : ''}">Понятно</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      const closeModal = () => modal.remove();
      modal.querySelector('#ares-save-close').onclick = closeModal;
      modal.querySelector('#ares-save-ok').onclick = closeModal;
      modal.onclick = ev => { if (ev.target === modal) closeModal(); };
    };
  }
  root.querySelectorAll('[data-fs-link]').forEach(b => {
    b.onclick = () => startLinkMode(b.dataset.fsLink);
  });
  root.querySelectorAll('[data-fs-add]').forEach(b => {
    b.onclick = () => {
      if (b.dataset.fsAdd === 'corridor') { startLinkMode('corridor'); return; }
      update(`habitat.modules.${b.dataset.fsAdd}`, state.habitat.modules[b.dataset.fsAdd] + 1);
      refresh();
    };
  });
  root.querySelectorAll('[data-fs-extra]').forEach(b => {
    b.onclick = () => {
      const type = b.dataset.fsExtra;
      window.__aresExtras = window.__aresExtras || [];
      window.__aresPos = window.__aresPos || {};
      const key = `extra_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const existing = Object.values(window.__aresPos);
      let sx = 0, sz = 0;
      for (let i = 0; i < 48; i++) {
        const ang = i * 0.9;
        const rad = i === 0 ? 0 : 4.5 + Math.floor(i / 6) * 3.8;
        const cx = Math.round(Math.cos(ang) * rad);
        const cz = Math.round(Math.sin(ang) * rad);
        const busy = existing.some(p => Math.hypot((p.x || 0) - cx, (p.z || 0) - cz) < 3.6);
        if (!busy) { sx = cx; sz = cz; break; }
      }
      window.__aresExtras.push({ key, type, x: sx, z: sz, ry: 0 });
      window.__aresPos[key] = { x: sx, z: sz, ry: 0 };
      buildScene(root.querySelector('#habitat-canvas'), sim);
    };
  });

  syncFxButtons();
  refresh();
}

function buildScene(container, sim) {
  cleanup();
  const markersLayer = container.querySelector('#habitat-markers');
  if (markersLayer) markersLayer.innerHTML = '';

  if (!window.THREE) {
    container.insertAdjacentHTML('beforeend', '<div class="empty-state">Three.js CDN unavailable. Layout controls remain available.</div>');
    return;
  }

  const T = window.THREE;
  const scene = new T.Scene();
  scene.background = new T.Color('#0a1117');
  scene.fog = new T.FogExp2(0x0a1117, 0.0085);

  const camera = new T.PerspectiveCamera(48, 1, 0.1, 180);
  if (window.__aresCam?.pos) {
    camera.position.set(window.__aresCam.pos[0], window.__aresCam.pos[1], window.__aresCam.pos[2]);
  } else {
    camera.position.set(22, 20, 27);
  }
  camera.lookAt(0, 0, 0);

  renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);

  // Blender-style OrbitControls mapping
  const controls = T.OrbitControls ? new T.OrbitControls(camera, renderer.domElement) : null;
  if (controls) {
    if (window.__aresCam?.target) {
      controls.target.set(window.__aresCam.target[0], window.__aresCam.target[1], window.__aresCam.target[2]);
    } else {
      controls.target.set(0, 0, 0);
    }
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.minDistance = 8;
    controls.maxDistance = 85;
    controls.maxPolarAngle = Math.PI * 0.49;
    // Left = orbit (on empty space), Middle = orbit/dolly, Right = pan (Blender-like feel)
    controls.mouseButtons = {
      LEFT: T.MOUSE.ROTATE,
      MIDDLE: T.MOUSE.ROTATE,
      RIGHT: T.MOUSE.PAN
    };
    controls.addEventListener('change', () => {
      window.__aresCam = {
        pos: camera.position.toArray(),
        target: controls.target.toArray()
      };
    });
  }

  const setView = (x, y, z) => {
    camera.position.set(x, y, z);
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    } else {
      camera.lookAt(0, 0, 0);
    }
  };

  if (renderer && renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
  }
  scene.add(new T.HemisphereLight(0x9bc6df, 0x2b1d19, 1.9));
  const sun = new T.DirectionalLight(0xfff1dc, 2.6);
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

  const flareLight = new T.PointLight(0xff2e55, 0, 120);
  flareLight.position.set(0, 24, 0);
  scene.add(flareLight);

  const grid = new T.GridHelper(400, 400, 0x8a3a26, 0x2a1f1e);
  grid.position.y = -0.15;
  scene.add(grid);

  // Soft shadow receiver plane on the grid
  const shadowPlane = new T.Mesh(
    new T.PlaneGeometry(112, 112),
    new T.ShadowMaterial({ opacity: 0.48 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.145;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  // Blender-style axes helper
  const axes = new T.AxesHelper(6);
  axes.position.y = -0.1;
  scene.add(axes);

  // Dust storm particle system
  const dustCount = 1200;
  const dustGeo = new T.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 70;
    dustPos[i * 3 + 1] = Math.random() * 16;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
  }
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
  const dustMat = new T.PointsMaterial({ color: 0xff8a4c, size: 0.48, transparent: true, opacity: 0.0 });
  const dustParticles = new T.Points(dustGeo, dustMat);
  scene.add(dustParticles);

  // Holographic radiation dome
  const shieldDomeMat = new T.MeshBasicMaterial({
    color: 0x55e0ac,
    transparent: true,
    opacity: 0.04,
    wireframe: true
  });
  const shieldDome = new T.Mesh(new T.SphereGeometry(17, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), shieldDomeMat);
  scene.add(shieldDome);

  const base = new T.Group();
  scene.add(base);
  const objects = [];
  const statusRings = [];
  let selected = null;

  const colors = { living: 0xb9a998, research: 0x43b991, storage: 0x6cb6cf, corridor: 0x7d8991 };

  // Build ordered dome list: first Living module is central hub at (0,0,0)
  const domeTypes = [];
  for (let i = 0; i < (state.habitat.modules.living || 0); i++) domeTypes.push('living');
  for (let i = 0; i < (state.habitat.modules.research || 0); i++) domeTypes.push('research');
  for (let i = 0; i < (state.habitat.modules.storage || 0); i++) domeTypes.push('storage');

  window.__aresPos = window.__aresPos || {};
  const domePositions = [];
  const ringRadius = domeTypes.length > 6 ? 9.2 : 7.8;
  const typeCounts = {};

  domeTypes.forEach((type, idx) => {
    const g = new T.Group();
    const tIdx = typeCounts[type] || 0;
    typeCounts[type] = tIdx + 1;
    const posKey = `${type}_${tIdx}`;
    g.userData = { type, index: tIdx, posKey };

    let px = 0;
    let pz = 0;
    if (window.__aresPos[posKey]) {
      px = window.__aresPos[posKey].x;
      pz = window.__aresPos[posKey].z;
      g.rotation.y = window.__aresPos[posKey].ry || 0;
    } else if (sim.showInfra && idx > 0) {
      const outerCount = domeTypes.length - 1;
      const angle = ((idx - 1) / outerCount) * Math.PI * 2 + Math.PI * 0.25;
      px = Math.cos(angle) * ringRadius;
      pz = Math.sin(angle) * ringRadius;
    }
    g.position.set(px, 0, pz);
    window.__aresPos[posKey] = { x: px, z: pz, ry: g.rotation.y };
    domePositions.push({ x: px, z: pz, type });

    const ringR = idx === 0 ? 2.75 : 2.3;
    const domeRadius = idx === 0 ? 2.35 : 1.95;
    const ts = 0.92 + (state.habitat.shieldingM - 0.5) * 0.06;

    // Shared heavy foundation platform
    const ring = new T.Mesh(
      new T.CylinderGeometry(ringR, ringR + 0.22, 0.5, 32),
      new T.MeshStandardMaterial({ color: 0x25313a, metalness: 0.72, roughness: 0.42 })
    );
    ring.position.y = 0.25;
    ring.castShadow = true;
    ring.receiveShadow = true;
    g.add(ring);

    if (type === 'living') {
      // Pressurized habitat dome with regolith thermal shell, structural ribs, warm portholes, airlock & comms mast
      // Added directly to `g` (no nested Group) so raycast drag always moves the entire module together.
      const shell = new T.Mesh(
        new T.SphereGeometry(domeRadius, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshStandardMaterial({ color: 0xd9cfc3, roughness: 0.72, metalness: 0.08 })
      );
      shell.position.y = 0.5;
      shell.castShadow = true;
      shell.receiveShadow = true;
      g.add(shell);

      // Lower reinforced skirt band
      const skirt = new T.Mesh(
        new T.CylinderGeometry(domeRadius + 0.02, domeRadius + 0.08, 0.55, 32),
        new T.MeshStandardMaterial({ color: 0x9b8e7f, roughness: 0.8, metalness: 0.12 })
      );
      skirt.position.y = 0.77;
      g.add(skirt);

      // Structural titanium arch ribs (3 crossing arches)
      const ribMat = new T.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.35 });
      for (let r = 0; r < 3; r++) {
        const rib = new T.Mesh(new T.TorusGeometry(domeRadius + 0.015, 0.055, 8, 32, Math.PI), ribMat);
        rib.position.y = 0.5;
        rib.rotation.y = (r * Math.PI) / 3;
        g.add(rib);
      }

      // Warm glowing round porthole windows around the habitat
      const winFrameMat = new T.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
      const winGlassMat = new T.MeshStandardMaterial({ color: 0xffd599, emissive: 0xffb347, emissiveIntensity: 0.85, roughness: 0.2 });
      const winCount = 6;
      for (let w = 0; w < winCount; w++) {
        const ang = (w / winCount) * Math.PI * 2 + 0.35;
        const wx = Math.cos(ang) * (domeRadius - 0.12);
        const wz = Math.sin(ang) * (domeRadius - 0.12);
        const wf = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.12, 16), winFrameMat);
        wf.position.set(wx, 1.18, wz);
        wf.lookAt(wx * 2, 1.18, wz * 2);
        wf.rotateX(Math.PI / 2);
        g.add(wf);
        const wg = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.14, 16), winGlassMat);
        wg.position.set(wx, 1.18, wz);
        wg.lookAt(wx * 2, 1.18, wz * 2);
        wg.rotateX(Math.PI / 2);
        g.add(wg);
      }

      // Top cupola cap & comms mast
      const cap = new T.Mesh(
        new T.CylinderGeometry(0.42, 0.56, 0.28, 16),
        new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 })
      );
      cap.position.y = 0.5 + domeRadius - 0.05;
      g.add(cap);
      const mast = new T.Mesh(new T.CylinderGeometry(0.035, 0.05, 1.15, 8), ribMat);
      mast.position.set(0.18, 0.5 + domeRadius + 0.55, 0);
      g.add(mast);
      const beacon = new T.Mesh(
        new T.SphereGeometry(0.08, 10, 10),
        new T.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2 })
      );
      beacon.position.set(0.18, 0.5 + domeRadius + 1.12, 0);
      g.add(beacon);
    } else if (type === 'research') {
      // High-tech science lab: white pressurized base + glowing translucent geodesic glass dome + inner core + comm dish
      const labBase = new T.Mesh(
        new T.CylinderGeometry(domeRadius + 0.05, domeRadius + 0.1, 0.72, 24),
        new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.35 })
      );
      labBase.position.y = 0.86;
      labBase.castShadow = true;
      g.add(labBase);

      // Glowing inner lab core / bio-rack visible through the glass dome
      const innerCore = new T.Mesh(
        new T.CylinderGeometry(0.58, 0.72, 0.95, 12),
        new T.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 0.65, roughness: 0.25 })
      );
      innerCore.position.y = 1.35;
      g.add(innerCore);

      // Translucent glass skylight dome
      const glass = new T.Mesh(
        new T.SphereGeometry(domeRadius * 0.96, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.42, emissive: 0x0f766e, emissiveIntensity: 0.25 })
      );
      glass.position.y = 1.15;
      g.add(glass);

      // Geodesic wireframe overlay
      const cage = new T.Mesh(
        new T.SphereGeometry(domeRadius * 0.97, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshBasicMaterial({ color: 0x99f6e4, wireframe: true, transparent: true, opacity: 0.55 })
      );
      cage.position.y = 1.15;
      g.add(cage);

      // Side comms dish & sensor mast
      const dishPole = new T.Mesh(new T.CylinderGeometry(0.06, 0.08, 1.35, 8), new T.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 }));
      dishPole.position.set(domeRadius * 0.78, 1.75, 0.25);
      g.add(dishPole);
      const dish = new T.Mesh(
        new T.SphereGeometry(0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
        new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5, side: T.DoubleSide })
      );
      dish.position.set(domeRadius * 0.78, 2.42, 0.25);
      dish.rotation.x = Math.PI * 0.72;
      dish.rotation.z = -0.35;
      g.add(dish);
    } else {
      // Heavy industrial Storage bunker: ribbed octagonal cargo hall + side tanks + hazard stripe + wide cargo bay door
      const bunker = new T.Mesh(
        new T.CylinderGeometry(domeRadius * 0.92, domeRadius * 1.02, 1.55, 8),
        new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.58, metalness: 0.62 })
      );
      bunker.position.y = 1.28;
      bunker.rotation.y = Math.PI / 8;
      bunker.castShadow = true;
      g.add(bunker);

      // Armored sloped roof plate
      const roof = new T.Mesh(
        new T.CylinderGeometry(domeRadius * 0.62, domeRadius * 0.95, 0.55, 8),
        new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 })
      );
      roof.position.y = 2.32;
      roof.rotation.y = Math.PI / 8;
      g.add(roof);

      // Yellow/amber industrial hazard band
      const band = new T.Mesh(
        new T.CylinderGeometry(domeRadius * 0.96, domeRadius * 0.97, 0.16, 8),
        new T.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.4 })
      );
      band.position.y = 1.85;
      band.rotation.y = Math.PI / 8;
      g.add(band);

      // Twin pressurized cylindrical cargo tanks on the sides
      const tankMat = new T.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.78 });
      [-1, 1].forEach(side => {
        const tank = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 1.35, 16), tankMat);
        tank.position.set(side * (domeRadius * 0.92), 1.15, 0);
        g.add(tank);
        const cap = new T.Mesh(new T.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
        cap.position.set(side * (domeRadius * 0.92), 1.82, 0);
        g.add(cap);
      });

    }

    const glowMat = new T.MeshBasicMaterial({ color: colors[type] });
    const strip = new T.Mesh(new T.TorusGeometry(ringR - 0.12, 0.065, 10, 36), glowMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.y = 0.52;
    g.add(strip);
    statusRings.push({ mat: glowMat, baseColor: colors[type], type });

    base.add(g);
    objects.push(g);
  });

  // Draw explicit user-connected corridors first, then fallback hub links when showInfra is active
  window.__aresLinks = window.__aresLinks || [];
  const corridorCount = state.habitat.modules.corridor || 0;
  const addTube = (p1, p2, idx, linkIndex = null, kind = 'corridor') => {
    const g = new T.Group();
    g.userData = { type: 'corridor', linkKind: kind, index: idx, linkIndex };
    const isLine = kind === 'power' || kind === 'water';
    const radius = kind === 'power' ? 0.11 : kind === 'water' ? 0.12 : 0.52;
    const mat = kind === 'power'
      ? new T.MeshStandardMaterial({ color: 0xeab308, emissive: 0xfacc15, emissiveIntensity: 0.65, roughness: 0.35 })
      : kind === 'water'
        ? new T.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x22d3ee, emissiveIntensity: 0.55, roughness: 0.3 })
        : new T.MeshStandardMaterial({ color: colors.corridor, metalness: 0.45, roughness: 0.45 });

    // Smooth rounded corner bend (filleted L-shape conduit using TubeGeometry + QuadraticBezierCurve3)
    const y = kind === 'power' ? 0.14 : kind === 'water' ? 0.24 : 0.72;
    const lineRadius = kind === 'power' ? 0.08 : kind === 'water' ? 0.09 : 0.52;
    const radialSegs = isLine ? 10 : 14;
    const maxBend = isLine ? 1.1 : 2.2;
    const ax = p1.x, az = p1.z;
    const bx = p2.x, bz = p2.z;
    const cx = bx, cz = az;

    const d1 = Math.hypot(cx - ax, cz - az);
    const d2 = Math.hypot(bx - cx, bz - cz);
    const bendR = Math.min(maxBend, d1 * 0.4, d2 * 0.4);

    const addSeg = (x1, z1, x2, z2) => {
      const sdx = x2 - x1;
      const sdz = z2 - z1;
      const slen = Math.hypot(sdx, sdz);
      if (slen < 0.05) return;
      const seg = new T.Mesh(new T.CylinderGeometry(lineRadius, lineRadius, slen, radialSegs), mat);
      seg.rotation.z = Math.PI / 2;
      seg.rotation.y = -Math.atan2(sdz, sdx);
      seg.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      g.add(seg);
    };

    if (bendR > 0.15) {
      const ux1 = (cx - ax) / d1, uz1 = (cz - az) / d1;
      const ux2 = (bx - cx) / d2, uz2 = (bz - cz) / d2;
      const b1x = cx - ux1 * bendR, b1z = cz - uz1 * bendR;
      const b2x = cx + ux2 * bendR, b2z = cz + uz2 * bendR;

      addSeg(ax, az, b1x, b1z);
      addSeg(b2x, b2z, bx, bz);

      const curve = new T.QuadraticBezierCurve3(
        new T.Vector3(b1x, y, b1z),
        new T.Vector3(cx, y, cz),
        new T.Vector3(b2x, y, b2z)
      );
      const arc = new T.Mesh(new T.TubeGeometry(curve, 16, lineRadius, radialSegs, false), mat);
      g.add(arc);
    } else {
      addSeg(ax, az, bx, bz);
    }

    // Automatic pressurized docking airlock collar at each corridor end, facing the corridor direction
    if (kind === 'corridor') {
      const dockMat = new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.38 });
      const dockTrimMat = new T.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.65, roughness: 0.3 });
      const addDock = (ex, ez, tx, tz, offset = 1.92) => {
        const dx = tx - ex;
        const dz = tz - ez;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) return;
        const ux = dx / len;
        const uz = dz / len;
        const collar = new T.Mesh(new T.BoxGeometry(1.18, 1.18, 0.52), dockMat);
        collar.position.set(ex + ux * offset, y, ez + uz * offset);
        collar.rotation.y = Math.atan2(ux, uz);
        g.add(collar);
        const strip = new T.Mesh(new T.BoxGeometry(1.22, 0.1, 0.14), dockTrimMat);
        strip.position.set(ex + ux * (offset + 0.12), y + 0.62, ez + uz * (offset + 0.12));
        strip.rotation.y = Math.atan2(ux, uz);
        g.add(strip);
      };
      if (bendR > 0.15) {
        addDock(ax, az, cx, cz);
        addDock(bx, bz, cx, cz);
      } else {
        addDock(ax, az, bx, bz);
        addDock(bx, bz, ax, az);
      }
    }

    base.add(g);
    objects.push(g);
  };

  let drawn = 0;
  window.__aresLinks.forEach(([k1, k2, kind = 'corridor'], linkIdx) => {
    const p1 = window.__aresPos?.[k1];
    const p2 = window.__aresPos?.[k2];
    if (p1 && p2) { addTube(p1, p2, drawn++, linkIdx, kind); }
  });

  // Render user-placed extra elements with rich, multi-part 3D designs
  const metal = (c = 0x334155, r = 0.4, m = 0.7) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const glow = (c, i = 0.45) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.3, metalness: 0.2 });

  (window.__aresExtras || []).forEach(ex => {
    const g = new T.Group();
    const baseMat = metal(0x1f2b35, 0.5, 0.65);

    if (ex.type === 'solar_field') {
      // Twin tilted photovoltaic arrays on articulated pedestals
      [-1.1, 1.1].forEach(ox => {
        const post = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 1.0, 8), metal(0x64748b));
        post.position.set(ox, 0.5, 0); g.add(post);
        const frame = new T.Mesh(new T.BoxGeometry(1.9, 0.08, 2.6), metal(0x0f172a));
        frame.position.set(ox, 1.05, 0); frame.rotation.x = 0.35; g.add(frame);
        const cells = new T.Mesh(new T.BoxGeometry(1.75, 0.09, 2.45), glow(0x0ea5e9, 0.28));
        cells.position.set(ox, 1.07, 0); cells.rotation.x = 0.35; g.add(cells);
      });
    } else if (ex.type === 'kilopower') {
      // NASA Kilopower reactor: shielded base, glowing amber core, Stirling column, umbrella radiator
      const pad = new T.Mesh(new T.CylinderGeometry(1.25, 1.45, 0.35, 16), baseMat);
      pad.position.y = 0.18; g.add(pad);
      const core = new T.Mesh(new T.CylinderGeometry(0.45, 0.55, 1.6, 12), glow(0xf59e0b, 0.5));
      core.position.y = 1.15; g.add(core);
      const col = new T.Mesh(new T.CylinderGeometry(0.22, 0.28, 1.4, 10), metal(0x94a3b8));
      col.position.y = 2.6; g.add(col);
      const umbrella = new T.Mesh(new T.ConeGeometry(1.85, 0.35, 16), metal(0xe2e8f0, 0.35, 0.5));
      umbrella.position.y = 3.35; g.add(umbrella);
      const tip = new T.Mesh(new T.SphereGeometry(0.16, 10, 10), glow(0xfbbf24, 0.8));
      tip.position.y = 3.6; g.add(tip);
    } else if (ex.type === 'battery') {
      // High-density rack of 4 modular battery cells with yellow charge bars
      const plinth = new T.Mesh(new T.BoxGeometry(3.2, 0.25, 1.8), baseMat);
      plinth.position.y = 0.13; g.add(plinth);
      [-1.05, -0.35, 0.35, 1.05].forEach(bx => {
        const cell = new T.Mesh(new T.BoxGeometry(0.55, 1.4, 1.25), metal(0x27323f));
        cell.position.set(bx, 0.95, 0); g.add(cell);
        const bar = new T.Mesh(new T.BoxGeometry(0.38, 0.18, 1.3), glow(0xeab308, 0.7));
        bar.position.set(bx, 1.35, 0); g.add(bar);
      });
    } else if (ex.type === 'radiator') {
      // Vertical heat-rejection fin array
      const rail = new T.Mesh(new T.BoxGeometry(3.6, 0.25, 0.7), baseMat);
      rail.position.y = 0.13; g.add(rail);
      [-1.3, -0.43, 0.43, 1.3].forEach(fx => {
        const fin = new T.Mesh(new T.BoxGeometry(0.08, 2.7, 1.5), metal(0xcbd5e1, 0.3, 0.8));
        fin.position.set(fx, 1.6, 0); g.add(fin);
      });
      const pipe = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 3.6, 10), glow(0x38bdf8, 0.3));
      pipe.rotation.z = Math.PI / 2; pipe.position.y = 0.55; g.add(pipe);
    } else if (ex.type === 'greenhouse') {
      // Translucent emerald hydroponic dome with dark soil ring and arched ribs
      const rim = new T.Mesh(new T.CylinderGeometry(2.1, 2.3, 0.35, 24), baseMat);
      rim.position.y = 0.18; g.add(rim);
      const beds = new T.Mesh(new T.CylinderGeometry(1.75, 1.75, 0.18, 20), new T.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9 }));
      beds.position.y = 0.38; g.add(beds);
      const glass = new T.Mesh(
        new T.SphereGeometry(1.9, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.18, transparent: true, opacity: 0.45, roughness: 0.15 })
      );
      glass.position.y = 0.35; g.add(glass);
      [0, Math.PI / 2].forEach(ry => {
        const arch = new T.Mesh(new T.TorusGeometry(1.92, 0.06, 8, 24, Math.PI), metal(0x94a3b8));
        arch.position.y = 0.35; arch.rotation.y = ry; g.add(arch);
      });
    } else if (ex.type === 'regolith') {
      // Industrial hopper + conveyor chute for regolith sintering
      const plat = new T.Mesh(new T.BoxGeometry(3.2, 0.3, 2.4), baseMat);
      plat.position.y = 0.15; g.add(plat);
      const hopper = new T.Mesh(new T.CylinderGeometry(0.95, 0.55, 1.7, 6), metal(0xd97706, 0.65, 0.35));
      hopper.position.set(-0.6, 1.15, 0); g.add(hopper);
      const chute = new T.Mesh(new T.BoxGeometry(1.6, 0.3, 0.7), metal(0x78716c));
      chute.position.set(0.65, 0.95, 0); chute.rotation.z = -0.35; g.add(chute);
      const silo = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.1, 12), metal(0xe2e8f0));
      silo.position.set(1.1, 1.2, 0.4); g.add(silo);
    } else if (ex.type === 'sabatier') {
      // Sabatier fuel plant: twin LOX/CH4 cryo spheres + orange reactor vessel
      const plat = new T.Mesh(new T.BoxGeometry(3.5, 0.28, 2.3), baseMat);
      plat.position.y = 0.14; g.add(plat);
      const reactor = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.2, 14), glow(0xf97316, 0.22));
      reactor.position.set(0, 1.38, 0); g.add(reactor);
      [-1.15, 1.15].forEach((tx, idx) => {
        const tank = new T.Mesh(new T.SphereGeometry(0.68, 16, 14), metal(idx ? 0x38bdf8 : 0xe2e8f0, 0.25, 0.6));
        tank.position.set(tx, 0.96, 0); g.add(tank);
      });
    } else if (ex.type === 'drill') {
      // Tripod derrick with vertical auger bit
      const pad = new T.Mesh(new T.CylinderGeometry(1.4, 1.6, 0.25, 6), baseMat);
      pad.position.y = 0.13; g.add(pad);
      [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach(a => {
        const leg = new T.Mesh(new T.CylinderGeometry(0.08, 0.1, 3.3, 6), metal(0x94a3b8));
        leg.position.set(Math.cos(a) * 0.6, 1.65, Math.sin(a) * 0.6);
        leg.rotation.z = Math.cos(a) * 0.25; leg.rotation.x = -Math.sin(a) * 0.25; g.add(leg);
      });
      const auger = new T.Mesh(new T.CylinderGeometry(0.16, 0.06, 3.2, 8), glow(0xf59e0b, 0.25));
      auger.position.y = 1.6; g.add(auger);
    } else if (ex.type === 'garage') {
      // Arched rover hangar with open dark bay entrance
      const bay = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 3.2, 18, 1, false, 0, Math.PI), metal(0x475569, 0.55, 0.5));
      bay.rotation.z = Math.PI / 2; bay.rotation.y = Math.PI / 2; bay.position.y = 0.05; g.add(bay);
      const floor = new T.Mesh(new T.BoxGeometry(3.4, 0.16, 3.6), baseMat);
      floor.position.y = 0.08; g.add(floor);
      const door = new T.Mesh(new T.BoxGeometry(2.4, 1.35, 0.1), new T.MeshBasicMaterial({ color: 0x050a0f }));
      door.position.set(0, 0.72, 1.56); g.add(door);
      const beacon = new T.Mesh(new T.BoxGeometry(1.6, 0.14, 0.14), glow(0x38bdf8, 0.7));
      beacon.position.set(0, 1.52, 1.62); g.add(beacon);
    } else if (ex.type === 'charger') {
      // Low-profile inductive charging pad with glowing blue coils & pylon
      const pad = new T.Mesh(new T.CylinderGeometry(1.6, 1.75, 0.18, 20), baseMat);
      pad.position.y = 0.09; g.add(pad);
      const coil = new T.Mesh(new T.TorusGeometry(0.95, 0.08, 8, 24), glow(0x38bdf8, 0.8));
      coil.rotation.x = Math.PI / 2; coil.position.y = 0.2; g.add(coil);
      const post = new T.Mesh(new T.BoxGeometry(0.28, 1.4, 0.28), metal(0x94a3b8));
      post.position.set(-1.1, 0.7, -0.8); g.add(post);
    } else if (ex.type === 'droneport') {
      // Octagonal helipad with glowing purple ring and corner lights
      const pad = new T.Mesh(new T.CylinderGeometry(2.0, 2.2, 0.22, 8), baseMat);
      pad.position.y = 0.11; g.add(pad);
      const ring = new T.Mesh(new T.TorusGeometry(1.35, 0.09, 8, 24), glow(0xa855f7, 0.85));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.24; g.add(ring);
      [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(a => {
        const lamp = new T.Mesh(new T.SphereGeometry(0.12, 8, 8), glow(0xd8b4fe, 0.9));
        lamp.position.set(Math.cos(a) * 1.7, 0.3, Math.sin(a) * 1.7); g.add(lamp);
      });
    } else if (ex.type === 'junction') {
      // Pressurized X-shaped corridor hub
      const hub = new T.Mesh(new T.CylinderGeometry(1.15, 1.25, 1.35, 8), metal(0x64748b, 0.45, 0.6));
      hub.position.y = 0.68; g.add(hub);
      const cap = new T.Mesh(new T.CylinderGeometry(0.75, 1.15, 0.35, 8), metal(0x94a3b8));
      cap.position.y = 1.52; g.add(cap);
      [0, Math.PI / 2].forEach(ry => {
        const arm = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 3.2, 14), metal(0x7d8991));
        arm.rotation.z = Math.PI / 2; arm.rotation.y = ry; arm.position.y = 0.72; g.add(arm);
      });
    } else if (ex.type === 'shelter') {
      // Reinforced regolith bunker with glowing red hazard stripe & heavy door
      const shell = new T.Mesh(new T.CylinderGeometry(1.85, 2.15, 1.5, 6), metal(0x3f3f46, 0.8, 0.3));
      shell.position.y = 0.75; g.add(shell);
      const stripe = new T.Mesh(new T.TorusGeometry(1.85, 0.08, 6, 6), glow(0xef4444, 0.8));
      stripe.rotation.x = Math.PI / 2; stripe.position.y = 1.0; g.add(stripe);
      const door = new T.Mesh(new T.BoxGeometry(0.95, 1.05, 0.25), metal(0x18181b));
      door.position.set(0, 0.55, 1.88); g.add(door);
    } else if (ex.type === 'workshop') {
      // Industrial fabrication module with orange gantry & exhaust vent
      const hall = new T.Mesh(new T.BoxGeometry(2.8, 1.7, 2.2), metal(0x334155, 0.5, 0.6));
      hall.position.y = 0.85; g.add(hall);
      const trim = new T.Mesh(new T.BoxGeometry(2.88, 0.18, 2.28), glow(0xfb923c, 0.5));
      trim.position.y = 1.52; g.add(trim);
      const vent = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.7, 10), metal(0x94a3b8));
      vent.position.set(0.85, 2.0, -0.5); g.add(vent);
    } else if (ex.type === 'gym') {
      // Teal geodesic recreation dome with skylight ring
      const plinth = new T.Mesh(new T.CylinderGeometry(2.0, 2.15, 0.35, 20), baseMat);
      plinth.position.y = 0.18; g.add(plinth);
      const dome = new T.Mesh(
        new T.SphereGeometry(1.85, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.2, transparent: true, opacity: 0.78 })
      );
      dome.position.y = 0.35; g.add(dome);
      const ring = new T.Mesh(new T.TorusGeometry(1.88, 0.08, 8, 24), glow(0x5eead4, 0.65));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.45; g.add(ring);
    } else if (ex.type === 'sanitation') {
      // Twin cyan water recycling cylinders on a compact skid
      const skid = new T.Mesh(new T.BoxGeometry(2.8, 0.22, 1.8), baseMat);
      skid.position.y = 0.11; g.add(skid);
      [-0.75, 0.75].forEach(cx => {
        const cyl = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.0, 16), glow(0x06b6d4, 0.25));
        cyl.position.set(cx, 1.2, 0); g.add(cyl);
      });
      const pipe = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 1.5, 10), metal(0xe2e8f0));
      pipe.rotation.z = Math.PI / 2; pipe.position.y = 1.95; g.add(pipe);
    } else if (ex.type === 'weather') {
      // Tall slender mast with anemometer cross-arm and sensor beacon
      const baseW = new T.Mesh(new T.CylinderGeometry(0.6, 0.75, 0.28, 8), baseMat);
      baseW.position.y = 0.14; g.add(baseW);
      const mast = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 3.6, 8), metal(0xcbd5e1));
      mast.position.y = 1.9; g.add(mast);
      const arm = new T.Mesh(new T.BoxGeometry(1.4, 0.08, 0.08), metal(0xe2e8f0));
      arm.position.y = 2.9; g.add(arm);
      const beacon = new T.Mesh(new T.SphereGeometry(0.16, 10, 10), glow(0x38bdf8, 0.9));
      beacon.position.y = 3.8; g.add(beacon);
    } else if (ex.type === 'blast_wall') {
      // Sloped regolith blast deflector wall with buttresses
      const wall = new T.Mesh(new T.BoxGeometry(5.2, 2.2, 0.95), metal(0x78716c, 0.9, 0.1));
      wall.position.y = 1.1; g.add(wall);
      [-1.8, 0, 1.8].forEach(bx => {
        const rib = new T.Mesh(new T.BoxGeometry(0.35, 1.8, 1.5), metal(0x57534e, 0.9, 0.1));
        rib.position.set(bx, 0.9, 0); g.add(rib);
      });
    } else if (ex.type === 'telescope') {
      // Classic white observatory dome with slit and protruding telescope tube
      const pier = new T.Mesh(new T.CylinderGeometry(1.25, 1.35, 1.2, 16), baseMat);
      pier.position.y = 0.6; g.add(pier);
      const dome = new T.Mesh(new T.SphereGeometry(1.28, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), metal(0xe2e8f0, 0.25, 0.35));
      dome.position.y = 1.2; g.add(dome);
      const tube = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 1.5, 12), metal(0x334155));
      tube.rotation.x = Math.PI / 4; tube.position.set(0, 2.05, 0.85); g.add(tube);
    }

    const pos = window.__aresPos?.[ex.key] || { x: ex.x || 0, z: ex.z || 0, ry: ex.ry || 0 };
    g.position.set(pos.x, 0, pos.z);
    g.rotation.y = pos.ry || 0;
    g.userData = { type: ex.type, posKey: ex.key, isExtra: true };
    base.add(g);
    objects.push(g);
  });

  // Legacy auto-spawned floating blue panels removed so they don't clip through corridors/modules

  // ====== 8-ZONE EXTERNAL INFRASTRUCTURE (Command, Life Support, Medical, Antenna, Airlock, Pad, Rover) ======
  const hasBase = !!sim.showInfra;
  shieldDome.visible = hasBase;

  const radarDish = new T.Group();
  const rover = new T.Group();

  if (hasBase) {
    // Command Center tower (cyan beacon)
    const cmd = new T.Group();
    cmd.position.set(-10.5, 0, 7.5);
    const cmdBody = new T.Mesh(new T.CylinderGeometry(1.1, 1.4, 3.2, 8), new T.MeshStandardMaterial({ color: 0x1f2d3a, metalness: 0.65, roughness: 0.35 }));
    cmdBody.position.y = 1.6; cmd.add(cmdBody);
    const cmdTop = new T.Mesh(new T.CylinderGeometry(1.45, 1.2, 0.9, 8), new T.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }));
    cmdTop.position.y = 3.55; cmd.add(cmdTop);
    base.add(cmd);

    // Life Support tanks (O2 / H2O)
    const ls = new T.Group();
    ls.position.set(10.5, 0, 7.2);
    [-1.1, 0, 1.1].forEach((tx, idx) => {
      const tank = new T.Mesh(
        new T.CylinderGeometry(0.55, 0.55, 2.8, 16),
        new T.MeshStandardMaterial({ color: idx === 1 ? 0x38bdf8 : 0xe2e8f0, metalness: 0.55, roughness: 0.3 })
      );
      tank.position.set(tx, 1.4, 0);
      ls.add(tank);
    });
    base.add(ls);

    // Medical Module (compact white/red cross beacon)
    const med = new T.Group();
    med.position.set(-4.2, 0, 11.2);
    const medBase = new T.Mesh(new T.BoxGeometry(2.8, 1.5, 2.0), new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.2 }));
    medBase.position.y = 0.75; med.add(medBase);
    const medBand = new T.Mesh(new T.BoxGeometry(2.85, 0.22, 2.05), new T.MeshBasicMaterial({ color: 0xf43f5e }));
    medBand.position.y = 1.25; med.add(medBand);
    base.add(med);

    // Airlock (pressurized entry box)
    const airlock = new T.Group();
    airlock.position.set(0, 0, 4.1);
    const alMesh = new T.Mesh(new T.BoxGeometry(1.4, 1.5, 1.8), new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 }));
    alMesh.position.y = 0.75; airlock.add(alMesh);
    const alDoor = new T.Mesh(new T.BoxGeometry(0.85, 1.05, 0.08), new T.MeshBasicMaterial({ color: 0x55e0ac }));
    alDoor.position.set(0, 0.7, 0.92); airlock.add(alDoor);
    base.add(airlock);

    // Communications Antenna Tower
    const antenna = new T.Group();
    antenna.position.set(11.8, 0, 1.5);
    const mast = new T.Mesh(new T.CylinderGeometry(0.14, 0.32, 6.0, 10), new T.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75 }));
    mast.position.y = 3.0; antenna.add(mast);
    radarDish.position.y = 6.0;
    const dish = new T.Mesh(new T.CylinderGeometry(1.3, 0.22, 0.5, 18), new T.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5 }));
    dish.rotation.x = 1.1; radarDish.add(dish);
    antenna.add(radarDish);
    base.add(antenna);

    // Landing Pad
    const pad = new T.Group();
    pad.position.set(16.5, 0.03, 12.0);
    const padDisc = new T.Mesh(new T.CylinderGeometry(4.2, 4.4, 0.14, 32), new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));
    pad.add(padDisc);
    const padRing = new T.Mesh(new T.TorusGeometry(3.4, 0.1, 8, 36), new T.MeshBasicMaterial({ color: 0xff6b35 }));
    padRing.rotation.x = Math.PI / 2; padRing.position.y = 0.08; pad.add(padRing);
    base.add(pad);

    // Animated Mars Rover
    const rBody = new T.Mesh(new T.BoxGeometry(1.6, 0.7, 1.0), new T.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.4, roughness: 0.35 }));
    rBody.position.y = 0.58; rover.add(rBody);
    const rCab = new T.Mesh(new T.BoxGeometry(0.6, 0.45, 0.9), new T.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3 }));
    rCab.position.set(0.45, 0.95, 0); rover.add(rCab);
    const wGeo = new T.CylinderGeometry(0.26, 0.26, 0.2, 10).rotateX(Math.PI / 2);
    const wMat = new T.MeshStandardMaterial({ color: 0x0f172a });
    [[-0.55, 0.56], [0, 0.56], [0.55, 0.56], [-0.55, -0.56], [0, -0.56], [0.55, -0.56]].forEach(([wx, wz]) => {
      const w = new T.Mesh(wGeo, wMat);
      w.position.set(wx, 0.26, wz); rover.add(w);
    });
    base.add(rover);
  }

  // Flashing 3D-to-2D issue markers
  const markers = [];
  const createMarker = (icon, text, severity, posVec) => {
    if (!markersLayer) return null;
    const el = document.createElement('div');
    el.className = `habitat-marker ${severity === 'danger' ? 'marker-danger' : 'marker-warn'}`;
    el.innerHTML = `<span>${icon}</span><span>${text}</span>`;
    markersLayer.appendChild(el);
    return { el, pos: posVec };
  };

  const livingObj = objects.find(o => o.userData.type === 'living');
  const researchObj = objects.find(o => o.userData.type === 'research');
  const radMarker = createMarker(
    '☢',
    `Weak shield (${state.habitat.shieldingM.toFixed(1)} m)`,
    'danger',
    new T.Vector3(livingObj ? livingObj.position.x : 0, 3.8, livingObj ? livingObj.position.z : 0)
  );
  const dustMarker = createMarker('⚡', 'Solar output drop', 'warn', new T.Vector3(0, 2.8, -14));
  const labMarker = createMarker(
    '🌪',
    'Dust on dome',
    'warn',
    new T.Vector3(researchObj ? researchObj.position.x : 7.5, 3.6, researchObj ? researchObj.position.z : -2)
  );
  if (radMarker) markers.push({ ...radMarker, kind: 'rad' });
  if (dustMarker) markers.push({ ...dustMarker, kind: 'dust' });
  if (labMarker) markers.push({ ...labMarker, kind: 'dust' });

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  // ====== 3D UX: Snap, Collision Detection, Distance Ruler, Inspector, Undo/Redo ======
  const MODULE_INFO = {
    living: { title: 'Жилой модуль', cap: 'до 6 чел.', radius: 2.35 },
    research: { title: 'Научная лаборатория', cap: '3–4 исследователя', radius: 1.95 },
    storage: { title: 'Склад и техобслуживание', cap: 'до 15 т грузов', radius: 1.95 },
    corridor: { title: 'Соединительный коридор', cap: 'герметичный переход', radius: 0.9 },
    kilopower: { title: 'Реактор', cap: '10 кВт · автономный', radius: 1.95 },
    drill: { title: 'Буровая установка (ISRU 3-в-1)', cap: 'бурение · вода · O₂ / H₂', radius: 1.6 },
    solar: { title: 'Солнечная ферма', cap: 'энергогенерация', radius: 2.0 },
    greenhouse: { title: 'Оранжерея', cap: 'пища · O₂ · вода', radius: 2.1 },
    sabatier: { title: 'Топливный завод (Сабатье)', cap: 'CH₄ и O₂', radius: 1.8 },
    regolith: { title: 'Переработка реголита', cap: 'стройматериалы · вода', radius: 1.8 },
    sanitation: { title: 'Санитарный блок', cap: 'рециркуляция воды', radius: 1.5 },
    battery: { title: 'Аккумуляторный блок', cap: 'резервное питание', radius: 1.4 },
    airlock: { title: 'Шлюз', cap: 'выход на поверхность', radius: 1.4 },
    shelter: { title: 'Радиационное укрытие', cap: 'защита экипажа', radius: 1.9 },
    weather: { title: 'Метеостанция', cap: 'мониторинг пыли и радиации', radius: 1.0 },
    rover: { title: 'Гараж / Ровер', cap: 'разведка участка', radius: 1.8 },
    landing: { title: 'Посадочная площадка', cap: 'приём грузов', radius: 2.6 },
  };

  let hud = container.querySelector('#habitat-ux-hud');
  if (!hud) {
    hud = document.createElement('div');
    hud.id = 'habitat-ux-hud';
    hud.style.cssText = 'position:absolute;left:14px;bottom:14px;z-index:25;display:flex;flex-direction:column;gap:8px;pointer-events:none;width:270px;max-width:calc(100% - 28px);';
    container.appendChild(hud);
  }
  hud.innerHTML = `
    <div id="ux-ruler" style="display:none;pointer-events:auto;background:rgba(16,12,12,0.92);backdrop-filter:blur(10px);border:1px solid #6b3325;border-radius:10px;padding:7px 11px;font:12px monospace;color:#fad8cc;box-shadow:0 6px 20px rgba(0,0,0,0.45)">Измерение: кликайте по точкам (Esc — выход)</div>
    <div id="ux-inspector" style="display:none;pointer-events:auto;background:linear-gradient(155deg,rgba(255,255,255,0.055),rgba(255,255,255,0.01) 45%,rgba(255,255,255,0.02)),rgba(8,9,14,0.80);backdrop-filter:blur(18px) saturate(150%);-webkit-backdrop-filter:blur(18px) saturate(150%);border:1px solid rgba(255,255,255,0.14);border-radius:16px;padding:12px 14px;font-size:12px;color:#f5ece9;box-shadow:inset 0 1px 1px rgba(255,255,255,0.18),0 14px 36px rgba(0,0,0,0.58)">
      <div style="display:flex;flex-direction:column;gap:3px;margin-bottom:8px">
        <b id="insp-title" style="font-size:13px;font-weight:600;color:#fff5f2;line-height:1.25">Модуль</b>
        <span id="insp-cap" style="font-size:11px;color:#b8978e"></span>
      </div>
      <div id="insp-coords" style="font:11px monospace;color:#e5cfc8;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);border-radius:7px;padding:5px 8px;margin-bottom:10px">X: 0.0 m · Z: 0.0 m · 0°</div>
      <div style="display:flex;gap:8px">
        <button type="button" id="insp-focus" style="flex:1;padding:6px 10px;border-radius:8px;border:1px solid #8a3a26;background:#361912;color:#fad8cc;font-size:11px;font-weight:500;cursor:pointer">◎ Сфокусировать</button>
        <button type="button" id="insp-snap" style="padding:6px 10px;border-radius:8px;border:1px solid #3c2f2d;background:#1a1516;color:#d8cbc7;font-size:11px;font-weight:500;cursor:pointer">Snap: ON</button>
      </div>
    </div>
  `;

  const rulerEl = hud.querySelector('#ux-ruler');
  const measureBtn = container.querySelector('#ux-measure-btn');
  const inspEl = hud.querySelector('#ux-inspector');
  const inspTitle = hud.querySelector('#insp-title');
  const inspCap = hud.querySelector('#insp-cap');
  const inspCoords = hud.querySelector('#insp-coords');
  const inspFocus = hud.querySelector('#insp-focus');
  const inspSnap = hud.querySelector('#insp-snap');
  let snapEnabled = true;
  if (inspSnap) {
    inspSnap.onclick = () => {
      snapEnabled = !snapEnabled;
      inspSnap.textContent = `Snap: ${snapEnabled ? 'ON' : 'OFF'}`;
    };
  }
  let measureMode = false;
  let measurePoints = [];
  const measureGroup = new T.Group();
  scene.add(measureGroup);

  const clearMeasure = () => {
    measurePoints = [];
    while (measureGroup.children.length > 0) {
      const ch = measureGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
    if (rulerEl) rulerEl.style.display = 'none';
  };

  const setMeasureMode = on => {
    measureMode = on;
    if (measureBtn) {
      measureBtn.style.background = on ? '#1f4f3c' : 'rgba(18,37,30,0.92)';
      measureBtn.style.borderColor = on ? '#43b991' : '#2d5a48';
      measureBtn.style.color = on ? '#e6f4ee' : '#9be7c7';
      measureBtn.textContent = on ? 'Измерение... (Esc)' : 'Измерить';
    }
    if (on) {
      clearMeasure();
      if (rulerEl) {
        rulerEl.style.display = 'block';
        rulerEl.textContent = 'Кликните на 1-ю точку (Esc — выход)';
      }
    } else {
      clearMeasure();
    }
  };

  if (measureBtn) {
    measureBtn.onclick = e => {
      e.stopPropagation();
      setMeasureMode(!measureMode);
    };
  }
  if (!window.__aresMeasureEscBound) {
    window.__aresMeasureEscBound = true;
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && typeof window.__aresExitMeasure === 'function') {
        window.__aresExitMeasure();
      }
    });
  }
  window.__aresExitMeasure = () => {
    if (measureMode) setMeasureMode(false);
  };

  const makeDistLabel = (text, x, y, z) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 144;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(6, 6, 244, 60, 14);
    else ctx.rect(6, 6, 244, 60);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e6f4ee';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 36);

    const tex = new T.CanvasTexture(canvas);
    tex.generateMipmaps = false;
    tex.minFilter = T.LinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.needsUpdate = true;
    const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new T.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(4.6, 1.3, 1);
    return sprite;
  };

  const addMeasurePoint = pt => {
    let snappedPt = pt.clone();
    let reusedExisting = false;
    for (const mp of measurePoints) {
      if (Math.hypot(mp.x - pt.x, mp.z - pt.z) < 1.25) {
        snappedPt = mp.clone();
        reusedExisting = true;
        break;
      }
    }
    measurePoints.push(snappedPt);
    if (!reusedExisting) {
      const dot = new T.Mesh(
        new T.SphereGeometry(0.28, 12, 12),
        new T.MeshBasicMaterial({ color: 0x34d399 })
      );
      dot.position.set(snappedPt.x, 0.25, snappedPt.z);
      measureGroup.add(dot);
    }

    // Every 2 points forms an independent segment (do not connect to previous pair)
    if (measurePoints.length % 2 === 0) {
      const a = measurePoints[measurePoints.length - 2];
      const b = measurePoints[measurePoints.length - 1];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const lineGeo = new T.BufferGeometry().setFromPoints([
        new T.Vector3(a.x, 0.25, a.z),
        new T.Vector3(b.x, 0.25, b.z)
      ]);
      const lineMat = new T.LineBasicMaterial({ color: 0x34d399 });
      measureGroup.add(new T.Line(lineGeo, lineMat));
      const label = makeDistLabel(`${dist.toFixed(2)} m`, (a.x + b.x) / 2, 1.1, (a.z + b.z) / 2);
      measureGroup.add(label);
      if (rulerEl) rulerEl.style.display = 'none';
    } else {
      if (rulerEl) rulerEl.style.display = 'none';
    }
  };
  if (inspFocus) {
    inspFocus.onclick = () => {
      if (!selected || !controls) return;
      const p = selected.position;
      controls.target.set(p.x, 1, p.z);
      camera.position.set(p.x + 8, 9, p.z + 10);
      controls.update();
    };
  }

  const findNearest = obj => {
    let best = null;
    let bestDist = Infinity;
    for (const o of objects) {
      if (o === obj) continue;
      const d = Math.hypot(o.position.x - obj.position.x, o.position.z - obj.position.z);
      if (d < bestDist) { bestDist = d; best = o; }
    }
    return { nearest: best, dist: bestDist };
  };

  const checkCollision = obj => {
    const r1 = MODULE_INFO[obj.userData.type]?.radius || 1.9;
    for (const o of objects) {
      if (o === obj || o.userData?.type === 'corridor') continue;
      const r2 = MODULE_INFO[o.userData.type]?.radius || 1.9;
      const d = Math.hypot(o.position.x - obj.position.x, o.position.z - obj.position.z);
      if (d < (r1 + r2) * 0.88) return true;
    }
    return false;
  };

  const tintObject = (obj, colliding) => {
    obj.traverse(ch => {
      if (ch.isMesh && ch.material && ch.material.emissive) {
        if (colliding) {
          ch.material.emissive.setHex(0xff2e55);
          ch.material.emissiveIntensity = 0.65;
        } else {
          const base = colors[obj.userData.type] || 0x43b991;
          ch.material.emissive.setHex(base);
          ch.material.emissiveIntensity = 0.1;
        }
      }
    });
  };

  const updateInspector = obj => {
    if (!obj) {
      if (inspEl) inspEl.style.display = 'none';
      return;
    }
    const info = MODULE_INFO[obj.userData.type] || { title: obj.userData.type, cap: '' };
    if (inspEl) inspEl.style.display = 'block';
    if (inspTitle) inspTitle.textContent = info.title;
    if (inspCap) inspCap.textContent = info.cap;
    const deg = Math.round(((obj.rotation.y * 180) / Math.PI) % 360);
    if (inspCoords) inspCoords.textContent = `X: ${obj.position.x.toFixed(1)} m · Z: ${obj.position.z.toFixed(1)} m · ${deg}°`;
  };

  // Undo / Redo snapshot history
  window.__aresHistory = window.__aresHistory || { undo: [], redo: [] };
  const pushUndo = () => {
    window.__aresHistory.undo.push({ ...state.habitat.modules });
    if (window.__aresHistory.undo.length > 30) window.__aresHistory.undo.shift();
    window.__aresHistory.redo = [];
  };
  const applySnapshot = snap => {
    for (const [k, v] of Object.entries(snap)) update(`habitat.modules.${k}`, v);
    renderHabitat(container.closest('#view'));
  };

  let drag = null;
  let lastValidPos = null;
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const hit = new T.Vector3();

  const pick = e => {
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(objects, true)[0]?.object?.parent;
  };
  const down = e => {
    if (e.button !== 0) return;
    if (measureMode) {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      if (ray.ray.intersectPlane(plane, hit)) {
        addMeasurePoint(hit);
      }
      return;
    }
    const g = pick(e);
    if (window.__aresCorridorMode) {
      if (g && g.userData?.type !== 'corridor' && g.userData?.posKey) {
        const pill = container.querySelector('#corridor-mode-pill');
        const kind = window.__aresLinkType || 'corridor';
        const PRESSURIZED = new Set(['living', 'research', 'storage', 'greenhouse', 'shelter', 'workshop', 'gym', 'sanitation', 'junction', 'garage']);
        if (kind === 'corridor' && !PRESSURIZED.has(g.userData.type)) {
          if (pill) {
            pill.style.display = 'block';
            pill.textContent = '⚠ Коридор нельзя подключать к этому элементу! Используй ⚡ Кабель или 💧 Воду.';
          }
          return;
        }
        const lbl = kind === 'power' ? '⚡ Электрокабель' : kind === 'water' ? '💧 Водопровод' : '🔗 Коридор';
        if (!window.__aresCorridorFirst) {
          window.__aresCorridorFirst = g.userData.posKey;
          if (pill) { pill.style.display = 'block'; pill.textContent = `${lbl}: выбери 2-й модуль (Esc — отмена)`; }
        } else if (window.__aresCorridorFirst !== g.userData.posKey) {
          window.__aresLinks = window.__aresLinks || [];
          window.__aresLinks.push([window.__aresCorridorFirst, g.userData.posKey, kind]);
          window.__aresCorridorMode = false;
          window.__aresCorridorFirst = null;
          if (pill) pill.style.display = 'none';
          if (kind === 'corridor') update('habitat.modules.corridor', (state.habitat.modules.corridor || 0) + 1);
          buildScene(container, sim);
        }
      }
      return;
    }
    if (g) {
      selected = g;
      drag = g;
      lastValidPos = g.position.clone();
      window.__aresDragStartPos = g.position.clone();
      updateInspector(selected);
      if (controls) controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
    } else {
      selected = null;
      updateInspector(null);
    }
  };
  const refreshAllLinks = () => {
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      if (o.userData?.type === 'corridor' && typeof o.userData?.linkIndex === 'number') {
        base.remove(o);
        objects.splice(i, 1);
      }
    }
    let idxCounter = 0;
    (window.__aresLinks || []).forEach(([k1, k2, kind = 'corridor'], linkIdx) => {
      const p1 = window.__aresPos?.[k1];
      const p2 = window.__aresPos?.[k2];
      if (p1 && p2) { addTube(p1, p2, idxCounter++, linkIdx, kind); }
    });
  };

  const move = e => {
    if (!drag) return;
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    if (ray.ray.intersectPlane(plane, hit)) {
      let nx = hit.x;
      let nz = hit.z;
      if (snapEnabled) {
        nx = Math.round(nx);
        nz = Math.round(nz);
      }
      drag.position.set(nx, 0, nz);
      if (drag.userData?.posKey) {
        window.__aresPos = window.__aresPos || {};
        window.__aresPos[drag.userData.posKey] = {
          x: drag.position.x,
          z: drag.position.z,
          ry: drag.rotation.y
        };
        refreshAllLinks();
      }
      const colliding = checkCollision(drag);
      const hitLinkIdxMove = drag.userData?.posKey ? findHitCorridorLinkIndex(drag, drag.userData.posKey) : -1;
      if (hitLinkIdxMove >= 0) {
        const corridorObj = objects.find(o => o.userData?.linkIndex === hitLinkIdxMove && o.userData?.type === 'corridor');
        if (corridorObj) {
          corridorObj.traverse(ch => {
            if (ch.isMesh && ch.material) {
              if (ch.material.color) ch.material.color.setHex(0xff2e55);
              if (ch.material.emissive) {
                ch.material.emissive.setHex(0xff2e55);
                ch.material.emissiveIntensity = 0.7;
              }
            }
          });
        }
      }
      const isBad = colliding || hitLinkIdxMove >= 0;
      tintObject(drag, isBad);
      if (!isBad) lastValidPos = drag.position.clone();
      updateInspector(drag);
    }
  };
  const distPointToSeg2D = (px, pz, x1, z1, x2, z2) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
    let t = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  };

  const distToCorridorLShape = (px, pz, p1, p2) => {
    const cx = p2.x;
    const cz = p1.z;
    return Math.min(
      distPointToSeg2D(px, pz, p1.x, p1.z, cx, cz),
      distPointToSeg2D(px, pz, cx, cz, p2.x, p2.z)
    );
  };

  const findHitCorridorLinkIndex = (obj, movedKey) => {
    if (!Array.isArray(window.__aresLinks) || !window.__aresPos) return -1;
    const px = obj.position.x;
    const pz = obj.position.z;
    for (let i = 0; i < window.__aresLinks.length; i++) {
      const entry = window.__aresLinks[i];
      const [k1, k2, kind = 'corridor'] = Array.isArray(entry) ? entry : [entry.from, entry.to, entry.kind];
      if (kind !== 'corridor') continue;
      const p1 = window.__aresPos[k1];
      const p2 = window.__aresPos[k2];
      if (!p1 || !p2) continue;

      if (k1 !== movedKey && k2 !== movedKey) {
        // Case 1: Dragged module overlaps an unrelated L-shaped corridor
        if (distToCorridorLShape(px, pz, p1, p2) < 1.85) {
          return i;
        }
      } else {
        // Case 2: L-shaped corridor connected to dragged module now passes through another module
        for (const [otherKey, op] of Object.entries(window.__aresPos)) {
          if (otherKey === k1 || otherKey === k2 || !op) continue;
          if (distToCorridorLShape(op.x, op.z, p1, p2) < 1.85) {
            return i;
          }
        }
      }
    }
    return -1;
  };

  const up = () => {
    if (drag) {
      const movedObj = drag;
      const movedKey = movedObj.userData?.posKey;
      const revertPos = window.__aresDragStartPos ? window.__aresDragStartPos.clone() : (lastValidPos ? lastValidPos.clone() : null);

      const hitLinkIdx = movedKey ? findHitCorridorLinkIndex(movedObj, movedKey) : -1;
      if ((checkCollision(movedObj) || hitLinkIdx >= 0) && revertPos) {
        movedObj.position.copy(revertPos);
        if (movedKey) {
          window.__aresPos = window.__aresPos || {};
          window.__aresPos[movedKey] = {
            x: revertPos.x,
            z: revertPos.z,
            ry: movedObj.rotation.y
          };
          refreshAllLinks();
        }
        tintObject(movedObj, false);
        updateInspector(movedObj);
        drag = null;
        if (controls) controls.enabled = true;
        return;
      }

      if (movedKey) {
        window.__aresPos = window.__aresPos || {};
        window.__aresPos[movedKey] = {
          x: movedObj.position.x,
          z: movedObj.position.z,
          ry: movedObj.rotation.y
        };
        refreshAllLinks();
        drag = null;
        if (controls) controls.enabled = true;
        return;
      }
    }
    drag = null;
    if (controls) controls.enabled = true;
  };
  renderer.domElement.addEventListener('pointerdown', down);
  renderer.domElement.addEventListener('pointermove', move);
  renderer.domElement.addEventListener('pointerup', up);

  // ====== Right-click context menu (Удалить + Инфо) ======
  let ctxMenu = container.querySelector('#habitat-ctx-menu');
  if (!ctxMenu) {
    ctxMenu = document.createElement('div');
    ctxMenu.id = 'habitat-ctx-menu';
    ctxMenu.style.cssText = 'display:none;position:fixed;z-index:10050;min-width:155px;background:rgba(10,16,23,0.96);backdrop-filter:blur(10px);border:1px solid #2d5a48;border-radius:9px;padding:5px;box-shadow:0 12px 32px rgba(0,0,0,0.6);flex-direction:column;gap:3px;';
    container.appendChild(ctxMenu);
  }
  let infoModal = container.querySelector('#habitat-info-modal');
  if (!infoModal) {
    infoModal = document.createElement('div');
    infoModal.id = 'habitat-info-modal';
    infoModal.style.cssText = 'display:none;position:fixed;inset:0;z-index:10060;background:rgba(4,8,14,0.8);backdrop-filter:blur(8px);align-items:center;justify-content:center;padding:16px;';
    container.appendChild(infoModal);
  }
  const MODULE_DETAILS = {
    living: { title: 'Жилой модуль (Habitation)', cap: 'до 6 человек', power: '14–18 кВт', volume: '~180 м³', desc: 'Герметичный купол для проживания экипажа: спальные каюты, кухня-столовая, санузел, зона отдыха, система очистки воздуха и климат-контроля.' },
    research: { title: 'Научная лаборатория (Research Lab)', cap: '3–4 исследователя', power: '10–16 кВт', volume: '~120 м³', desc: 'Анализ марсианского грунта и геологических образцов, поиск воды и ресурсов, хранение проб и работа с научными приборами.' },
    storage: { title: 'Склад и техобслуживание (Storage)', cap: 'до 15 т грузов', power: '4–6 кВт', volume: '~140 м³', desc: 'Хранение запасных деталей, инструментов, запасов еды, материалов для ремонта и резервных элементов жизнеобеспечения.' },
    corridor: { title: 'Соединительный коридор (Corridor)', cap: 'герметичный переход', power: '1–2 кВт', volume: '~25 м³', desc: 'Соединяет два модуля в единый герметичный контур, позволяет экипажу переходить между отсеками без скафандра.' },
  };
  const hideCtx = () => { if (ctxMenu) ctxMenu.style.display = 'none'; };
  window.addEventListener('click', hideCtx);

  renderer.domElement.addEventListener('contextmenu', e => {
    const g = pick(e);
    if (!g || !g.userData?.type) { hideCtx(); return; }
    e.preventDefault();
    selected = g;
    updateInspector(selected);
    const EXTRA_LOOKUP = Object.fromEntries(EXTRA_SECTIONS.flatMap(s => s.items.map(it => [it.id, it])));
    const exItem = EXTRA_LOOKUP[g.userData.type];
    const info = MODULE_DETAILS[g.userData.type] || (exItem ? { title: exItem.name, cap: 'Спец. модуль', power: 'расчётная', volume: 'модульный', desc: exItem.desc } : { title: g.userData.type, cap: '—', power: '—', volume: '—', desc: '' });
    ctxMenu.style.cssText = `display:flex;position:fixed;z-index:10050;left:${e.clientX}px;top:${e.clientY}px;background:rgba(10,16,23,0.96);backdrop-filter:blur(10px);border:1px solid #2d5a48;border-radius:8px;padding:3px;box-shadow:0 10px 28px rgba(0,0,0,0.6);flex-direction:row;align-items:center;gap:3px;`;
    ctxMenu.innerHTML = `
      <button type="button" id="ctx-del" title="Удалить" aria-label="Удалить" style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:none;border-radius:6px;background:rgba(255,59,92,0.16);color:#ff4d6d;font-size:14px;font-weight:700;cursor:pointer">✕</button>
      <button type="button" id="ctx-info" title="Инфо" style="height:28px;padding:0 10px;display:flex;align-items:center;justify-content:center;border:none;border-radius:6px;background:rgba(67,185,145,0.14);color:#e6f4ee;font-size:12px;font-weight:600;cursor:pointer">Инфо</button>
    `;
    ctxMenu.querySelector('#ctx-info').onclick = ev => {
      ev.stopPropagation();
      hideCtx();
      const deg = Math.round(((g.rotation.y * 180) / Math.PI) % 360);
      infoModal.innerHTML = `
        <div class="card" style="width:100%;max-width:420px;border-color:#2d5a48;box-shadow:0 24px 60px rgba(0,0,0,0.7)">
          <div class="card-head">
            <div><div class="card-title">${info.title}</div><div class="card-sub">Параметры и назначение модуля</div></div>
            <button type="button" class="button button-quiet" id="info-close" style="padding:4px 9px">✕</button>
          </div>
          <p style="font-size:13px;color:#b8d4c8;line-height:1.5;margin:0 0 12px">${info.desc}</p>
          <div class="status-row"><strong>Вместимость</strong><span>${info.cap}</span></div>
          <div class="status-row"><strong>Потребление</strong><span>${info.power}</span></div>
          <div class="status-row"><strong>Объём</strong><span>${info.volume}</span></div>
          <div class="status-row"><strong>Координаты</strong><span>X: ${g.position.x.toFixed(1)} м · Z: ${g.position.z.toFixed(1)} м</span></div>
          <div class="status-row"><strong>Поворот</strong><span>${deg}°</span></div>
        </div>
      `;
      infoModal.style.display = 'flex';
      infoModal.querySelector('#info-close').onclick = () => { infoModal.style.display = 'none'; };
      infoModal.onclick = ev2 => { if (ev2.target === infoModal) infoModal.style.display = 'none'; };
    };
    ctxMenu.querySelector('#ctx-del').onclick = ev => {
      ev.stopPropagation();
      hideCtx();
      pushUndo();
      const id = g.userData.type;
      if (g.userData.isExtra && Array.isArray(window.__aresExtras)) {
        window.__aresExtras = window.__aresExtras.filter(x => x.key !== g.userData.posKey);
      } else {
        if (id === 'corridor' && typeof g.userData.linkIndex === 'number' && Array.isArray(window.__aresLinks)) {
          window.__aresLinks.splice(g.userData.linkIndex, 1);
        }
        update(`habitat.modules.${id}`, Math.max(0, (state.habitat.modules[id] || 0) - 1));
      }
      if (g.userData.posKey && window.__aresPos) delete window.__aresPos[g.userData.posKey];
      buildScene(container, sim);
    };
  });

  // View preset buttons & keyboard shortcuts (1/3/7/0/R + Ctrl+Z/Ctrl+Y/Ctrl+D/Del + Esc)
  const vt = container.querySelector('#view-top');
  const vf = container.querySelector('#view-front');
  const vi = container.querySelector('#view-iso');
  if (vt) vt.onclick = () => setView(0, 42, 0.01);
  if (vf) vf.onclick = () => setView(0, 6, 36);
  if (vi) vi.onclick = () => setView(22, 20, 27);

  keyHandler = e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' && window.__aresCorridorMode) {
      window.__aresCorridorMode = false;
      window.__aresCorridorFirst = null;
      const pill = container.querySelector('#corridor-mode-pill');
      if (pill) pill.style.display = 'none';
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && window.__aresHistory.undo.length) {
      e.preventDefault();
      window.__aresHistory.redo.push({ ...state.habitat.modules });
      applySnapshot(window.__aresHistory.undo.pop());
      return;
    }
    if (mod && e.key.toLowerCase() === 'y' && window.__aresHistory.redo.length) {
      e.preventDefault();
      window.__aresHistory.undo.push({ ...state.habitat.modules });
      applySnapshot(window.__aresHistory.redo.pop());
      return;
    }
    if (mod && e.key.toLowerCase() === 'd' && selected) {
      e.preventDefault();
      pushUndo();
      const id = selected.userData.type;
      update(`habitat.modules.${id}`, (state.habitat.modules[id] || 0) + 1);
      renderHabitat(container.closest('#view'));
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
      e.preventDefault();
      pushUndo();
      const id = selected.userData.type;
      if (selected.userData.isExtra && Array.isArray(window.__aresExtras)) {
        window.__aresExtras = window.__aresExtras.filter(x => x.key !== selected.userData.posKey);
      } else {
        if (id === 'corridor' && typeof selected.userData.linkIndex === 'number' && Array.isArray(window.__aresLinks)) {
          window.__aresLinks.splice(selected.userData.linkIndex, 1);
        }
        update(`habitat.modules.${id}`, Math.max(0, (state.habitat.modules[id] || 0) - 1));
      }
      if (selected.userData.posKey && window.__aresPos) delete window.__aresPos[selected.userData.posKey];
      selected = null;
      updateInspector(null);
      buildScene(container, sim);
      return;
    }
    if (e.key === '1') setView(0, 6, 36);
    if (e.key === '3') setView(36, 6, 0);
    if (e.key === '7') setView(0, 42, 0.01);
    if (e.key === '0') setView(22, 20, 27);
    if ((e.code === 'KeyR' || e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && selected) {
      selected.rotation.y += Math.PI / 2;
      updateInspector(selected);
    }
  };
  window.addEventListener('keydown', keyHandler);

  const rotate = container.querySelector('#rotate-selected');
  const remove = container.querySelector('#remove-selected');
  if (rotate) rotate.onclick = () => { if (selected) { selected.rotation.y += Math.PI / 2; updateInspector(selected); } };
  if (remove) {
    remove.onclick = () => {
      if (!selected) return;
      pushUndo();
      const id = selected.userData.type;
      update(`habitat.modules.${id}`, Math.max(0, state.habitat.modules[id] - 1));
      renderHabitat(container.closest('#view'));
    };
  }

  let active = true;
  const clock = new T.Clock();
  const proj = new T.Vector3();

  const animate = () => {
    if (!active) return;
    frame = requestAnimationFrame(animate);
    const dt = clock.getDelta();
    const t = clock.getElapsedTime();

    controls?.update();

    if (radarDish) radarDish.rotation.y = t * 0.9;
    const ra = t * 0.22;
    rover.position.set(Math.cos(ra) * 11.2, 0, Math.sin(ra) * 11.2);
    rover.rotation.y = -ra + Math.PI / 2;

    const targetFogDensity = sim.dust ? 0.044 : 0.0085;
    scene.fog.density += (targetFogDensity - scene.fog.density) * 0.06;
    scene.fog.color.lerp(sim.dust ? new T.Color(0x632813) : new T.Color(0x0a1117), 0.06);
    scene.background.lerp(sim.dust ? new T.Color(0x3a190d) : new T.Color(0x0a1117), 0.06);
    dustMat.opacity += ((sim.dust ? 0.85 : 0.0) - dustMat.opacity) * 0.08;
    if (dustMat.opacity > 0.01) {
      const dp = dustGeo.attributes.position;
      for (let i = 0; i < dustCount; i++) {
        let x = dp.getX(i) + dt * 28;
        if (x > 35) x = -35;
        dp.setX(i, x);
      }
      dp.needsUpdate = true;
    }

    const weakShield = sim.flare && state.habitat.shieldingM < 2.2;
    const targetFlare = weakShield ? 2.4 + Math.sin(t * 11) * 1.1 : sim.flare ? 1.0 : 0;
    flareLight.intensity += (targetFlare - flareLight.intensity) * 0.12;
    shieldDome.rotation.y = -t * 0.05;
    shieldDomeMat.color.setHex(weakShield ? 0xff3b5c : 0x55e0ac);
    shieldDomeMat.opacity = weakShield
      ? 0.14 + Math.sin(t * 9) * 0.07
      : sim.flare
        ? 0.09
        : 0.04 + Math.sin(t * 2) * 0.015;

    statusRings.forEach(item => {
      if (weakShield && item.type === 'living') {
        item.mat.color.setHex(Math.sin(t * 10) > 0 ? 0xff3b5c : 0x440011);
      } else {
        item.mat.color.setHex(item.baseColor);
      }
    });

    const w = container.clientWidth;
    const h = container.clientHeight;
    markers.forEach(m => {
      const visible = (m.kind === 'rad' && weakShield) || (m.kind === 'dust' && sim.dust);
      if (!visible) {
        m.el.style.display = 'none';
        return;
      }
      proj.copy(m.pos).project(camera);
      if (proj.z > 1) {
        m.el.style.display = 'none';
      } else {
        m.el.style.display = 'flex';
        m.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        m.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
    });

    renderer.render(scene, camera);
  };
  animate();

  cleanup = () => {
    active = false;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    controls?.dispose();
    renderer?.dispose();
    renderer?.domElement.remove();
    if (keyHandler) window.removeEventListener('keydown', keyHandler);
    if (markersLayer) markersLayer.innerHTML = '';
    container.querySelectorAll('.toolbar button').forEach(b => (b.onclick = null));
  };
}
