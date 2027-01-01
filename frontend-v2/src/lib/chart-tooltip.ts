import type { Chart, TooltipModel, ChartType } from 'chart.js';

const TOOLTIP_ID = 'qyzyl-floating-chart-tooltip';

function getOrCreateTooltipEl(): HTMLDivElement {
  let el = document.getElementById(TOOLTIP_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = TOOLTIP_ID;
    Object.assign(el.style, {
      position: 'fixed',
      top: '0px',
      left: '0px',
      zIndex: '99995',
      pointerEvents: 'none',
      opacity: '0',
      visibility: 'hidden',
      minWidth: '170px',
      maxWidth: '320px',
      padding: '10px 13px',
      borderRadius: '12px',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      background:
        'linear-gradient(180deg, rgba(255, 255, 255, 0.04) 0%, rgba(255, 255, 255, 0.01) 100%), rgba(8, 9, 14, 0.90)',
      backdropFilter: 'blur(18px) saturate(160%)',
      boxShadow:
        'inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 14px 36px rgba(0, 0, 0, 0.62)',
      color: '#e6ddd9',
      fontFamily: 'var(--font-sans, "Exo 2", system-ui, sans-serif)',
      fontSize: '12px',
      lineHeight: '1.45',
      transition: 'opacity 110ms ease',
      willChange: 'transform, opacity',
    } satisfies Partial<CSSStyleDeclaration>);
    el.style.setProperty('-webkit-backdrop-filter', 'blur(18px) saturate(160%)');

    // Left pointer arrow pointing cleanly at the hovered chart point
    const arrow = document.createElement('span');
    arrow.dataset.role = 'arrow';
    Object.assign(arrow.style, {
      position: 'absolute',
      left: '-5px',
      top: '50%',
      width: '9px',
      height: '9px',
      marginTop: '-4.5px',
      transform: 'rotate(45deg)',
      background: 'rgba(8, 9, 14, 0.94)',
      borderLeft: '1px solid rgba(255, 255, 255, 0.14)',
      borderBottom: '1px solid rgba(255, 255, 255, 0.14)',
    } satisfies Partial<CSSStyleDeclaration>);
    el.appendChild(arrow);

    const body = document.createElement('div');
    body.dataset.role = 'content';
    el.appendChild(body);

    document.body.appendChild(el);
  }
  return el;
}

export function hideChartTooltip() {
  const el = document.getElementById(TOOLTIP_ID) as HTMLDivElement | null;
  if (!el) return;
  el.style.opacity = '0';
  el.style.visibility = 'hidden';
}

/**
 * Chart.js external tooltip handler:
 * Always stays on the RIGHT side of the hovered point, floating above all cards (z-index 99995),
 * and never flips abruptly to the left when crossing the canvas right edge.
 */
export function fixedRightChartTooltip<TType extends ChartType = ChartType>(context: {
  chart: Chart<TType>;
  tooltip: TooltipModel<TType>;
}) {
  const { chart, tooltip } = context;
  const el = getOrCreateTooltipEl();

  if (tooltip.opacity === 0) {
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
    return;
  }

  const content = el.querySelector<HTMLDivElement>('[data-role="content"]');
  const arrow = el.querySelector<HTMLSpanElement>('[data-role="arrow"]');
  if (!content) return;

  // Rebuild DOM safely
  content.replaceChildren();

  const titles = tooltip.title || [];
  if (titles.length) {
    const titleWrap = document.createElement('div');
    Object.assign(titleWrap.style, {
      fontWeight: '700',
      fontSize: '12.5px',
      color: '#fff5f2',
      marginBottom: '6px',
      letterSpacing: '0.01em',
    });
    titles.forEach((line, idx) => {
      if (idx > 0) titleWrap.appendChild(document.createElement('br'));
      titleWrap.appendChild(document.createTextNode(line));
    });
    content.appendChild(titleWrap);
  }

  const bodyLines = (tooltip.body || []).map((b) => b.lines);
  bodyLines.forEach((lines, i) => {
    const colors = tooltip.labelColors?.[i];
    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginTop: i > 0 ? '4px' : '0px',
      whiteSpace: 'nowrap',
    });

    const dot = document.createElement('span');
    const bg =
      typeof colors?.backgroundColor === 'string' && colors.backgroundColor !== 'rgba(0, 0, 0, 0.1)'
        ? colors.backgroundColor
        : typeof colors?.borderColor === 'string'
          ? colors.borderColor
          : '#FF682D';
    Object.assign(dot.style, {
      width: '8px',
      height: '8px',
      borderRadius: '9999px',
      flexShrink: '0',
      backgroundColor: bg,
      boxShadow: `0 0 6px ${bg}`,
    });

    const text = document.createElement('span');
    text.style.color = '#e6ddd9';
    text.textContent = lines.join(' ');

    row.appendChild(dot);
    row.appendChild(text);
    content.appendChild(row);
  });

  const afterBody = tooltip.afterBody || [];
  if (afterBody.length) {
    const noteBox = document.createElement('div');
    Object.assign(noteBox.style, {
      marginTop: '7px',
      paddingTop: '6px',
      borderTop: '1px solid rgba(255, 255, 255, 0.10)',
      fontSize: '11px',
      lineHeight: '1.4',
      color: 'rgba(230, 221, 217, 0.78)',
      whiteSpace: 'normal',
    });
    afterBody.forEach((line, idx) => {
      const p = document.createElement('div');
      if (idx > 0) p.style.marginTop = '2px';
      p.textContent = line;
      noteBox.appendChild(p);
    });
    content.appendChild(noteBox);
  }

  // Measure and pin to the RIGHT of the hovered point in viewport coordinates
  el.style.visibility = 'visible';
  const rect = chart.canvas.getBoundingClientRect();
  const pointX = rect.left + tooltip.caretX;
  const pointY = rect.top + tooltip.caretY;

  const tipRect = el.getBoundingClientRect();
  const tipW = tipRect.width || 190;
  const tipH = tipRect.height || 64;

  // Stay strictly to the right of the point (overflowing cards cleanly); only clamp to the viewport right border
  const rawLeft = pointX + 14;
  const maxLeft = Math.max(12, window.innerWidth - tipW - 12);
  const clampedRight = rawLeft > maxLeft;
  const finalLeft = Math.min(rawLeft, maxLeft);

  const rawTop = pointY - tipH / 2;
  const finalTop = Math.max(10, Math.min(window.innerHeight - tipH - 10, rawTop));

  if (arrow) {
    arrow.style.display = clampedRight ? 'none' : 'block';
    const arrowY = Math.max(12, Math.min(tipH - 12, pointY - finalTop));
    arrow.style.top = `${arrowY}px`;
    arrow.style.marginTop = '-4.5px';
  }

  el.style.transform = `translate3d(${Math.round(finalLeft)}px, ${Math.round(finalTop)}px, 0)`;
  el.style.opacity = '1';
}
