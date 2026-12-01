// Tiny DOM helpers. Text always goes in via textContent / text nodes, never
// innerHTML, so exercise names and notes can't inject markup.

type Child = Node | string | number | null | undefined | false;
type Children = (Child | Child[])[];
type Handler = (event: never) => void;
type AttrValue = string | number | boolean | null | undefined | Handler;
export type Attrs = Record<string, AttrValue>;

function apply(el: Element, attrs: Attrs | null): void {
  if (!attrs) return;
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (key === 'value' && 'value' in el) {
      (el as HTMLInputElement).value = String(value);
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
}

function append(el: Element, children: Children): void {
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
}

/** h('button', { class: 'primary', onClick: save }, 'Save') */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs | null = null,
  ...children: Children
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  apply(el, attrs);
  append(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs | null = null,
  ...children: Children
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  apply(el, attrs);
  append(el, children);
  return el;
}

let toastTimer: number | undefined;

/** Short message at the bottom of the screen, read out by screen readers. */
export function toast(message: string): void {
  let region = document.getElementById('toast');
  if (!region) {
    region = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(region);
  }
  region.textContent = message;
  region.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => region.classList.remove('show'), 2800);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
