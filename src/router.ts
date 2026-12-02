// Hash routes (#/day/abc) so the app works as static files on any host
// and every page load is index.html, which the service worker has cached.
// Reloading keeps the address, so a phone that reloads mid-workout stays put.

export type Route =
  /** "What are you training today?" (or first-time split setup). */
  | { name: 'home' }
  /** Every exercise, A–Z, with search. */
  | { name: 'all' }
  /** Every session, grouped by date. */
  | { name: 'history' }
  /** One day of the split, its exercises in the user's order. */
  | { name: 'day'; dayId: string }
  /** The log screen; `dayId` when opened from a day, for Back and "Next". */
  | { name: 'exercise'; id: string; dayId?: string }
  /** New exercise; `dayId` pre-ticks that day. */
  | { name: 'new'; dayId?: string }
  /** Edit the list of days. */
  | { name: 'split' }
  /** Edit one day: name, exercises, their order. */
  | { name: 'splitDay'; dayId: string }
  | { name: 'settings' };

export function parseRoute(hash: string): Route {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => decodeURIComponent(p));
  const [a, b, c, d] = parts;
  switch (parts.length) {
    case 1:
      if (a === 'all') return { name: 'all' };
      if (a === 'history') return { name: 'history' };
      if (a === 'new') return { name: 'new' };
      if (a === 'split') return { name: 'split' };
      if (a === 'settings') return { name: 'settings' };
      break;
    case 2:
      if (a === 'day') return { name: 'day', dayId: b! };
      if (a === 'exercise') return { name: 'exercise', id: b! };
      if (a === 'new') return { name: 'new', dayId: b! };
      if (a === 'split') return { name: 'splitDay', dayId: b! };
      break;
    case 4:
      if (a === 'day' && c === 'exercise') return { name: 'exercise', id: d!, dayId: b! };
      break;
  }
  return { name: 'home' };
}

const enc = encodeURIComponent;

export function href(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'all':
      return '#/all';
    case 'history':
      return '#/history';
    case 'day':
      return `#/day/${enc(route.dayId)}`;
    case 'exercise':
      return route.dayId ? `#/day/${enc(route.dayId)}/exercise/${enc(route.id)}` : `#/exercise/${enc(route.id)}`;
    case 'new':
      return route.dayId ? `#/new/${enc(route.dayId)}` : '#/new';
    case 'split':
      return '#/split';
    case 'splitDay':
      return `#/split/${enc(route.dayId)}`;
    case 'settings':
      return '#/settings';
  }
}

export function go(route: Route): void {
  const target = href(route);
  if (location.hash === target) void rerender(false);
  else location.hash = target;
}

let renderer: ((keepScroll: boolean) => Promise<void>) | undefined;

export function setRenderer(fn: (keepScroll: boolean) => Promise<void>): void {
  renderer = fn;
}

/** Re-draws the current screen with fresh data; resolves once it's on screen. */
export function rerender(keepScroll = true): Promise<void> {
  return renderer?.(keepScroll) ?? Promise.resolve();
}
