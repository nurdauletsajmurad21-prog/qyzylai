// QYZYL AI-наставник — плавающий Сократический STEM-тьютор на базе Gemini API (через FastAPI)
// с автоматическим захватом контекста 3D-базы и умным оффлайн-разбором по evaluateBase().
import { state, subscribe } from './state.js';
import { readSavedBase } from './base-store.js';
import { evaluateBase } from './models.js';
import { tutorChatRemote } from './api.js';
import { getLanguage } from './i18n.js';

const TUTOR_UI = {
  ru: {
    fabTitle: 'Открыть QYZYL AI',
    title: 'QYZYL AI',
    live: 'Gemini Live',
    offline: 'Offline',
    thinking: 'Думаю…',
    placeholder: 'Спроси у QYZYL AI...',
    clearTitle: 'Новый чат',
    closeTitle: 'Закрыть (Esc)',
    sendLabel: 'Отправить',
    noBaseChip: 'База не собрана',
    emptyTitle: 'Чем помочь по твоей базе?',
    quick: [
      { icon: 'base', text: 'Разбери мою текущую базу' },
      { icon: 'boost', text: 'Что улучшить в первую очередь?' },
      { icon: 'physics', text: 'Объясни физику этого сценария' }
    ]
  },
  kk: {
    fabTitle: 'QYZYL AI ашу',
    title: 'QYZYL AI',
    live: 'Gemini Live',
    offline: 'Offline',
    thinking: 'Ойланудамын…',
    placeholder: 'QYZYL AI-дан сұра...',
    clearTitle: 'Жаңа чат',
    closeTitle: 'Жабу (Esc)',
    sendLabel: 'Жіберу',
    noBaseChip: 'База салынбаған',
    emptyTitle: 'Базаң бойынша не көмек керек?',
    quick: [
      { icon: 'base', text: 'Қазіргі базамды талдап бер' },
      { icon: 'boost', text: 'Бірінші кезекте нені жақсарту керек?' },
      { icon: 'physics', text: 'Осы сценарийдің физикасын түсіндір' }
    ]
  },
  en: {
    fabTitle: 'Open QYZYL AI',
    title: 'QYZYL AI',
    live: 'Gemini Live',
    offline: 'Offline',
    thinking: 'Thinking…',
    placeholder: 'Ask QYZYL AI...',
    clearTitle: 'New chat',
    closeTitle: 'Close (Esc)',
    sendLabel: 'Send',
    noBaseChip: 'No base built yet',
    emptyTitle: 'How can I help with your base?',
    quick: [
      { icon: 'base', text: 'Analyze my current base' },
      { icon: 'boost', text: 'What should I improve first?' },
      { icon: 'physics', text: 'Explain the physics of this scenario' }
    ]
  }
};

const STAR_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2c.5 5.1 4.7 9.3 9.8 9.8-5.1.5-9.3 4.7-9.8 9.8-.5-5.1-4.7-9.3-9.8-9.8 5.1-.5 9.3-4.7 9.8-9.8z"/></svg>`;

const STARTER_ICONS = {
  base: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7"/><path d="M6 9.5V19a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V9.5"/><path d="M10 20.5v-5a2 2 0 0 1 4 0v5"/></svg>`,
  boost: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10.5H13l0-8.5z"/></svg>`,
  physics: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2.2"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(30 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-30 12 12)"/></svg>`
};

const NEW_CHAT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`;
const CLOSE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
const SEND_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>`;

const PRESET_SITES = {
  jezero: { name: 'Jezero Crater', elevationM: -2600 },
  olympus: { name: 'Olympus Mons', elevationM: 21290 },
  valles: { name: 'Valles Marineris', elevationM: -9000 },
  gale: { name: 'Gale Crater', elevationM: -4500 }
};

function detectPresetId(site) {
  if (!site) return null;
  if (site.isCustom === true) return null;
  if (site.presetKey && site.presetKey in PRESET_SITES) return site.presetKey;
  const n = String(site.name || '').trim().toLowerCase();
  if (n === 'jezero crater' || n === 'jezero') return 'jezero';
  if (n === 'olympus mons' || n === 'olympus') return 'olympus';
  if (n === 'valles marineris' || n === 'valles') return 'valles';
  if (n === 'gale crater' || n === 'gale') return 'gale';
  return null;
}

function formatSiteCoords(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const normLon = ((lon % 360) + 360) % 360;
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${normLon.toFixed(1)}° E`;
}

function formatElevShort(elevM, lang = 'ru') {
  if (!Number.isFinite(elevM)) return '';
  const sign = elevM > 0 ? '+' : '';
  const unit = lang === 'en' ? 'm' : 'м';
  return `${sign}${Math.round(elevM)} ${unit}`;
}

function resolveCurrentSite(lang = 'ru') {
  let savedSite = null;
  try {
    const raw = JSON.parse(localStorage.getItem('aresplan-project-v2') || 'null');
    if (raw?.site) savedSite = raw.site;
  } catch {}
  const src = { ...(savedSite || {}), ...(state.site || {}) };
  const lat = Number.isFinite(Number(src.latitude)) ? Number(src.latitude) : null;
  const lon = Number.isFinite(Number(src.longitude)) ? Number(src.longitude) : null;
  const presetId = detectPresetId(src);
  const isCustom = !presetId;
  const coordsLabel = (lat != null && lon != null) ? formatSiteCoords(lat, lon) : '';
  const elevM = Number.isFinite(Number(src.elevationM))
    ? Math.round(Number(src.elevationM))
    : (presetId ? PRESET_SITES[presetId].elevationM : null);

  let displayName = String(src.name || '').trim();
  if (presetId) {
    displayName = PRESET_SITES[presetId].name;
  } else if (!displayName || displayName.toLowerCase() === 'точка на карте' || displayName.toLowerCase() === 'untitled site') {
    displayName = coordsLabel ? `Произвольная точка (${coordsLabel})` : 'Произвольная точка на Марсе';
  }

  const elevStr = formatElevShort(elevM, lang);
  let headerLabel;
  if (isCustom) {
    const isGenericCustom = /^произвольная точка\s*\(/i.test(displayName) || /^custom point\s*\(/i.test(displayName);
    const baseHeader = isGenericCustom && coordsLabel
      ? coordsLabel
      : (coordsLabel && !displayName.includes('°') ? `${displayName} (${coordsLabel})` : displayName);
    headerLabel = elevStr ? `${baseHeader} · ${elevStr}` : baseHeader;
  } else {
    headerLabel = elevStr ? `${displayName} · ${elevStr}` : displayName;
  }

  return {
    siteId: presetId || 'custom',
    presetId,
    isCustom,
    name: displayName,
    latitude: lat,
    longitude: lon,
    coordsLabel,
    elevationM: elevM,
    elevationSource: src.elevationSource || (presetId ? 'NASA MOLA' : null),
    slopeDeg: Number.isFinite(Number(src.slopeDeg)) ? Number(src.slopeDeg) : null,
    slopeLabel: src.slopeLabel || null,
    ice: src.ice || null,
    geology: src.geology || null,
    solarW: Number.isFinite(Number(src.solarW)) ? Number(src.solarW) : null,
    radiationMSvYear: Number.isFinite(Number(src.radiationMSvYear)) ? Number(src.radiationMSvYear) : null,
    headerLabel
  };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Безопасное форматирование Markdown-минимума (**жирный**, `код`, списки `- `, переносы строк). */
export function renderTutorMarkdown(raw) {
  const safe = esc(raw || '');
  const lines = safe.split(/\r?\n/);
  const out = [];
  let inList = false;

  const inline = (txt) => txt
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^[-•*]\s+/.test(trimmed)) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(trimmed.replace(/^[-•*]\s+/, ''))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      if (trimmed) out.push(`<p>${inline(trimmed)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

function readActiveMissionInfo() {
  try {
    const d = JSON.parse(localStorage.getItem('qyzyl-academy-v1') || 'null');
    if (!d?.activeMission) return null;
    const map = {
      outpost: { code: 'M-01', title: 'Первый форпост', goal: 'пылевая буря 24 ч, масса ≤ 50 т, экипаж 6' },
      flare: { code: 'M-02', title: 'Солнечная вспышка', goal: 'доза ≤ 1.0 мЗв, убежища на 12 чел., масса ≤ 80 т' },
      ice: { code: 'M-03', title: 'Вода из льда', goal: 'буровая ISRU + оранжерея + санитарный блок, масса ≤ 90 т' },
      night: { code: 'M-04', title: 'Трое суток без Солнца', goal: 'Олимп, отказ сети 72 ч, реактор, доза ≤ 1.5 мЗв, масса ≤ 110 т' },
      budget: { code: 'M-05', title: 'Бюджетная миссия', goal: 'мороз 24 ч, масса ≤ 30 т, выживаемость ≥ 90%' }
    };
    return map[d.activeMission] || { code: d.activeMission };
  } catch {
    return null;
  }
}

export function buildTutorContext() {
  const base = readSavedBase();
  const counts = {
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
    drill: 0
  };
  (base?.extras || []).forEach(e => {
    if (e?.type && e.type in counts) counts[e.type] += 1;
  });

  const crew = Math.max(2, Number(state.habitat?.crew) || 6);
  const scenario = state.stress?.scenario || 'dust';
  const secondScenario = (typeof window !== 'undefined' && window.__stressSecondScenario && window.__stressSecondScenario !== scenario)
    ? window.__stressSecondScenario
    : '';
  const intensity = Math.max(0.1, Math.min(1, Number(state.stress?.intensity ?? 0.65)));
  const secondIntensity = (typeof window !== 'undefined' && window.__stressSecondIntensity != null)
    ? Math.max(0.1, Math.min(1, Number(window.__stressSecondIntensity)))
    : intensity;
  const durationH = Math.max(12, Math.min(168, Number(state.stress?.durationH) || 24));
  const lang = getLanguage();
  const siteInfo = resolveCurrentSite(lang);
  const customRadMSvDay = siteInfo.isCustom
    ? (siteInfo.radiationMSvYear != null
        ? +(siteInfo.radiationMSvYear / 365).toFixed(2)
        : (siteInfo.elevationM != null
            ? Math.max(0.45, Math.min(1.05, +(0.64 + (siteInfo.elevationM / 1000) * 0.012).toFixed(2)))
            : null))
    : null;

  const hasBase = Object.values(counts).reduce((s, v) => s + v, 0) > 0;
  const evaluation = hasBase
    ? evaluateBase(counts, {
        crew,
        scenario,
        secondScenario,
        intensity,
        secondIntensity,
        durationH,
        siteId: siteInfo.siteId,
        siteRadMSvDay: customRadMSvDay
      })
    : null;

  return {
    hasBase,
    modules: counts,
    evaluation: evaluation ? {
      massTonnes: evaluation.massTonnes,
      generationKW: evaluation.generationKW,
      loadKW: evaluation.loadKW,
      netKW: evaluation.netKW,
      totalBattKWh: evaluation.totalBattKWh,
      hoursToPowerLoss: evaluation.hoursToPowerLoss,
      radiationDoseMilliSv: evaluation.radiationDoseMilliSv,
      survivalScore: evaluation.survivalScore,
      capacities: evaluation.capacities
    } : null,
    site: {
      name: siteInfo.name,
      isCustom: siteInfo.isCustom,
      presetId: siteInfo.presetId,
      latitude: siteInfo.latitude,
      longitude: siteInfo.longitude,
      coordsLabel: siteInfo.coordsLabel,
      elevationM: siteInfo.elevationM,
      elevationSource: siteInfo.elevationSource,
      slopeDeg: siteInfo.slopeDeg,
      slopeLabel: siteInfo.slopeLabel,
      ice: siteInfo.ice,
      geology: siteInfo.geology,
      solarW: siteInfo.solarW,
      radiationMSvYear: siteInfo.radiationMSvYear
    },
    siteName: siteInfo.name,
    siteHeaderLabel: siteInfo.headerLabel,
    siteId: siteInfo.siteId,
    crew,
    scenario,
    secondScenario,
    intensity,
    secondIntensity,
    durationH,
    activeMission: readActiveMissionInfo()
  };
}

/** Локальный оффлайн-разбор (если бэкенд не запущен или нет GEMINI_API_KEY). */
export function buildLocalOfflineReply(message, ctx, lang = 'ru') {
  const qLower = String(message || '').toLowerCase();
  const ev = ctx.evaluation;
  const m = ctx.modules || {};

  if (!ctx.hasBase || !ev) {
    if (lang === 'kk') {
      return `3D-конструкторда әлі база жоқ. Алдымен **Тұрғын модуль**, энергия көзі және су жүйесін орнатыңыз.\n\n**Сұрақ:** **${ctx.crew}** адамға кемінде неше тұрғын модуль керек (1 модуль = 6 орын)?`;
    }
    if (lang === 'en') {
      return `You have not built a 3D base yet. Open **Habitat Designer**, place a living dome, a power source, and a water module, then ask me again.\n\n**Question:** For a crew of **${ctx.crew}**, how many living modules (6 seats each) do you need at minimum?`;
    }
    return `В 3D-конструкторе пока нет собранной базы. Поставь жилой модуль, источник энергии и систему воды — тогда я разберу точные цифры.\n\n**Вопрос наставника:** Сколько минимум жилых модулей нужно экипажу из **${ctx.crew} чел.** (1 модуль = 6 мест)?`;
  }

  const sc = ctx.scenario;
  const sc2 = ctx.secondScenario;
  const has = s => sc === s || sc2 === s;
  const siteObj = typeof ctx.site === 'object' && ctx.site ? ctx.site : { name: String(ctx.site || '') };
  const siteElevStr = formatElevShort(siteObj.elevationM, lang);
  const siteLabel = ctx.siteHeaderLabel || (siteElevStr ? `${siteObj.name} (${siteElevStr})` : siteObj.name);

  // Специальный ответ про физику сценария
  if (/(физик|physics|формул|сценари)/.test(qLower)) {
    if (lang === 'en') {
      return [
        `In **${siteLabel}** (**${ctx.durationH} h**, intensity **${Math.round(ctx.intensity * 100)}%**):`,
        `- **Energy:** solar output drops in dust as \`max(0.15, 1 − 0.8·I)\`; battery lasts \`t = E / |ΔP|\` (**${ev.totalBattKWh} kWh**).`,
        `- **Radiation:** each shelter cuts dose by \`×0.4\` — your current dose is **${ev.radiationDoseMilliSv} mSv**.`,
        '',
        `**Question:** At **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} kW** net balance, which factor limits your base most right now?`
      ].join('\n');
    }
    if (lang === 'kk') {
      return [
        `**${siteLabel}** аймағында (**${ctx.durationH} сағ**, қарқындылық **${Math.round(ctx.intensity * 100)}%**):`,
        `- **Энергия:** шаңда күн панельдері \`max(0.15, 1 − 0.8·I)\` заңымен әлсірейді, ал батарея автономиясы \`t = E / |ΔP|\` (**${ev.totalBattKWh} кВт·сағ**).`,
        `- **Радиация:** әр пана дозаны \`×0.4\` есе азайтады — қазір **${ev.radiationDoseMilliSv} мЗв**.`,
        '',
        `**Сұрақ:** Қазіргі **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт** теңгерімде базаңа ең көп қауіп төндіретін фактор қайсы?`
      ].join('\n');
    }
    return [
      `Физика для **${siteLabel}** (**${ctx.durationH} ч**, интенсивность **${Math.round(ctx.intensity * 100)}%**):`,
      `- **Энергия:** пыль гасит солнечные поля по \`max(0.15; 1 − 0.8·I)\`, а при дефиците батареи держат \`t = E / |ΔP|\` (**${ev.totalBattKWh} кВт·ч**).`,
      `- **Радиация:** каждое убежище умножает дозу на \`0.4\` — сейчас у тебя **${ev.radiationDoseMilliSv} мЗв**.`,
      `- **Масса (Циолковский):** текущая масса **${ev.massTonnes} т** напрямую влияет на запас топлива ракеты.`,
      '',
      `**Вопрос наставника:** Глядя на баланс **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт** и дозу **${ev.radiationDoseMilliSv} мЗв**, какая формула сейчас ограничивает твою базу сильнее всего?`
    ].join('\n');
  }

  // Специальный ответ про снижение массы
  if (/(масс|mass|легч|азайт)/.test(qLower)) {
    const heaviest = [
      ['Жилые модули', m.living * 14],
      ['Убежища', m.shelter * 9],
      ['Оранжереи', m.greenhouse * 7.5],
      ['Реакторы', m.kilopower * 4.8],
      ['Батареи', m.battery * 3.2],
      ['Солнечные поля', m.solar_field * 2.5]
    ].sort((a, b) => b[1] - a[1])[0];
    if (lang === 'en') {
      return `Your base weighs **${ev.massTonnes} t** (survival **${ev.survivalScore}%**). By Tsiolkovsky's rocket equation, every extra tonne multiplies launch fuel.\n- Try keeping living domes at the exact minimum (**${Math.ceil(ctx.crew / 6)}** for ${ctx.crew} crew) and check if **${ev.netKW >= 0 ? 'excess power' : 'heavy modules'}** can be trimmed.\n\n**Question:** Which module adds the most tonnes right now without being strictly required by the scenario?`;
    }
    if (lang === 'kk') {
      return `Базаның салмағы — **${ev.massTonnes} т** (төзімділік **${ev.survivalScore}%**). Циолковский формуласы бойынша әр артық тонна отын шығынын еселейді.\n- Тұрғын модульдер санын дәл минимумда (**${Math.ceil(ctx.crew / 6)}**) ұстап, артық қуат не модульдерді тексер.\n\n**Сұрақ:** Қауіпсіздікті 90%-дан түсірмей қай ауыр модульді алып тастауға немесе жеңілірек түріне ауыстыруға болады?`;
    }
    return `Сейчас база весит **${ev.massTonnes} т** (выживаемость **${ev.survivalScore}%**), а самый тяжёлый вклад дают **${heaviest[0]} (${heaviest[1]} т)**.\n- По формуле Циолковского каждый лишний килограмм резко увеличивает массу топлива. Для **${ctx.crew} чел.** минимум жилых модулей — **${Math.ceil(ctx.crew / 6)}**.\n\n**Вопрос наставника:** Есть ли у тебя избыток мощности (**${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт**) или дублирующие модули, которые можно убрать без падения выживаемости ниже 90%?`;
  }

  // Общий разбор текущей базы
  const issues = [];
  if (ctx.crew > m.living * 6) {
    issues.push(lang === 'en'
      ? `- **Living deficit:** **${m.living * 6}/${ctx.crew}** seats.`
      : lang === 'kk'
        ? `- **Тұрғын орын жетпейді:** **${m.living * 6}/${ctx.crew}** орын.`
        : `- **Нехватка жилых мест:** **${m.living * 6}/${ctx.crew}** мест (1 модуль = 6 чел.).`);
  }
  if (ev.netKW < 0) {
    issues.push(lang === 'en'
      ? `- **Power deficit:** **${ev.netKW} kW** (battery lasts **${ev.hoursToPowerLoss} h** of ${ctx.durationH} h).`
      : lang === 'kk'
        ? `- **Қуат тапшылығы:** **${ev.netKW} кВт** (батарея **${ev.hoursToPowerLoss} сағ** жетеді).`
        : `- **Дефицит энергии:** **${ev.netKW} кВт** (выработка **${ev.generationKW}** против нагрузки **${ev.loadKW} кВт**, батарей хватит на **${ev.hoursToPowerLoss} ч**).`);
  }
  if (has('radiation') && (m.shelter === 0 || m.shelter * 6 < ctx.crew || ev.radiationDoseMilliSv > 1.0)) {
    issues.push(lang === 'en'
      ? `- **Radiation risk:** dose **${ev.radiationDoseMilliSv} mSv**, shelter seats **${m.shelter * 6}/${ctx.crew}**.`
      : lang === 'kk'
        ? `- **Радиация қаупі:** доза **${ev.radiationDoseMilliSv} мЗв**, пана орындары **${m.shelter * 6}/${ctx.crew}**.`
        : `- **Риск радиации:** доза **${ev.radiationDoseMilliSv} мЗв**, мест в убежищах **${m.shelter * 6}/${ctx.crew}** (каждое убежище снижает дозу в 2.5 раза).`);
  }
  if (has('dust') && m.kilopower === 0) {
    issues.push(lang === 'en'
      ? `- **Dust storm risk:** no nuclear reactor independent of sunlight.`
      : lang === 'kk'
        ? `- **Шаңды дауыл қаупі:** күнге тәуелсіз ядролық реактор жоқ.`
        : `- **Уязвимость в бурю:** солнечные поля проседают в пыли, а независимого ядерного реактора нет.`);
  }
  if (m.sanitation === 0 && m.greenhouse === 0 && m.drill === 0) {
    issues.push(lang === 'en'
      ? `- **No water system:** add sanitation, greenhouse, or ISRU drill.`
      : lang === 'kk'
        ? `- **Су жүйесі жоқ:** санитарлық блок, жылыжай немесе бұрғылау қондырғысын қос.`
        : `- **Нет системы воды:** базе нужен санитарный блок, оранжерея или буровая ISRU.`);
  }

  if (lang === 'en') {
    const head = `Base at **${siteLabel}** (**${ctx.crew} crew**): mass **${ev.massTonnes} t**, survival **${ev.survivalScore}%**, power **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} kW**, dose **${ev.radiationDoseMilliSv} mSv**.`;
    const body = issues.length ? issues.join('\n') : '- All key systems are balanced and safe for this scenario.';
    const q = issues.length ? 'Which single module change fixes the biggest bottleneck above with the least mass?' : 'Can you optimize mass further while keeping survival above 90%?';
    return `${head}\n${body}\n\n**Think:** ${q}`;
  }
  if (lang === 'kk') {
    const head = `**${siteLabel}** базасы (**${ctx.crew} адам**): масса **${ev.massTonnes} т**, төзімділік **${ev.survivalScore}%**, баланс **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт**, доза **${ev.radiationDoseMilliSv} мЗв**.`;
    const body = issues.length ? issues.join('\n') : '- Барлық негізгі жүйелер қалыпты және қауіпсіз.';
    const q = issues.length ? 'Ең маңызды әлсіз тұсты ең аз массамен қай модуль түзетеді?' : 'Төзімділікті 90%-дан түсірмей массаны азайта аласың ба?';
    return `${head}\n${body}\n\n**Ойланып көр:** ${q}`;
  }
  const head = `Твоя база в точке **${siteLabel}** (**${ctx.crew} чел.**): масса **${ev.massTonnes} т**, выживаемость **${ev.survivalScore}%**, энергобаланс **${ev.netKW >= 0 ? '+' : ''}${ev.netKW} кВт**, доза **${ev.radiationDoseMilliSv} мЗв**.`;
  const body = issues.length ? issues.join('\n') : '- Все ключевые подсистемы в норме: энергии, мест и защиты достаточно.';
  const q = issues.length
    ? 'Какой один модуль решит главную проблему выше с минимальной прибавкой к массе?'
    : 'Как думаешь, можно ли уменьшить массу базы, сохранив выживаемость ≥ 90%?';
  return `${head}\n${body}\n\n**Вопрос наставника:** ${q}`;
}

let tutorMode = 'offline';
let isOpen = false;
let isLoading = false;
let messages = [];
let fabBtn = null;
let panelEl = null;
let hideTimer = null;

function ui() {
  const loc = getLanguage();
  return TUTOR_UI[loc] || TUTOR_UI.ru;
}

function autoResizeInput(el) {
  if (!el) return;
  el.style.height = 'auto';
  const maxH = 92; // ~4 строки
  const next = Math.min(el.scrollHeight, maxH);
  el.style.height = `${Math.max(22, next)}px`;
  el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
}

export function setTutorBackendStatus(health) {
  tutorMode = health && health.tutor_live ? 'live' : 'offline';
  updateModeBadge();
}

function updateModeBadge() {
  if (!panelEl) return;
  const dot = panelEl.querySelector('#qt-mode-dot');
  if (!dot) return;
  const t = ui();
  const isLive = tutorMode === 'live';
  const label = isLive ? t.live : t.offline;
  dot.className = `q-status-dot ${isLive ? 'is-online' : 'is-offline'}`;
  dot.title = label;
  dot.setAttribute('aria-label', label);
}

function updateContextBar() {
  if (!panelEl) return;
  const bar = panelEl.querySelector('#qt-ctx-bar');
  if (!bar) return;
  const ctx = buildTutorContext();
  const t = ui();
  const siteText = ctx.siteHeaderLabel || ctx.siteName || 'Mars';
  const missionTag = ctx.activeMission?.code ? ` · 🎓 ${ctx.activeMission.code}` : '';
  const text = (!ctx.hasBase || !ctx.evaluation)
    ? `📍 ${siteText} · ${t.noBaseChip}${missionTag}`
    : `📍 ${siteText} · 👥 ${ctx.crew} · ${ctx.evaluation.massTonnes} т · ${ctx.evaluation.netKW >= 0 ? '+' : ''}${ctx.evaluation.netKW} кВт · ${ctx.evaluation.survivalScore}%${missionTag}`;
  bar.textContent = text;
  bar.title = text;
}

function renderMessages() {
  if (!panelEl) return;
  const list = panelEl.querySelector('#qt-messages');
  if (!list) return;
  const t = ui();

  if (!messages.length && !isLoading) {
    list.classList.add('is-empty');
    list.innerHTML = `
      <div class="qt-empty">
        <div class="qt-empty-star" aria-hidden="true">${STAR_SVG}</div>
        <h3 class="qt-empty-title">${esc(t.emptyTitle)}</h3>
        <div class="qt-starter-list">
          ${t.quick.map(item => `
            <button type="button" class="qt-starter-item" data-qt-q="${esc(item.text)}">
              <span class="qt-starter-icon">${STARTER_ICONS[item.icon] || STAR_SVG}</span>
              <span class="qt-starter-text">${esc(item.text)}</span>
              <span class="qt-starter-arrow" aria-hidden="true">→</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
    list.querySelectorAll('[data-qt-q]').forEach(btn => {
      btn.onclick = () => sendQuestion(btn.dataset.qtQ);
    });
    return;
  }

  list.classList.remove('is-empty');
  list.innerHTML = messages.map(m => `
    <div class="qt-msg is-${m.role}">
      <div class="qt-bubble">${renderTutorMarkdown(m.text)}</div>
    </div>
  `).join('') + (isLoading ? `
    <div class="qt-msg is-assistant">
      <div class="qt-bubble qt-thinking"><span>${esc(t.thinking)}</span><i></i><i></i><i></i></div>
    </div>
  ` : '');
  list.scrollTop = list.scrollHeight;
}

async function sendQuestion(text) {
  const clean = String(text || '').trim();
  if (!clean || isLoading) return;

  const lang = getLanguage();
  const ctx = buildTutorContext();
  const historySnapshot = messages.slice(-8);

  messages.push({ role: 'user', text: clean });
  isLoading = true;
  updateContextBar();
  renderMessages();

  const input = panelEl?.querySelector('#qt-input');
  const sendBtn = panelEl?.querySelector('#qt-send');
  if (input) {
    input.value = '';
    autoResizeInput(input);
  }
  if (sendBtn) sendBtn.disabled = true;

  let reply = '';
  const remote = await tutorChatRemote({
    message: clean,
    history: historySnapshot,
    language: lang,
    context: ctx
  });

  if (remote && remote.reply) {
    reply = remote.reply;
    tutorMode = remote.mode === 'live' ? 'live' : 'offline';
    window.__syncGlobalApiDot?.(true);
    if (tutorMode === 'offline' && (remote.error_status || remote.error_detail)) {
      console.warn('[QYZYL Tutor] Offline fallback:', {
        status: remote.error_status ?? null,
        detail: remote.error_detail ?? null
      });
    }
  } else {
    tutorMode = 'offline';
    window.__syncGlobalApiDot?.(false);
    reply = buildLocalOfflineReply(clean, ctx, lang);
  }

  isLoading = false;
  messages.push({ role: 'assistant', text: reply });
  if (sendBtn) sendBtn.disabled = false;
  updateModeBadge();
  renderMessages();
}

export function refreshAiTutorLocale() {
  const t = ui();
  if (fabBtn) {
    fabBtn.title = t.fabTitle;
    fabBtn.setAttribute('aria-label', t.fabTitle);
  }
  if (!panelEl) return;
  const titleEl = panelEl.querySelector('.qt-title');
  const clearEl = panelEl.querySelector('#qt-clear');
  const closeEl = panelEl.querySelector('#qt-close');
  const inputEl = panelEl.querySelector('#qt-input');
  const sendEl = panelEl.querySelector('#qt-send');
  if (titleEl) titleEl.textContent = t.title;
  if (clearEl) {
    clearEl.title = t.clearTitle;
    clearEl.setAttribute('aria-label', t.clearTitle);
  }
  if (closeEl) {
    closeEl.title = t.closeTitle;
    closeEl.setAttribute('aria-label', t.closeTitle);
  }
  if (inputEl) inputEl.placeholder = t.placeholder;
  if (sendEl) sendEl.setAttribute('aria-label', t.sendLabel);
  updateModeBadge();
  updateContextBar();
  renderMessages();
}

export function initAiTutor() {
  if (typeof document === 'undefined' || document.getElementById('qyzyl-tutor-fab')) return;
  const t = ui();

  fabBtn = document.createElement('button');
  fabBtn.type = 'button';
  fabBtn.id = 'qyzyl-tutor-fab';
  fabBtn.className = 'qt-fab';
  fabBtn.title = t.fabTitle;
  fabBtn.setAttribute('aria-label', t.fabTitle);
  fabBtn.innerHTML = `<span class="qt-fab-star">${STAR_SVG}</span>`;

  panelEl = document.createElement('aside');
  panelEl.id = 'qyzyl-tutor-panel';
  panelEl.className = 'qt-panel';
  panelEl.setAttribute('aria-label', t.title);
  panelEl.hidden = true;
  panelEl.innerHTML = `
    <div class="qt-head">
      <div class="qt-head-left">
        <span class="qt-brand-star" aria-hidden="true">${STAR_SVG}</span>
        <span class="qt-title">${esc(t.title)}</span>
        <span class="q-status-dot is-offline" id="qt-mode-dot" title="${esc(t.offline)}" role="status" aria-label="${esc(t.offline)}"></span>
      </div>
      <div class="qt-head-right">
        <button type="button" class="qt-icon-btn" id="qt-clear" title="${esc(t.clearTitle)}" aria-label="${esc(t.clearTitle)}">${NEW_CHAT_SVG}</button>
        <button type="button" class="qt-icon-btn" id="qt-close" title="${esc(t.closeTitle)}" aria-label="${esc(t.closeTitle)}">${CLOSE_SVG}</button>
      </div>
    </div>
    <div class="qt-ctx-bar" id="qt-ctx-bar"></div>
    <div class="qt-messages" id="qt-messages" aria-live="polite"></div>
    <form class="qt-form" id="qt-form">
      <div class="qt-input-wrap">
        <textarea id="qt-input" rows="1" maxlength="1000" placeholder="${esc(t.placeholder)}"></textarea>
        <button type="submit" class="qt-send-btn" id="qt-send" aria-label="${esc(t.sendLabel)}">${SEND_SVG}</button>
      </div>
    </form>
  `;

  document.body.appendChild(fabBtn);
  document.body.appendChild(panelEl);

  const setOpen = (next) => {
    isOpen = next;
    clearTimeout(hideTimer);
    fabBtn.classList.toggle('is-open', isOpen);
    if (isOpen) {
      panelEl.hidden = false;
      updateContextBar();
      renderMessages();
      requestAnimationFrame(() => {
        panelEl.classList.add('is-visible');
        panelEl.querySelector('#qt-input')?.focus();
      });
    } else {
      panelEl.classList.remove('is-visible');
      hideTimer = setTimeout(() => {
        if (!isOpen) panelEl.hidden = true;
      }, 240);
    }
  };

  fabBtn.onclick = () => setOpen(true);
  panelEl.querySelector('#qt-close').onclick = () => setOpen(false);
  panelEl.querySelector('#qt-clear').onclick = () => {
    messages = [];
    renderMessages();
    panelEl.querySelector('#qt-input')?.focus();
  };

  const form = panelEl.querySelector('#qt-form');
  const input = panelEl.querySelector('#qt-input');
  form.onsubmit = (e) => {
    e.preventDefault();
    sendQuestion(input.value);
  };
  input.addEventListener('input', () => autoResizeInput(input));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendQuestion(input.value);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) setOpen(false);
  });

  subscribe((path) => {
    if (path.startsWith('site.') || path.startsWith('habitat.') || path.startsWith('stress.')) {
      updateContextBar();
    }
  });

  refreshAiTutorLocale();
}
