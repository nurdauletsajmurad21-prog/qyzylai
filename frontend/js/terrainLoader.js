// Lightweight Mars Heightmap loader (MOLA DEM 2:1) + deterministic procedural fallback

const MIN_ELEV_M = -8200;
const MAX_ELEV_M = 21200;
const ELEV_SPAN = MAX_ELEV_M - MIN_ELEV_M;

let cachedInt16 = null;
let cachedImageData = null;
let cachedWidth = 0;
let cachedHeight = 0;
let loadPromise = null;
let activeSource = 'PROCEDURAL FALLBACK';

function normalizeLon360(lon) {
  let l = Number(lon) || 0;
  l = ((l % 360) + 360) % 360;
  return l;
}

function clampLat(lat) {
  return Math.max(-89.9, Math.min(89.9, Number(lat) || 0));
}

// Fast deterministic hash for procedural noise
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x, y) {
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

function fbm(x, y, octaves = 4) {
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

// Deterministic Mars elevation fallback (meters) with major global features
function proceduralElevationM(lat, lon) {
  const nLon = normalizeLon360(lon);
  const cLat = clampLat(lat);

  // Spherical-ish periodic coordinates
  const radLat = (cLat * Math.PI) / 180;
  const radLon = (nLon * Math.PI) / 180;
  const sx = Math.cos(radLat) * Math.cos(radLon) * 3.5 + 10;
  const sy = Math.cos(radLat) * Math.sin(radLon) * 3.5 + 10;
  const sz = Math.sin(radLat) * 3.5 + 10;

  let h = (fbm(sx + sz * 0.4, sy - sz * 0.3, 4) - 0.5) * 4200;
  // North/south dichotomy (northern lowlands, southern highlands)
  h -= Math.sin(radLat) * 2400;

  // Approximate major Mars landmarks for realistic demo relief
  const gauss = (la0, lo0, rDeg, ampM) => {
    let dl = Math.abs(nLon - lo0);
    if (dl > 180) dl = 360 - dl;
    const d2 = (cLat - la0) ** 2 + (dl * Math.cos((la0 * Math.PI) / 180)) ** 2;
    return ampM * Math.exp(-d2 / (2 * rDeg * rDeg));
  };

  h += gauss(18.65, 226.2, 6.5, 23500);   // Olympus Mons
  h += gauss(-42.4, 70.5, 16, -7200);     // Hellas Basin
  h += gauss(18.38, 77.58, 1.8, -1800);   // Jezero Crater
  h += gauss(-5.4, 137.8, 1.9, -2900);    // Gale Crater
  h += gauss(-13.9, 300.8, 3.2, -6200);   // Valles Marineris trough

  // Local crater / ridge detail
  const detail = (fbm(nLon * 1.4, cLat * 1.4, 3) - 0.5) * 900;
  h += detail;

  return Math.max(MIN_ELEV_M, Math.min(MAX_ELEV_M, h));
}

function tryLoadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export async function initTerrainHeightmap() {
  if (cachedInt16 || cachedImageData) return { source: activeSource, width: cachedWidth, height: cachedHeight };
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    // 1. Prefer exact 16-bit NASA PDS MEGDR topography grid (megt90n000cb.img: 1440x720 Int16BE, meters)
    try {
      const resp = await fetch('./assets/megt90n000cb.img');
      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        if (buf.byteLength === 1440 * 720 * 2) {
          const view = new DataView(buf);
          const arr = new Int16Array(1440 * 720);
          for (let i = 0; i < arr.length; i++) {
            arr[i] = view.getInt16(i * 2, false); // big-endian signed meters
          }
          cachedInt16 = arr;
          cachedWidth = 1440;
          cachedHeight = 720;
          activeSource = 'MOLA DEM';
          return { source: activeSource, width: cachedWidth, height: cachedHeight };
        }
      }
    } catch {
      // Fall through to PNG/JPG or procedural fallback
    }

    // 2. Fallback to 8-bit grayscale PNG/JPG heightmap
    const candidates = ['./assets/mola_dem.png', './assets/mola_dem.jpg'];
    for (const url of candidates) {
      try {
        const img = await tryLoadImage(url);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        cachedImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        cachedWidth = canvas.width;
        cachedHeight = canvas.height;
        activeSource = 'MOLA DEM';
        return { source: activeSource, width: cachedWidth, height: cachedHeight };
      } catch {
        // Try next candidate or fall back cleanly
      }
    }
    activeSource = 'PROCEDURAL FALLBACK';
    return { source: activeSource, width: 0, height: 0 };
  })();

  return loadPromise;
}

function sampleImageBilinear(lat, lon) {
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

  if (cachedInt16) {
    const px = (x, y) => cachedInt16[y * cachedWidth + x];
    const v00 = px(x0, y0);
    const v10 = px(x1, y0);
    const v01 = px(x0, y1);
    const v11 = px(x1, y1);
    const top = v00 + (v10 - v00) * tx;
    const bot = v01 + (v11 - v01) * tx;
    return top + (bot - top) * ty;
  }

  const data = cachedImageData.data;
  const px = (x, y) => data[(y * cachedWidth + x) * 4]; // R channel (grayscale)
  const v00 = px(x0, y0);
  const v10 = px(x1, y0);
  const v01 = px(x0, y1);
  const v11 = px(x1, y1);

  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  const bright = top + (bot - top) * ty;
  return MIN_ELEV_M + (bright / 255) * ELEV_SPAN;
}

/**
 * Sample a local elevation patch around (lat, lon) and compute engineering metrics.
 * @param {number} lat - Latitude (-90..90)
 * @param {number} lon - Longitude (-180..180 or 0..360)
 * @param {object} [options] - { gridSize = 64, halfSpanDeg = 1.6 }
 */
export function sampleTerrainPatch(lat, lon, options = {}) {
  const gridSize = options.gridSize || 64;
  const halfSpanDeg = options.halfSpanDeg || 1.6;
  const cLat = clampLat(lat);
  const nLon = normalizeLon360(lon);
  const cosLat = Math.max(0.2, Math.cos((cLat * Math.PI) / 180));
  const halfLonDeg = halfSpanDeg / cosLat;

  const useDem = !!(cachedInt16 || cachedImageData);
  const elevations = new Float32Array(gridSize * gridSize);

  for (let row = 0; row < gridSize; row++) {
    const v = row / (gridSize - 1);
    const pLat = cLat + (0.5 - v) * 2 * halfSpanDeg;
    for (let col = 0; col < gridSize; col++) {
      const u = col / (gridSize - 1);
      const pLon = nLon + (u - 0.5) * 2 * halfLonDeg;
      elevations[row * gridSize + col] = useDem
        ? sampleImageBilinear(pLat, pLon)
        : proceduralElevationM(pLat, pLon);
    }
  }

  const centerIdx = Math.floor(gridSize / 2) * gridSize + Math.floor(gridSize / 2);
  const elevation_m = elevations[centerIdx];

  // Physical spacing in meters on Mars (R ≈ 3389.5 km -> ~59.16 km per degree)
  const cellM = ((2 * halfSpanDeg) / (gridSize - 1)) * 59160;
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

  const slope_mean_deg = countSlope ? sumSlope / countSlope : 0;
  const roughness = Math.sqrt(varSum / elevations.length);

  return {
    gridSize,
    elevations,
    elevation_m,
    slope_deg: slope_mean_deg,
    slope_max_deg: maxSlope,
    roughness,
    source: activeSource,
  };
}
