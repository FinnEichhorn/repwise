import { h, toast } from '../dom';
import { buzz, cancelRestAlert, scheduleRestAlert } from '../native';
import { adjustEnd, loadRestEnd, REST_STEP, restClock, saveRestEnd, secondsLeft } from '../rest';

// The rest timer bar: pinned to the bottom of the screen while a rest runs, and
// kept across screens so moving on to the next exercise doesn't stop it. Only
// one rest runs at a time; ticking another set starts it over.

/** How long "Rest over" stays up before the bar tucks itself away. */
const DONE_SHOWN_MS = 5000;

let endsAt: number | null = null;
let ticker: number | undefined;
let hideTimer: number | undefined;

// ---- The flip clock ----
// Each digit is a split-flap tile: two static halves and two flaps. On a
// change the top flap (old digit) falls away and the bottom flap (new digit)
// swings down over the old bottom half.

interface Tile {
  el: HTMLElement;
  value: string;
  top: HTMLElement;
  bottom: HTMLElement;
  flapTop: HTMLElement;
  flapBottom: HTMLElement;
}

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

function makeTile(): Tile {
  const half = (part: string) => {
    const digit = h('span', { class: 'flip-digit' });
    return { outer: h('span', { class: `flip-half flip-${part}` }, digit), digit };
  };
  const [top, bottom, flapTop, flapBottom] = ['top', 'bottom', 'flap-top', 'flap-bottom'].map(half) as [ReturnType<typeof half>, ReturnType<typeof half>, ReturnType<typeof half>, ReturnType<typeof half>];
  const el = h('span', { class: 'flip', 'aria-hidden': 'true' }, top.outer, bottom.outer, flapTop.outer, flapBottom.outer);
  const tile: Tile = { el, value: '', top: top.digit, bottom: bottom.digit, flapTop: flapTop.digit, flapBottom: flapBottom.digit };
  flapBottom.outer.addEventListener('animationend', () => {
    tile.bottom.textContent = tile.value;
    el.classList.remove('flipping');
  });
  return tile;
}

function setTile(tile: Tile, value: string, animate: boolean): void {
  if (value === tile.value) return;
  const old = tile.value;
  tile.value = value;
  tile.top.textContent = value;
  tile.flapBottom.textContent = value;
  if (!animate || !old || reducedMotion?.matches) {
    tile.bottom.textContent = value;
    tile.flapTop.textContent = value;
    tile.el.classList.remove('flipping');
    return;
  }
  tile.bottom.textContent = old;
  tile.flapTop.textContent = old;
  tile.el.classList.remove('flipping');
  void tile.el.offsetWidth; // restart the flip if the last one hasn't finished
  tile.el.classList.add('flipping');
}

const colon = h('span', { class: 'flip-colon', 'aria-hidden': 'true' }, h('i'), h('i'));
/** Screen readers get the time as text; the tiles are hidden from them. */
const spoken = h('span', { class: 'sr-only' });
const clock = h('span', { class: 'flip-clock' });
let minuteTiles: Tile[] = [];
const secondTiles = [makeTile(), makeTile()];
let animateNext = false;

function showTime(seconds: number): void {
  const [m, s] = restClock(seconds).split(':') as [string, string];
  if (m.length !== minuteTiles.length) {
    minuteTiles = [...m].map(makeTile);
    clock.replaceChildren(...minuteTiles.map((t) => t.el), colon, ...secondTiles.map((t) => t.el), spoken);
  }
  [...m].forEach((d, i) => setTile(minuteTiles[i]!, d, animateNext));
  [...s].forEach((d, i) => setTile(secondTiles[i]!, d, animateNext));
  spoken.textContent = `${restClock(seconds)} left`;
  animateNext = true;
}

const label = h('span', { class: 'rest-label' }, 'Rest');
const seal = h('span', { class: 'rest-seal', 'aria-hidden': 'true' }, '休');
const minus = h('button', { type: 'button', class: 'rest-btn', 'aria-label': `${REST_STEP} seconds less` }, `−${REST_STEP}s`);
const plus = h('button', { type: 'button', class: 'rest-btn', 'aria-label': `${REST_STEP} seconds more` }, `+${REST_STEP}s`);
const skip = h('button', { type: 'button', class: 'rest-btn' }, 'Skip');
const bar = h(
  'div',
  { class: 'rest-bar', role: 'timer', 'aria-label': 'Rest timer', hidden: true },
  h('div', { class: 'rest-mark' }, seal, label),
  clock,
  h('div', { class: 'rest-actions' }, minus, plus, skip),
);

minus.addEventListener('click', () => adjust(-REST_STEP));
plus.addEventListener('click', () => adjust(REST_STEP));
skip.addEventListener('click', () => stopRest());

function quietly(promise: Promise<unknown>): void {
  // The bar works on its own; a notification or buzz that fails isn't worth interrupting a workout for.
  promise.catch((error: unknown) => console.warn('Rest timer:', error));
}

function mount(): void {
  if (!bar.isConnected) document.body.append(bar);
  bar.hidden = false;
  document.body.classList.add('resting');
}

function render(): void {
  if (endsAt === null) return;
  const left = secondsLeft(endsAt, Date.now());
  showTime(left);
  if (left === 0) finish();
}

function run(): void {
  window.clearInterval(ticker);
  window.clearTimeout(hideTimer);
  bar.classList.remove('done');
  label.textContent = 'Rest';
  animateNext = false; // the first time shown appears at once; flips start from there
  minus.hidden = false;
  plus.hidden = false;
  skip.textContent = 'Skip';
  mount();
  render();
  ticker = window.setInterval(render, 250);
}

function finish(): void {
  window.clearInterval(ticker);
  endsAt = null;
  saveRestEnd(null);
  bar.classList.add('done');
  label.textContent = 'Go';
  spoken.textContent = 'Rest over';
  minus.hidden = true;
  plus.hidden = true;
  skip.textContent = 'OK';
  toast('Rest over. Time for your next set');
  if (document.visibilityState === 'visible') quietly(buzz());
  hideTimer = window.setTimeout(hide, DONE_SHOWN_MS);
}

function hide(): void {
  window.clearInterval(ticker);
  window.clearTimeout(hideTimer);
  bar.hidden = true;
  bar.classList.remove('done');
  document.body.classList.remove('resting');
}

function adjust(deltaSeconds: number): void {
  if (endsAt === null) return;
  endsAt = adjustEnd(endsAt, Date.now(), deltaSeconds);
  saveRestEnd(endsAt);
  quietly(scheduleRestAlert(new Date(endsAt)));
  render();
}

/** Starts (or restarts) a rest of `seconds`. */
export function startRest(seconds: number): void {
  endsAt = Date.now() + seconds * 1000;
  saveRestEnd(endsAt);
  quietly(scheduleRestAlert(new Date(endsAt)));
  run();
}

/** Ends the rest early and hides the bar. */
export function stopRest(): void {
  endsAt = null;
  saveRestEnd(null);
  quietly(cancelRestAlert());
  hide();
}

/** On opening the app: picks up a rest that was still running when it closed. */
export function resumeRest(): void {
  const saved = loadRestEnd();
  if (saved === null) return;
  if (saved <= Date.now()) {
    saveRestEnd(null); // ended while the app was closed; the notification already told them
    return;
  }
  endsAt = saved;
  run();
}
