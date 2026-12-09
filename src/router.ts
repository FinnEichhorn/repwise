// Hash routes (#/day/abc) so the app works as static files on any host
// and every page load is index.html, which the service worker has cached.
// Reloading keeps the address, so a phone that reloads mid-workout stays put.

import { isISODate } from './format';

export type Route =
  /** "What are you training today?" (or first-time split setup). */
  | { name: 'home' }
  /** Every exercise, A–Z, with search. */
  | { name: 'all' }
  /** Every session, grouped by date. */
  | { name: 'history' }
  /** A month, 6 months or a year of training, put together; or exactly `from`–`to`, both YYYY-MM-DD. */
  | { name: 'summary'; from?: string; to?: string }
  /** Working sets and reps per muscle group over a time frame. */
  | { name: 'volume' }
  /** Body weight over time, and a place to log it. */
  | { name: 'weight' }
  /** How the app works, by topic; `topic` (a topic's id) opens that one. */
  | { name: 'help'; topic?: string }
  /** The privacy policy; its address is the one given to the App Store. */
  | { name: 'privacy' }
  | { name: 'welcome' }
  /** What's new: cards for features added since the user started. */
  | { name: 'news' }
  /** One day of the split, its exercises in the user's order. */
  | { name: 'day'; dayId: string }
  /**
   * The log screen; `dayId` when opened from a day, for Back and "Next".
   * `swapFor`: the day's exercise this one stands in for today.
   */
  | { name: 'exercise'; id: string; dayId?: string; swapFor?: string }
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
  const [a, b, c, d, e, f] = parts;
  switch (parts.length) {
    case 1:
      if (a === 'all') return { name: 'all' };
      if (a === 'history') return { name: 'history' };
      if (a === 'volume') return { name: 'volume' };
      if (a === 'weight') return { name: 'weight' };
      if (a === 'help') return { name: 'help' };
      if (a === 'privacy') return { name: 'privacy' };
      if (a === 'welcome') return { name: 'welcome' };
      if (a === 'news') return { name: 'news' };
      if (a === 'new') return { name: 'new' };
      if (a === 'split') return { name: 'split' };
      if (a === 'settings') return { name: 'settings' };
      break;
    case 2:
      if (a === 'history' && b === 'summary') return { name: 'summary' };
      if (a === 'help') return { name: 'help', topic: b! };
      if (a === 'day') return { name: 'day', dayId: b! };
      if (a === 'exercise') return { name: 'exercise', id: b! };
      if (a === 'new') return { name: 'new', dayId: b! };
      if (a === 'split') return { name: 'splitDay', dayId: b! };
      break;
    case 4:
      if (a === 'day' && c === 'exercise') return { name: 'exercise', id: d!, dayId: b! };
      if (a === 'history' && b === 'summary' && isISODate(c!) && isISODate(d!) && c! <= d!) return { name: 'summary', from: c, to: d };
      break;
    case 6:
      if (a === 'day' && c === 'exercise' && e === 'for') return { name: 'exercise', id: d!, dayId: b!, swapFor: f! };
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
    case 'summary':
      return route.from && route.to ? `#/history/summary/${route.from}/${route.to}` : '#/history/summary';
    case 'volume':
      return '#/volume';
    case 'weight':
      return '#/weight';
    case 'help':
      return route.topic ? `#/help/${enc(route.topic)}` : '#/help';
    case 'privacy':
      return '#/privacy';
    case 'welcome':
      return '#/welcome';
    case 'news':
      return '#/news';
    case 'day':
      return `#/day/${enc(route.dayId)}`;
    case 'exercise':
      if (!route.dayId) return `#/exercise/${enc(route.id)}`;
      return `#/day/${enc(route.dayId)}/exercise/${enc(route.id)}${route.swapFor ? `/for/${enc(route.swapFor)}` : ''}`;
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
