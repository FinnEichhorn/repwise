import { svg } from './dom';

// Thin line icons. All decorative: the link or button they sit in carries the label.

const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

export function backIcon(): SVGSVGElement {
  return svg('svg', { width: 22, height: 22, viewBox: '0 0 24 24', 'aria-hidden': 'true', ...line }, svg('path', { d: 'M19 12H5M10 7l-5 5 5 5' }));
}

export function settingsIcon(): SVGSVGElement {
  return svg(
    'svg',
    { width: 22, height: 22, viewBox: '0 0 24 24', 'aria-hidden': 'true', ...line },
    svg('path', { d: 'M4 8h16M4 16h16' }),
    svg('circle', { cx: 9, cy: 8, r: 2, class: 'icon-knob' }),
    svg('circle', { cx: 15, cy: 16, r: 2, class: 'icon-knob' }),
  );
}

export function arrowIcon(): SVGSVGElement {
  return svg('svg', { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'row-arrow', ...line }, svg('path', { d: 'M5 12h14M14 7l5 5-5 5' }));
}
