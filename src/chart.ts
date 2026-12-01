import { h, svg } from './dom';
import { daysBetween, formatDate } from './format';

export interface ChartPoint {
  date: string;
  value: number;
  /** Shown in bold in the readout, e.g. "70 kg". */
  valueLabel: string;
  /** Secondary readout line, e.g. the sets that day. */
  detail: string;
}

/** Round, evenly spaced axis values covering [min, max]. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / magnitude;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  const step = nice * magnitude;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

const tickFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function formatTick(value: number, axisMax: number): string {
  return axisMax >= 10_000 ? compactFormat.format(value) : tickFormat.format(value);
}

const HEIGHT = 200;
const MARGIN = { top: 12, right: 14, bottom: 26 };
const MAX_MARKERS = 40;

/**
 * Single-series line chart over time. Tap, drag or hover to read any point;
 * arrow keys do the same when focused. Every value is also in the history
 * list, which serves as the chart's table view.
 */
export function lineChart(points: ChartPoint[], ariaLabel: string): HTMLElement {
  const readout = h('div', { class: 'chart-readout', 'aria-live': 'polite' });
  const wrap = h('div', { class: 'chart', tabindex: 0, role: 'img', 'aria-label': ariaLabel });
  const root = h('div', { class: 'chart-root' }, wrap, readout);

  let active = -1;
  let positions: { x: number; y: number }[] = [];
  let crosshair: SVGLineElement | undefined;
  let markers: (SVGCircleElement | undefined)[] = [];

  function show(index: number): void {
    const point = points[index];
    const pos = positions[index];
    if (!point || !pos) return;
    markers[active]?.classList.remove('active');
    active = index;
    markers[index]?.classList.add('active');
    if (crosshair) {
      crosshair.setAttribute('x1', String(pos.x));
      crosshair.setAttribute('x2', String(pos.x));
      crosshair.classList.add('visible');
    }
    readout.replaceChildren(
      h('strong', null, point.valueLabel),
      h('span', null, formatDate(point.date)),
      h('span', { class: 'muted' }, point.detail),
    );
  }

  function showLatest(): void {
    show(points.length - 1);
  }

  function draw(width: number): void {
    if (width <= 0 || points.length === 0) return;
    const values = points.map((p) => p.value);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const yMin = ticks[0] ?? 0;
    const yMax = ticks[ticks.length - 1] ?? 1;
    const labels = ticks.map((t) => formatTick(t, yMax));
    const left = Math.max(...labels.map((l) => l.length)) * 7 + 12;
    const lastPoint = points[points.length - 1]!;
    // Room on the right for the end value label.
    const right = Math.max(MARGIN.right, lastPoint.valueLabel.length * 7 + 14);
    const plotW = Math.max(width - left - right, 10);
    const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;

    const first = points[0]!.date;
    const span = daysBetween(first, points[points.length - 1]!.date);
    const x = (p: ChartPoint, i: number) =>
      left + (span > 0 ? (daysBetween(first, p.date) / span) * plotW : points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);
    const y = (v: number) => MARGIN.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

    positions = points.map((p, i) => ({ x: x(p, i), y: y(p.value) }));

    const grid = ticks.map((t, i) =>
      svg(
        'g',
        null,
        svg('line', { class: 'chart-grid', x1: left, x2: left + plotW, y1: y(t), y2: y(t) }),
        svg('text', { class: 'chart-tick', x: left - 8, y: y(t), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, labels[i]),
      ),
    );

    const dateLabels = [
      svg('text', { class: 'chart-tick', x: left, y: HEIGHT - 6, 'text-anchor': 'start' }, formatDate(first)),
      points.length > 1 &&
        svg('text', { class: 'chart-tick', x: left + plotW, y: HEIGHT - 6, 'text-anchor': 'end' }, formatDate(lastPoint.date)),
    ];

    const path = positions.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const showAll = points.length <= MAX_MARKERS;
    markers = positions.map((p, i) =>
      showAll || i === positions.length - 1 ? svg('circle', { class: 'chart-dot', cx: p.x, cy: p.y, r: 4 }) : undefined,
    );

    const end = positions[positions.length - 1]!;
    const endLabel = svg(
      'text',
      { class: 'chart-end-label', x: end.x + 10, y: end.y, 'dominant-baseline': 'middle' },
      lastPoint.valueLabel,
    );

    crosshair = svg('line', { class: 'chart-crosshair', x1: 0, x2: 0, y1: MARGIN.top, y2: MARGIN.top + plotH });
    const hit = svg('rect', { class: 'chart-hit', x: left - 12, y: 0, width: plotW + 24, height: HEIGHT });

    const nearest = (clientX: number): number => {
      const box = wrap.getBoundingClientRect();
      const px = clientX - box.left;
      let best = 0;
      positions.forEach((p, i) => {
        if (Math.abs(p.x - px) < Math.abs(positions[best]!.x - px)) best = i;
      });
      return best;
    };
    hit.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
    hit.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));

    wrap.replaceChildren(
      svg(
        'svg',
        { width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, 'aria-hidden': 'true' },
        ...grid,
        svg('line', { class: 'chart-axis', x1: left, x2: left + plotW, y1: MARGIN.top + plotH, y2: MARGIN.top + plotH }),
        ...dateLabels,
        crosshair,
        svg('path', { class: 'chart-line', d: path }),
        ...markers,
        endLabel,
        hit,
      ),
    );
    // Redraws (e.g. on resize) keep whichever point the user picked.
    const keep = active >= 0 && active < points.length ? active : points.length - 1;
    active = -1;
    show(keep);
  }

  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' && active > 0) show(active - 1);
    else if (e.key === 'ArrowRight' && active < points.length - 1) show(active + 1);
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') showLatest();
    else return;
    e.preventDefault();
  });

  let frame = 0;
  new ResizeObserver((entries) => {
    const width = Math.floor(entries[0]?.contentRect.width ?? 0);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => draw(width));
  }).observe(wrap);

  return root;
}
