/**
 * iOS 26-style Liquid Glass utility
 * - Exact rounded-rectangle SDF (Signed Distance Field) displacement map on <canvas>
 * - Cached PNG Data URLs keyed by `${width}x${height}_${radius}_${bezel}`
 * - Per-size SVG <filter> with R/G/B chromatic aberration (24 / 19 / 14)
 * - ResizeObserver + MutationObserver for SPA route changes & dynamic buttons
 */

const mapCache = new Map();
const filterCache = new Map();
const elementStates = new WeakMap();

let svgHost = null;

function ensureSvgHost() {
  if (svgHost && document.body.contains(svgHost)) return svgHost;
  svgHost = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svgHost.setAttribute('aria-hidden', 'true');
  svgHost.setAttribute('width', '0');
  svgHost.setAttribute('height', '0');
  svgHost.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;z-index:-1;';
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  svgHost.appendChild(defs);
  document.body.appendChild(svgHost);
  return svgHost;
}

/**
 * Signed distance for a rounded rectangle centered at origin.
 */
function sdRoundedRect(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Generates (or retrieves from cache) a PNG normal/displacement map
 * where center = (128, 128) (zero displacement) and edges curve inward via t^2.2.
 */
export function generateSdfMap(width, height, borderRadius, bezel = 16) {
  const w = Math.max(16, Math.round(width));
  const h = Math.max(16, Math.round(height));
  const r = Math.max(0, Math.min(Math.round(borderRadius), Math.floor(Math.min(w, h) / 2)));
  const b = Math.max(4, Math.min(Math.round(bezel), Math.floor(Math.min(w, h) / 2)));
  const key = `${w}x${h}_${r}_${b}`;

  if (mapCache.has(key)) return { key, url: mapCache.get(key) };

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const hw = w / 2;
  const hh = h / 2;
  const eps = 1;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - hh;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw;
      const d = sdRoundedRect(px, py, hw, hh, r);
      const idx = (y * w + x) * 4;

      if (d <= 0 && d > -b) {
        // t = 0 at inner edge of bezel, t = 1 at outer border
        const t = 1 + d / b;
        const curve = Math.pow(Math.max(0, Math.min(1, t)), 2.2);

        // Numerical gradient of SDF pointing outward
        const dx = sdRoundedRect(px + eps, py, hw, hh, r) - sdRoundedRect(px - eps, py, hw, hh, r);
        const dy = sdRoundedRect(px, py + eps, hw, hh, r) - sdRoundedRect(px, py - eps, hw, hh, r);
        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;

        // Bend pixels smoothly inward along normal
        data[idx] = Math.round(128 - nx * curve * 127);
        data[idx + 1] = Math.round(128 - ny * curve * 127);
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      } else {
        // Center & outside: zero displacement
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  mapCache.set(key, url);
  return { key, url };
}

/**
 * Ensures a hidden SVG <filter> exists for the given dimensions and returns its ID.
 */
function ensureSvgFilter(width, height, borderRadius, bezel, scaleR = 24, scaleG = 19, scaleB = 14) {
  const { key, url } = generateSdfMap(width, height, borderRadius, bezel);
  const filterId = `lg-filter-${key}`;
  if (filterCache.has(filterId)) return filterId;

  const host = ensureSvgHost();
  const defs = host.querySelector('defs');
  const ns = 'http://www.w3.org/2000/svg';

  const filter = document.createElementNS(ns, 'filter');
  filter.setAttribute('id', filterId);
  filter.setAttribute('x', '0%');
  filter.setAttribute('y', '0%');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const feImg = document.createElementNS(ns, 'feImage');
  feImg.setAttribute('href', url);
  feImg.setAttribute('x', '0');
  feImg.setAttribute('y', '0');
  feImg.setAttribute('width', '100%');
  feImg.setAttribute('height', '100%');
  feImg.setAttribute('preserveAspectRatio', 'none');
  feImg.setAttribute('result', 'dispMap');
  filter.appendChild(feImg);

  const channels = [
    { name: 'r', scale: scaleR, matrix: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
    { name: 'g', scale: scaleG, matrix: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
    { name: 'b', scale: scaleB, matrix: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' },
  ];

  channels.forEach(({ name, scale, matrix }) => {
    const disp = document.createElementNS(ns, 'feDisplacementMap');
    disp.setAttribute('in', 'SourceGraphic');
    disp.setAttribute('in2', 'dispMap');
    disp.setAttribute('scale', String(scale));
    disp.setAttribute('xChannelSelector', 'R');
    disp.setAttribute('yChannelSelector', 'G');
    disp.setAttribute('result', `disp_${name}`);
    filter.appendChild(disp);

    const col = document.createElementNS(ns, 'feColorMatrix');
    col.setAttribute('in', `disp_${name}`);
    col.setAttribute('type', 'matrix');
    col.setAttribute('values', matrix);
    col.setAttribute('result', `iso_${name}`);
    filter.appendChild(col);
  });

  const blendRG = document.createElementNS(ns, 'feBlend');
  blendRG.setAttribute('in', 'iso_r');
  blendRG.setAttribute('in2', 'iso_g');
  blendRG.setAttribute('mode', 'screen');
  blendRG.setAttribute('result', 'rg');
  filter.appendChild(blendRG);

  const blendRGB = document.createElementNS(ns, 'feBlend');
  blendRGB.setAttribute('in', 'rg');
  blendRGB.setAttribute('in2', 'iso_b');
  blendRGB.setAttribute('mode', 'screen');
  filter.appendChild(blendRGB);

  defs.appendChild(filter);
  filterCache.add(filterId);
  return filterId;
}

const BUTTON_SELECTOR = '.button, .button-quiet, .quick-pill, .toolbar button, .chip-button';

function applyLiquidGlass(el) {
  if (!el || el.nodeType !== 1) return;
  if (el.closest('.liquid-glass-skip')) return;
  // Avoid nested backdrop-filter (glass inside glass)
  if (el.parentElement && el.parentElement.closest('.liquid-glass')) return;

  const cs = getComputedStyle(el);
  // Skip absolutely/fixed positioned floating controls (e.g. panel collapse toggle)
  if (cs.position === 'absolute' || cs.position === 'fixed') return;

  const rect = el.getBoundingClientRect();
  if (rect.width < 16 || rect.height < 16) return;

  const rawRadius = parseFloat(cs.borderTopLeftRadius) || 9999;
  const radius = Math.min(rawRadius, rect.height / 2);
  const bezel = Math.max(14, Math.min(22, Math.round(rect.height * 0.42)));

  const filterId = ensureSvgFilter(rect.width, rect.height, radius, bezel);
  el.classList.add('liquid-glass');

  const supportsUrlFilter = CSS.supports('backdrop-filter', 'url(#test)');
  if (supportsUrlFilter) {
    el.style.backdropFilter = `url(#${filterId}) blur(3px) saturate(180%) brightness(1.06)`;
  } else {
    el.style.backdropFilter = 'blur(18px) saturate(180%) brightness(1.06)';
  }
  el.style.webkitBackdropFilter = 'blur(18px) saturate(180%)';
}

const resizeObserver = typeof ResizeObserver !== 'undefined'
  ? new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target;
        const prev = elementStates.get(el);
        const w = Math.round(entry.contentRect.width);
        const h = Math.round(entry.contentRect.height);
        if (!prev || prev.w !== w || prev.h !== h) {
          elementStates.set(el, { w, h });
          applyLiquidGlass(el);
        }
      }
    })
  : null;

function bindElement(el) {
  if (elementStates.has(el)) return;
  elementStates.set(el, { w: 0, h: 0 });
  applyLiquidGlass(el);
  if (resizeObserver) resizeObserver.observe(el);
}

export function initLiquidGlass(root = document) {
  ensureSvgHost();
  root.querySelectorAll(BUTTON_SELECTOR).forEach(bindElement);

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        if (node.matches && node.matches(BUTTON_SELECTOR)) bindElement(node);
        if (node.querySelectorAll) {
          node.querySelectorAll(BUTTON_SELECTOR).forEach(bindElement);
        }
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initLiquidGlass());
  } else {
    initLiquidGlass();
  }
}
