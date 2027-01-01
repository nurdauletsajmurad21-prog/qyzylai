import molaImgUrl from '@legacy-assets/megt90n000cb.img?url';
import type { Locale } from './i18n';

export const WMTS_BASE = 'https://trek.nasa.gov/tiles/Mars/EQ';
export const R_MARS_KM = 3389.5;
export const MOLA_MIN_M = -8200;
export const MOLA_MAX_M = 21200;

export type BasemapLayerId = 'viking' | 'mola';

export const BASEMAP_LAYERS: Record<
  BasemapLayerId,
  { id: string; name: string; attribution: string }
> = {
  viking: {
    id: 'Mars_Viking_MDIM21_ClrMosaic_global_232m',
    name: 'Viking Color Mosaic',
    attribution: 'NASA / JPL-Caltech / USGS · Viking MDIM 2.1',
  },
  mola: {
    id: 'Mars_MGS_MOLA_ClrShade_merge_global_463m',
    name: 'MOLA Elevation',
    attribution: 'NASA / JPL-Caltech / GSFC · MGS MOLA',
  },
};

export interface MarsPreset {
  modelKey: 'jezero' | 'olympus' | 'valles' | 'gale';
  name: string;
  lat: number;
  lon: number;
  zoom: number;
  elevationM: number;
}

export const MARS_PRESETS: MarsPreset[] = [
  { name: 'Jezero Crater', lat: 18.38, lon: 77.58, zoom: 4, modelKey: 'jezero', elevationM: -2600 },
  { name: 'Olympus Mons', lat: 18.65, lon: 226.2, zoom: 3, modelKey: 'olympus', elevationM: 21290 },
  { name: 'Valles Marineris', lat: -13.9, lon: 300.8, zoom: 3, modelKey: 'valles', elevationM: -9000 },
  { name: 'Gale Crater', lat: -5.4, lon: 137.8, zoom: 4, modelKey: 'gale', elevationM: -4500 },
];

const PRESET_NAMES_LOWER = new Set(MARS_PRESETS.map((p) => p.name.toLowerCase()));

export interface SuitabilityScores {
  slope: number;
  ice: number;
  elevation: number;
  solar: number;
  radiation: number;
}

export interface SiteReferenceData {
  elevation: string;
  elevationSource: string;
  slope: string;
  geology: string;
  geologySource: string;
  ice: string;
  solar: string;
  solarSource: string;
  verdictLevel: 'good' | 'warn' | 'bad';
  aiTip: string;
}

export const SITE_REFERENCE: Record<MarsPreset['modelKey'], SiteReferenceData> = {
  jezero: {
    elevation: '−2 600 м (ниже нулевого уровня Марса)',
    elevationSource: 'NASA Science / MOLA',
    slope: 'Ровное дно кратера; крутые уступы дельты',
    geology: 'Базальт, карбонаты и глинистые отложения дельты',
    geologySource: 'NASA Perseverance / JPL',
    ice: 'Низкое (следы древнего озера, гидратированные глины)',
    solar: '~590 Вт/м² пик (~0.62 мЗв/сут · ~226 мЗв/год)',
    solarSource: 'Mars orbital baseline / NASA RAD',
    verdictLevel: 'good',
    aiTip:
      'Отличный баланс: ровное дно удобно для посадки и модулей, много солнечной энергии и глин для производства стройматериалов. Минус — мало доступного водяного льда, воду придётся экономить или перерабатывать.',
  },
  olympus: {
    elevation: '+21 290 м (над нулевым уровнем Марса)',
    elevationSource: 'NASA MOLA / USGS',
    slope: 'Пологие склоны (~5°); обрывы до 9 км у подножия',
    geology: 'Базальтовые и мафические лавовые потоки (щитовой вулкан)',
    geologySource: 'ESA Mars Express / USGS',
    ice: 'Очень низкое (крайне сухой базальт)',
    solar: 'Высокий поток (~600 Вт/м²); повышенная радиация (~0.85 мЗв/сут)',
    solarSource: 'Altitude-adjusted Mars baseline',
    verdictLevel: 'bad',
    aiTip:
      'Сложное место для базы: из-за огромной высоты атмосфера слишком разрежена для парашютной посадки, повышена радиация и почти нет воды. Плюс — сильный солнечный поток и потенциальные лавовые трубки для укрытия.',
  },
  valles: {
    elevation: '−7 000 … −11 000 м (ниже плато)',
    elevationSource: 'NASA MOLA / HiRISE',
    slope: 'Экстремальные стены каньона; ровное дно долин',
    geology: 'Слоистые осадочные породы, базальт и оползневые отложения',
    geologySource: 'USGS / Mars Reconnaissance Orbiter',
    ice: 'Среднее (локальный лёд в тени склонов)',
    solar: 'Сокращённый световой день в глубоких каньонах (~0.54 мЗв/сут)',
    solarSource: 'Topographic shadowing estimate',
    verdictLevel: 'warn',
    aiTip:
      'Плотная атмосфера на дне упрощает посадку и лучше защищает от радиации, есть доступ к разным породам. Но высокие стены затеняют солнечные панели и есть риск оползней — нужен ядерный реактор.',
  },
  gale: {
    elevation: '−4 500 м (дно кратера ниже нулевого уровня)',
    elevationSource: 'NASA Curiosity / MOLA',
    slope: 'Гладкие равнины; возвышающаяся гора Шарп (~5.5 км)',
    geology: 'Аргиллиты, глины, сульфаты и базальтовый реголит',
    geologySource: 'NASA Curiosity / JPL',
    ice: 'Умеренное (гидратированные минералы и сульфаты)',
    solar: '~580 Вт/м² пик; ~0.64 мЗв/сут (~234 мЗв/год)',
    solarSource: 'Curiosity RAD / REMS',
    verdictLevel: 'good',
    aiTip:
      'Один из самых проверенных участков: хорошо изучен Curiosity, ровный рельеф и гидратированные грунты (можно извлекать воду). Минус — пылевые бури и отсутствие крупных открытых ледников рядом.',
  },
};

export const SUITABILITY_WEIGHTS = {
  slope: 0.25,
  ice: 0.25,
  elevation: 0.2,
  solar: 0.15,
  radiation: 0.15,
} as const;

const PRESET_SCORES: Record<MarsPreset['modelKey'], SuitabilityScores & { radiusDeg: number }> = {
  jezero: { slope: 85, ice: 35, elevation: 75, solar: 85, radiation: 65, radiusDeg: 8 },
  olympus: { slope: 45, ice: 10, elevation: 15, solar: 95, radiation: 25, radiusDeg: 10 },
  valles: { slope: 35, ice: 55, elevation: 95, solar: 40, radiation: 85, radiusDeg: 14 },
  gale: { slope: 80, ice: 55, elevation: 85, solar: 80, radiation: 70, radiusDeg: 8 },
};

const PRESET_RAD_DAY: Record<MarsPreset['modelKey'], number> = {
  jezero: 0.62,
  olympus: 0.85,
  valles: 0.54,
  gale: 0.64,
};

export function normalizeLon360(lon: number): number {
  const n = Number(lon) || 0;
  return ((n % 360) + 360) % 360;
}

export function clampLat(lat: number): number {
  return Math.max(-89.9, Math.min(89.9, Number(lat) || 0));
}

export function toLeafletLon(lon: number): number {
  return (((lon + 180) % 360) + 360) % 360 - 180;
}

export function formatCoordShort(lat: number, lon: number): string {
  const latNum = Number(lat) || 0;
  const lonNum = normalizeLon360(lon);
  const ns = latNum >= 0 ? 'N' : 'S';
  return `${Math.abs(latNum).toFixed(2)}° ${ns}, ${lonNum.toFixed(2)}° E`;
}

export function makeCustomSiteLabel(lat: number, lon: number, locale: Locale = 'ru'): string {
  const coords = formatCoordShort(lat, lon);
  if (locale === 'en') return `Custom point (${coords})`;
  if (locale === 'kk') return `Еркін нүкте (${coords})`;
  return `Произвольная точка (${coords})`;
}

export function matchExactPreset(lat: number, lon: number): MarsPreset | null {
  for (const p of MARS_PRESETS) {
    const dLat = Math.abs(lat - p.lat);
    let dLon = Math.abs(normalizeLon360(lon) - p.lon);
    if (dLon > 180) dLon = 360 - dLon;
    if (dLat <= 0.15 && dLon <= 0.15) return p;
  }
  return null;
}

export function findNearestPresetKey(lat: number, lon: number): MarsPreset['modelKey'] | null {
  let bestKey: MarsPreset['modelKey'] | null = null;
  let bestDist = Infinity;
  const nLon = normalizeLon360(lon);
  for (const p of MARS_PRESETS) {
    const dLat = lat - p.lat;
    let dLon = Math.abs(nLon - p.lon);
    if (dLon > 180) dLon = 360 - dLon;
    const dist = Math.hypot(dLat, dLon);
    const maxR = PRESET_SCORES[p.modelKey].radiusDeg;
    if (dist <= maxR && dist < bestDist) {
      bestDist = dist;
      bestKey = p.modelKey;
    }
  }
  return bestKey;
}

export function isAutoOrPresetName(name: string | null | undefined): boolean {
  const trimmed = String(name || '').trim();
  if (!trimmed) return true;
  const low = trimmed.toLowerCase();
  return (
    PRESET_NAMES_LOWER.has(low) ||
    low === 'точка на карте' ||
    low === 'untitled site' ||
    low.startsWith('произвольная точка (') ||
    low.startsWith('еркін нүкте (') ||
    low.startsWith('custom point (')
  );
}

export function marsDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_MARS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function formatMarsDist(km: number, locale: Locale = 'ru'): string {
  const mUnit = locale === 'en' ? 'm' : 'м';
  const kmUnit = locale === 'en' ? 'km' : 'км';
  if (km < 1) return `${Math.round(km * 1000)} ${mUnit}`;
  if (km < 10) return `${km.toFixed(2)} ${kmUnit}`;
  return `${km.toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${kmUnit}`;
}

export function computeRadiationFromElevation(
  elevM: number,
  presetKey: MarsPreset['modelKey'] | null
): { mSvDay: number; mSvYear: number } {
  if (presetKey && PRESET_RAD_DAY[presetKey]) {
    const day = PRESET_RAD_DAY[presetKey];
    return { mSvDay: day, mSvYear: Math.round(day * 365) };
  }
  const day = Math.max(0.45, Math.min(1.05, +(0.64 + (elevM / 1000) * 0.012).toFixed(2)));
  return { mSvDay: day, mSvYear: Math.round(day * 365) };
}

export function computeSolarPeakW(lat: number, elevM: number): number {
  const absLat = Math.abs(Number(lat) || 0);
  const elevKm = elevM / 1000;
  return Math.max(
    120,
    Math.round(590 * Math.cos((absLat * Math.PI) / 180) + Math.min(25, Math.max(-25, elevKm * 1.2)))
  );
}

export interface PointAnalysis {
  elevation: string;
  elevationSource: string;
  slope: string;
  geology: string;
  geologySource: string;
  ice: string;
  solar: string;
  solarSource: string;
  scores: SuitabilityScores;
  pct: number;
  verdict: string;
  verdictLevel: 'good' | 'warn' | 'bad';
  isNearby: boolean;
  aiTip: string;
}

export function computeSuitability(scores: SuitabilityScores, locale: Locale = 'ru') {
  const pct = Math.round(
    scores.slope * SUITABILITY_WEIGHTS.slope +
      scores.ice * SUITABILITY_WEIGHTS.ice +
      scores.elevation * SUITABILITY_WEIGHTS.elevation +
      scores.solar * SUITABILITY_WEIGHTS.solar +
      scores.radiation * SUITABILITY_WEIGHTS.radiation
  );
  const verdictLevel: 'good' | 'warn' | 'bad' = pct >= 68 ? 'good' : pct >= 45 ? 'warn' : 'bad';
  const verdict =
    locale === 'en'
      ? pct >= 68
        ? 'GOOD'
        : pct >= 45
          ? 'MODERATE'
          : 'RISKY'
      : locale === 'kk'
        ? pct >= 68
          ? 'ЖАҚСЫ'
          : pct >= 45
            ? 'ОРТАША'
            : 'ҚАУІПТІ'
        : pct >= 68
          ? 'ХОРОШО'
          : pct >= 45
            ? 'СРЕДНЕ'
            : 'РИСКОВАННО';
  return { pct, verdict, verdictLevel };
}

function buildFormulaSummary(
  scores: SuitabilityScores,
  pct: number,
  nearbyName: string | null,
  locale: Locale
): string {
  const labels: Array<[string, number]> =
    locale === 'en'
      ? [
          ['flat terrain', scores.slope],
          ['water/ice access', scores.ice],
          ['landing density', scores.elevation],
          ['solar irradiance', scores.solar],
          ['radiation shielding', scores.radiation],
        ]
      : locale === 'kk'
        ? [
            ['тегіс рельеф', scores.slope],
            ['су/мұз қоры', scores.ice],
            ['қону тығыздығы', scores.elevation],
            ['күн энергиясы', scores.solar],
            ['радиациядан қорғаныс', scores.radiation],
          ]
        : [
            ['ровный рельеф', scores.slope],
            ['доступ к воде/льду', scores.ice],
            ['условия посадки', scores.elevation],
            ['солнечная энергия', scores.solar],
            ['защита от радиации', scores.radiation],
          ];
  labels.sort((a, b) => b[1] - a[1]);
  const best = labels[0];
  const worst = labels[labels.length - 1];
  if (locale === 'en') {
    const prefix = nearbyName ? `Near ${nearbyName}: ` : '';
    return `${prefix}suitability index ${pct}%. Top strength — ${best[0]} (${best[1]}/100), main risk — ${worst[0]} (${worst[1]}/100).`;
  }
  if (locale === 'kk') {
    const prefix = nearbyName ? `${nearbyName} маңында: ` : '';
    return `${prefix}жарамдылық индексі ${pct}%. Басты артықшылық — ${best[0]} (${best[1]}/100), басты тәуекел — ${worst[0]} (${worst[1]}/100).`;
  }
  const prefix = nearbyName ? `Рядом с ${nearbyName}: ` : '';
  return `${prefix}расчётный индекс ${pct}%. Главный плюс — ${best[0]} (${best[1]}/100), главный риск — ${worst[0]} (${worst[1]}/100).`;
}

export function getPointAnalysis(
  lat: number,
  lon: number,
  exactKey: MarsPreset['modelKey'] | null = null,
  elevM?: number | null,
  slopeDeg?: number | null,
  locale: Locale = 'ru'
): PointAnalysis {
  const key = exactKey || findNearestPresetKey(lat, lon);
  if (key && SITE_REFERENCE[key]) {
    const base = SITE_REFERENCE[key];
    const scores = PRESET_SCORES[key];
    const { pct, verdict, verdictLevel } = computeSuitability(scores, locale);
    const nearbyLabel = exactKey
      ? null
      : MARS_PRESETS.find((p) => p.modelKey === key)?.name ?? null;
    return {
      ...base,
      scores: {
        slope: scores.slope,
        ice: scores.ice,
        elevation: scores.elevation,
        solar: scores.solar,
        radiation: scores.radiation,
      },
      pct,
      verdict,
      verdictLevel,
      isNearby: !exactKey,
      aiTip: `${buildFormulaSummary(scores, pct, nearbyLabel, locale)} ${base.aiTip}`,
    };
  }

  const absLat = Math.abs(Number(lat) || 0);
  const elevKm = (typeof elevM === 'number' ? elevM : 0) / 1000;
  const slopePenalty = typeof slopeDeg === 'number' ? Math.min(45, Math.round(slopeDeg * 4.5)) : 0;

  const baseScores: SuitabilityScores =
    absLat >= 60
      ? { slope: 60, ice: 95, elevation: 65, solar: 25, radiation: 60 }
      : absLat >= 35
        ? { slope: 78, ice: 70, elevation: 70, solar: 60, radiation: 60 }
        : { slope: 70, ice: 25, elevation: 60, solar: 90, radiation: 55 };

  // Refine elevation/radiation/slope dynamically from real MOLA DEM sample!
  const scores: SuitabilityScores = {
    slope: Math.max(15, Math.min(96, baseScores.slope - Math.max(0, slopePenalty - 12))),
    ice: baseScores.ice,
    elevation: Math.max(15, Math.min(95, Math.round(70 - elevKm * 3.5))),
    solar: baseScores.solar,
    radiation: Math.max(20, Math.min(92, Math.round(66 - elevKm * 2.8))),
  };

  const { pct, verdict, verdictLevel } = computeSuitability(scores, locale);
  const solarW = computeSolarPeakW(lat, elevKm * 1000);
  const rad = computeRadiationFromElevation(elevKm * 1000, null);

  const zone =
    absLat >= 60
      ? {
          elevation:
            locale === 'en'
              ? 'Polar / sub-polar basin'
              : locale === 'kk'
                ? 'Поляр маңы аймағы'
                : 'Приполярная зона',
          slope:
            locale === 'en'
              ? 'Moderate polar scarps and ice terraces'
              : locale === 'kk'
                ? 'Орташа еңіс, мұзды террасалар'
                : 'Умеренный, ледяные уступы и террасы',
          geology:
            locale === 'en'
              ? 'Water & CO₂ ice layers with fine dust'
              : locale === 'kk'
                ? 'Су және CO₂ мұз қабаттары, шаң'
                : 'Водяной и углекислотный лёд, пылевые слои',
          ice:
            locale === 'en'
              ? 'High (near-surface water ice)'
              : locale === 'kk'
                ? 'Жоғары (беткі қабатқа жақын мұз)'
                : 'Высокое (близко к поверхности)',
        }
      : absLat >= 35
        ? {
            elevation:
              locale === 'en'
                ? 'Mid-latitude plains'
                : locale === 'kk'
                  ? 'Орта ендік жазықтары'
                  : 'Среднеширотные равнины',
            slope:
              locale === 'en'
                ? 'Mostly smooth plains with scattered craters'
                : locale === 'kk'
                  ? 'Негізінен тегіс, кей жерде кратерлер'
                  : 'Преимущественно плавный, местами кратеры',
            geology:
              locale === 'en'
                ? 'Basaltic regolith with subsurface ice lenses'
                : locale === 'kk'
                  ? 'Базальтты реголит, жерасты мұз линзалары'
                  : 'Базальтовый реголит, возможный подповерхностный лёд',
            ice:
              locale === 'en'
                ? 'Moderate (buried ice lenses)'
                : locale === 'kk'
                  ? 'Орташа (топырақ астындағы мұз)'
                  : 'Среднее (возможны линзы льда под грунтом)',
          }
        : {
            elevation:
              locale === 'en'
                ? 'Equatorial zone'
                : locale === 'kk'
                  ? 'Экваторлық аймақ'
                  : 'Экваториальная зона',
            slope:
              locale === 'en'
                ? 'Varies: plains or crater walls'
                : locale === 'kk'
                  ? 'Әртүрлі: жазықтар немесе кратер беткейлері'
                  : 'Варьируется: равнины или склоны кратеров',
            geology:
              locale === 'en'
                ? 'Dry basaltic regolith and fine iron-oxide dust'
                : locale === 'kk'
                  ? 'Құрғақ базальтты реголит және шаң'
                  : 'Сухой базальтовый реголит и пыль',
            ice:
              locale === 'en'
                ? 'Low (deep subsurface, arid regolith)'
                : locale === 'kk'
                  ? 'Төмен (тереңде орналасқан, құрғақ)'
                  : 'Низкое (глубокое залегание, сухой грунт)',
          };

  return {
    ...zone,
    elevationSource: 'NASA PDS MOLA DEM',
    geologySource:
      locale === 'en'
        ? 'Latitude / MOLA zone model'
        : locale === 'kk'
          ? 'Ендік / MOLA аймақ моделі'
          : 'Оценка по широте и рельефу MOLA',
    solar:
      locale === 'en'
        ? `~${solarW} W/m² peak; ~${rad.mSvDay} mSv/day (~${rad.mSvYear} mSv/yr)`
        : `~${solarW} Вт/м² пик; ~${rad.mSvDay} мЗв/сут (~${rad.mSvYear} мЗв/год)`,
    solarSource: 'Latitude + MOLA altitude model',
    scores,
    pct,
    verdict,
    verdictLevel,
    isNearby: false,
    aiTip: buildFormulaSummary(scores, pct, null, locale),
  };
}

// ============================================================================
// Exact 16-bit NASA PDS MOLA DEM Heightmap Loader (1440 x 720 Int16BE meters)
// ============================================================================
let cachedInt16: Int16Array | null = null;
let cachedWidth = 0;
let cachedHeight = 0;
let activeSource = 'PROCEDURAL FALLBACK';
let loadPromise: Promise<{ source: string; width: number; height: number }> | null = null;
let cachedColorCanvas: HTMLCanvasElement | null = null;

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

function proceduralElevationM(lat: number, lon: number): number {
  const nLon = normalizeLon360(lon);
  const cLat = clampLat(lat);
  const radLat = (cLat * Math.PI) / 180;
  const radLon = (nLon * Math.PI) / 180;
  const sx = Math.cos(radLat) * Math.cos(radLon) * 3.5 + 10;
  const sy = Math.cos(radLat) * Math.sin(radLon) * 3.5 + 10;
  const sz = Math.sin(radLat) * 3.5 + 10;

  let h = (fbm(sx + sz * 0.4, sy - sz * 0.3, 4) - 0.5) * 4200;
  h -= Math.sin(radLat) * 2400;

  const gauss = (la0: number, lo0: number, rDeg: number, ampM: number) => {
    let dl = Math.abs(nLon - lo0);
    if (dl > 180) dl = 360 - dl;
    const d2 = (cLat - la0) ** 2 + (dl * Math.cos((la0 * Math.PI) / 180)) ** 2;
    return ampM * Math.exp(-d2 / (2 * rDeg * rDeg));
  };

  h += gauss(18.65, 226.2, 6.5, 23500);
  h += gauss(-42.4, 70.5, 16, -7200);
  h += gauss(18.38, 77.58, 1.8, -1800);
  h += gauss(-5.4, 137.8, 1.9, -2900);
  h += gauss(-13.9, 300.8, 3.2, -6200);
  h += (fbm(nLon * 1.4, cLat * 1.4, 3) - 0.5) * 900;

  return Math.max(MOLA_MIN_M, Math.min(MOLA_MAX_M, h));
}

export async function initMolaDem(): Promise<{ source: string; width: number; height: number }> {
  if (cachedInt16) return { source: activeSource, width: cachedWidth, height: cachedHeight };
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const resp = await fetch(molaImgUrl);
      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        if (buf.byteLength === 1440 * 720 * 2) {
          const view = new DataView(buf);
          const arr = new Int16Array(1440 * 720);
          for (let i = 0; i < arr.length; i++) {
            arr[i] = view.getInt16(i * 2, false);
          }
          cachedInt16 = arr;
          cachedWidth = 1440;
          cachedHeight = 720;
          activeSource = 'MOLA DEM';
          return { source: activeSource, width: cachedWidth, height: cachedHeight };
        }
      }
    } catch {
      // fall through cleanly to deterministic procedural Mars model
    }
    activeSource = 'PROCEDURAL FALLBACK';
    return { source: activeSource, width: 0, height: 0 };
  })();

  return loadPromise;
}

function sampleDemBilinear(lat: number, lon: number): number {
  if (!cachedInt16) return proceduralElevationM(lat, lon);
  const nLon = normalizeLon360(lon);
  const cLat = clampLat(lat);
  const fx = (nLon / 360) * (cachedWidth - 1);
  const fy = ((90 - cLat) / 180) * (cachedHeight - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = (x0 + 1) % cachedWidth;
  const y1 = Math.min(cachedHeight - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const px = (x: number, y: number) => cachedInt16![y * cachedWidth + x];
  const top = px(x0, y0) + (px(x1, y0) - px(x0, y0)) * tx;
  const bot = px(x0, y1) + (px(x1, y1) - px(x0, y1)) * tx;
  return top + (bot - top) * ty;
}

export interface TerrainPatchSample {
  gridSize: number;
  elevations: Float32Array;
  elevation_m: number;
  slope_deg: number;
  slope_max_deg: number;
  roughness: number;
  source: string;
  profileWE: Array<{ distKm: number; elevM: number }>;
  profileSN: Array<{ distKm: number; elevM: number }>;
}

export function sampleTerrainPatch(
  lat: number,
  lon: number,
  gridSize = 64,
  halfSpanDeg = 1.6
): TerrainPatchSample {
  const cLat = clampLat(lat);
  const nLon = normalizeLon360(lon);
  const cosLat = Math.max(0.2, Math.cos((cLat * Math.PI) / 180));
  const halfLonDeg = halfSpanDeg / cosLat;

  const elevations = new Float32Array(gridSize * gridSize);
  for (let row = 0; row < gridSize; row++) {
    const v = row / (gridSize - 1);
    const pLat = cLat + (0.5 - v) * 2 * halfSpanDeg;
    for (let col = 0; col < gridSize; col++) {
      const u = col / (gridSize - 1);
      const pLon = nLon + (u - 0.5) * 2 * halfLonDeg;
      elevations[row * gridSize + col] = cachedInt16
        ? sampleDemBilinear(pLat, pLon)
        : proceduralElevationM(pLat, pLon);
    }
  }

  const mid = Math.floor(gridSize / 2);
  const elevation_m = elevations[mid * gridSize + mid];
  const cellM = ((2 * halfSpanDeg) / (gridSize - 1)) * 59160;
  const halfSpanKm = halfSpanDeg * 59.16;

  let sumSlope = 0;
  let maxSlope = 0;
  let countSlope = 0;
  let sumH = 0;
  for (let i = 0; i < elevations.length; i++) sumH += elevations[i];
  const meanH = sumH / elevations.length;

  let varSum = 0;
  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const idx = row * gridSize + col;
      const h = elevations[idx];
      varSum += (h - meanH) ** 2;
      if (col < gridSize - 1 && row < gridSize - 1) {
        const dzx = (elevations[idx + 1] - h) / cellM;
        const dzy = (elevations[idx + gridSize] - h) / cellM;
        const deg = (Math.atan(Math.hypot(dzx, dzy)) * 180) / Math.PI;
        sumSlope += deg;
        if (deg > maxSlope) maxSlope = deg;
        countSlope++;
      }
    }
  }

  // Extract West→East and South→North cross-section profiles (33 samples each)
  const profileWE: Array<{ distKm: number; elevM: number }> = [];
  const profileSN: Array<{ distKm: number; elevM: number }> = [];
  const step = Math.max(1, Math.floor(gridSize / 32));
  for (let i = 0; i < gridSize; i += step) {
    const t = i / (gridSize - 1) - 0.5;
    const distKm = Math.round(t * 2 * halfSpanKm);
    profileWE.push({ distKm, elevM: Math.round(elevations[mid * gridSize + i]) });
    profileSN.push({ distKm, elevM: Math.round(elevations[(gridSize - 1 - i) * gridSize + mid]) });
  }

  return {
    gridSize,
    elevations,
    elevation_m,
    slope_deg: countSlope ? sumSlope / countSlope : 0,
    slope_max_deg: maxSlope,
    roughness: Math.sqrt(varSum / elevations.length),
    source: activeSource,
    profileWE,
    profileSN,
  };
}

/**
 * Generates an offline/instant colorized global Mars canvas from the 16-bit NASA PDS MOLA DEM
 * in EPSG:4326 (-180°W .. +180°E horizontally) to sit cleanly beneath NASA Mars Trek WMTS tiles.
 */
export function getMolaGlobalBackdropCanvas(mode: BasemapLayerId): HTMLCanvasElement | null {
  if (!cachedInt16) return null;
  if (cachedColorCanvas && cachedColorCanvas.dataset.mode === mode) {
    return cachedColorCanvas;
  }

  const w = 720;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.dataset.mode = mode;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const srcY = Math.min(cachedHeight - 1, Math.floor((y / h) * cachedHeight));
    const srcYNext = Math.min(cachedHeight - 1, srcY + 1);
    for (let x = 0; x < w; x++) {
      // Shift 180° so x=0 is -180° (180°E) matching NASA Trek EPSG:4326 WMTS!
      const lonDeg = ((x / w) * 360 + 180) % 360;
      const srcX = Math.floor((lonDeg / 360) * cachedWidth) % cachedWidth;
      const srcXNext = (srcX + 1) % cachedWidth;

      const elev = cachedInt16[srcY * cachedWidth + srcX];
      const dx = cachedInt16[srcY * cachedWidth + srcXNext] - elev;
      const dy = cachedInt16[srcYNext * cachedWidth + srcX] - elev;
      const shade = Math.max(0.62, Math.min(1.28, 1.0 - (dx + dy) * 0.00028));

      const t = Math.max(0, Math.min(1, (elev - -7500) / 16000));
      let r: number;
      let g: number;
      let b: number;

      if (mode === 'mola') {
        // MOLA hypsometric palette: deep indigo -> cyan -> emerald -> gold -> rust -> snow
        if (t < 0.25) {
          const u = t / 0.25;
          r = 26 + u * 18;
          g = 38 + u * 96;
          b = 118 + u * 64;
        } else if (t < 0.5) {
          const u = (t - 0.25) / 0.25;
          r = 44 + u * 92;
          g = 134 + u * 54;
          b = 182 - u * 102;
        } else if (t < 0.78) {
          const u = (t - 0.5) / 0.28;
          r = 136 + u * 96;
          g = 188 - u * 88;
          b = 80 - u * 36;
        } else {
          const u = (t - 0.78) / 0.22;
          r = 232 + u * 20;
          g = 100 + u * 120;
          b = 44 + u * 175;
        }
      } else {
        // Subtle desaturated NASA Viking dusty-tan / basalt palette (never overly orange)
        r = 68 + t * 88;
        g = 52 + t * 66;
        b = 44 + t * 52;
      }

      const idx = (y * w + x) * 4;
      d[idx] = Math.min(255, Math.max(0, Math.round(r * shade)));
      d[idx + 1] = Math.min(255, Math.max(0, Math.round(g * shade)));
      d[idx + 2] = Math.min(255, Math.max(0, Math.round(b * shade)));
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  cachedColorCanvas = canvas;
  return canvas;
}

// ============================================================================
// Localized UI Copy for Terrain View (RU / ҚАЗ / EN)
// ============================================================================
export interface TerrainUiCopy {
  presetsLabel: string;
  mapTitle: string;
  mapSub: string;
  measureBtn: string;
  measureActive: (dist: string | null) => string;
  measureHint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  selectedTitle: string;
  selectedSub: string;
  siteLabel: string;
  latLabel: string;
  lonLabel: string;
  applyBtn: string;
  invalidCoords: string;
  savedToast: (name: string) => string;
  rowElev: string;
  rowSlope: string;
  rowRad: string;
  rowSolar: string;
  rowIce: string;
  rowGeology: string;
  aiTipTitle: string;
  suitabilityTitle: string;
  factors: {
    slope: string;
    ice: string;
    elevation: string;
    solar: string;
    radiation: string;
  };
  btnBuild: string;
  btnOptimize: string;
  btnAskAi: string;
  relief3dTitle: string;
  relief3dSub: string;
  profileTitle: string;
  profileSub: string;
  profileWE: string;
  profileSN: string;
  tableTitle: string;
  colIndicator: string;
  colValue: string;
  colSource: string;
  rowCoords: string;
  badgeCustom: string;
  badgePreset: string;
  molaReady: string;
  molaFallback: string;
  unitM: string;
  unitKm: string;
  unitDeg: string;
  maxWord: string;
  roughnessWord: string;
}

export const TERRAIN_UI: Record<Locale, TerrainUiCopy> = {
  ru: {
    presetsLabel: 'Площадки NASA',
    mapTitle: 'Интерактивная карта Марса (NASA Mars Trek / MOLA)',
    mapSub: 'Кликните в любую точку планеты для выбора площадки · перетаскивание и колесо мыши',
    measureBtn: 'Измерить',
    measureActive: (d) => (d ? `Измерение: ${d} (Esc)` : 'Кликните 2 точки (Esc)'),
    measureHint: 'Equirectangular · 0–360°E',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    resetView: 'Сбросить вид',
    selectedTitle: 'Выбранная площадка',
    selectedSub: 'Синхронизируется с Обзором, Конструктором, Оптимизацией и QYZYL AI',
    siteLabel: 'Название участка',
    latLabel: 'Широта (°)',
    lonLabel: 'Долгота (° в.д.)',
    applyBtn: 'Применить координаты',
    invalidCoords: 'Неверные координаты: широта −90…90°, долгота 0…360°',
    savedToast: (name) => `Площадка обновлена: ${name}`,
    rowElev: 'Высота MOLA',
    rowSlope: 'Уклон / рельеф',
    rowRad: 'Радиация (с учётом MOLA)',
    rowSolar: 'Инсоляция',
    rowIce: 'Водяной лёд',
    rowGeology: 'Геология / грунт',
    aiTipTitle: 'Инженерная оценка площадки',
    suitabilityTitle: 'Индекс пригодности (5 факторов)',
    factors: {
      slope: 'Уклон (25%)',
      ice: 'Вода/лёд (25%)',
      elevation: 'Посадка (20%)',
      solar: 'Солнце (15%)',
      radiation: 'Радиация (15%)',
    },
    btnBuild: 'Перейти в Конструктор',
    btnOptimize: 'ИИ-оптимизация',
    btnAskAi: 'Разобрать с QYZYL AI',
    relief3dTitle: '3D-рельеф участка (MOLA DEM)',
    relief3dSub: 'Интерактивная 3D-поверхность 64×64 по локальной сетке MOLA · вращение мышью',
    profileTitle: 'Профиль высот рельефа',
    profileSub: 'Поперечные разрезы Запад→Восток и Юг→Север через выбранную точку (м)',
    profileWE: 'Запад → Восток (м)',
    profileSN: 'Юг → Север (м)',
    tableTitle: 'Сводка данных NASA / MOLA по площадке',
    colIndicator: 'ПОКАЗАТЕЛЬ',
    colValue: 'ЗНАЧЕНИЕ',
    colSource: 'ИСТОЧНИК',
    rowCoords: 'Координаты',
    badgeCustom: 'Произвольная точка',
    badgePreset: 'Пресет NASA',
    molaReady: 'MOLA DEM 16-bit',
    molaFallback: 'Модель рельефа',
    unitM: 'м',
    unitKm: 'км',
    unitDeg: '°',
    maxWord: 'макс.',
    roughnessWord: 'шерох.',
  },
  kk: {
    presetsLabel: 'NASA алаңдары',
    mapTitle: 'Марстың интерактивті картасы (NASA Mars Trek / MOLA)',
    mapSub: 'Алаңды таңдау үшін кез келген нүктені басыңыз · сүйреу және масштабтау',
    measureBtn: 'Өлшеу',
    measureActive: (d) => (d ? `Қашықтық: ${d} (Esc)` : '2 нүктені басыңыз (Esc)'),
    measureHint: 'Equirectangular · 0–360°E',
    zoomIn: 'Жақындату',
    zoomOut: 'Алыстату',
    resetView: 'Көріністі қалпына келтіру',
    selectedTitle: 'Таңдалған алаң',
    selectedSub: 'Шолу, Конструктор, AI-оңтайландыру және QYZYL AI-мен синхрондалады',
    siteLabel: 'Аймақ атауы',
    latLabel: 'Ендік (°)',
    lonLabel: 'Бойлық (° ш.б.)',
    applyBtn: 'Координаттарды сақтау',
    invalidCoords: 'Қате координаттар: ендік −90…90°, бойлық 0…360°',
    savedToast: (name) => `Алаң жаңартылды: ${name}`,
    rowElev: 'MOLA биіктігі',
    rowSlope: 'Еңіс / бедер',
    rowRad: 'Радиация (MOLA бойынша)',
    rowSolar: 'Инсоляция',
    rowIce: 'Су мұзы',
    rowGeology: 'Геология / топырақ',
    aiTipTitle: 'Инженерлік бағалау',
    suitabilityTitle: 'Жарамдылық индексі (5 фактор)',
    factors: {
      slope: 'Еңіс (25%)',
      ice: 'Су/мұз (25%)',
      elevation: 'Қону (20%)',
      solar: 'Күн (15%)',
      radiation: 'Радиация (15%)',
    },
    btnBuild: 'Конструкторға өту',
    btnOptimize: 'AI-оңтайландыру',
    btnAskAi: 'QYZYL AI-мен талдау',
    relief3dTitle: 'Аймақтың 3D-рельефі (MOLA DEM)',
    relief3dSub: 'Жергілікті MOLA торы бойынша 64×64 интерактивті 3D-бет · тышқанмен бұру',
    profileTitle: 'Рельеф биіктігінің профилі',
    profileSub: 'Таңдалған нүкте арқылы Батыс→Шығыс және Оңтүстік→Солтүстік қималары (м)',
    profileWE: 'Батыс → Шығыс (м)',
    profileSN: 'Оңтүстік → Солтүстік (м)',
    tableTitle: 'Алаң бойынша NASA / MOLA деректері',
    colIndicator: 'КӨРСЕТКІШ',
    colValue: 'МӘНІ',
    colSource: 'ДЕРЕККӨЗ',
    rowCoords: 'Координаттар',
    badgeCustom: 'Еркін нүкте',
    badgePreset: 'NASA пресеті',
    molaReady: 'MOLA DEM 16-bit',
    molaFallback: 'Рельеф моделі',
    unitM: 'м',
    unitKm: 'км',
    unitDeg: '°',
    maxWord: 'макс.',
    roughnessWord: 'кедір.',
  },
  en: {
    presetsLabel: 'NASA Landing Presets',
    mapTitle: 'Interactive Mars Map (NASA Mars Trek / MOLA)',
    mapSub: 'Click any point on Mars to select a custom landing site · drag to pan, scroll to zoom',
    measureBtn: 'Measure',
    measureActive: (d) => (d ? `Distance: ${d} (Esc)` : 'Click 2 points (Esc)'),
    measureHint: 'Equirectangular · 0–360°E',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    resetView: 'Reset view',
    selectedTitle: 'Selected Landing Site',
    selectedSub: 'Synced live with Overview, Designer, Optimizer & QYZYL AI',
    siteLabel: 'Site label',
    latLabel: 'Latitude (°)',
    lonLabel: 'Longitude (° E)',
    applyBtn: 'Apply coordinates',
    invalidCoords: 'Invalid coordinates: lat −90…90°, lon 0…360°',
    savedToast: (name) => `Site updated: ${name}`,
    rowElev: 'MOLA Elevation',
    rowSlope: 'Slope / Relief',
    rowRad: 'Radiation (MOLA-adjusted)',
    rowSolar: 'Solar Irradiance',
    rowIce: 'Water / Ice',
    rowGeology: 'Geology / Regolith',
    aiTipTitle: 'Engineering Assessment',
    suitabilityTitle: 'Suitability Index (5 Factors)',
    factors: {
      slope: 'Slope (25%)',
      ice: 'Water/Ice (25%)',
      elevation: 'Landing (20%)',
      solar: 'Solar (15%)',
      radiation: 'Radiation (15%)',
    },
    btnBuild: 'Open Designer',
    btnOptimize: 'AI Optimizer',
    btnAskAi: 'Review with QYZYL AI',
    relief3dTitle: '3D Site Relief Patch (MOLA DEM)',
    relief3dSub: 'Interactive 64×64 local MOLA elevation mesh · drag to orbit, scroll to zoom',
    profileTitle: 'Elevation Cross-Section Profile',
    profileSub: 'West→East and South→North transects centered on your site (m)',
    profileWE: 'West → East (m)',
    profileSN: 'South → North (m)',
    tableTitle: 'NASA / MOLA Site Data Coverage',
    colIndicator: 'INDICATOR',
    colValue: 'VALUE',
    colSource: 'PROVENANCE',
    rowCoords: 'Coordinates',
    badgeCustom: 'Custom point',
    badgePreset: 'NASA preset',
    molaReady: 'MOLA DEM 16-bit',
    molaFallback: 'Relief model',
    unitM: 'm',
    unitKm: 'km',
    unitDeg: '°',
    maxWord: 'max',
    roughnessWord: 'rough.',
  },
};
