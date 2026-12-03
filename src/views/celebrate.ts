import { daySummary, summaryLine } from '../celebrate';
import { h, svg } from '../dom';
import { go } from '../router';
import { nextPhrase } from '../storage';
import type { Session, SplitDay } from '../types';

// "Day done": a phrase, three stick figures training and what the day
// added up to. Drawn like the exercise sketches: ink lines, red for the
// equipment. Each figure moves between two poses by morphing its lines
// with SVG animation, since hands and feet stay put while joints bend.
// All still under reduced motion.

const STROKE = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

/** A repeating move between poses: each value is one keyframe, at `keyTimes` through `dur`. */
interface Rhythm {
  /** Which pose each keyframe shows: indexes into a part's poses. */
  poses: number[];
  keyTimes: number[];
  dur: string;
  begin: string;
}

/** `<animate>` for one attribute through `rhythm`; nothing under reduced motion. */
function morph(attributeName: string, poses: readonly (string | number)[], rhythm: Rhythm): SVGElement | null {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return svg('animate', {
    attributeName,
    values: rhythm.poses.map((i) => poses[i]).join(';'),
    keyTimes: rhythm.keyTimes.join(';'),
    calcMode: 'spline',
    keySplines: rhythm.keyTimes.slice(1).map(() => '0.42 0 0.58 1').join(';'),
    dur: rhythm.dur,
    begin: rhythm.begin,
    repeatCount: 'indefinite',
  });
}

/**
 * Back squat from the side, facing right: standing tall, then hips back
 * and down to parallel with the torso leaning forward. The feet stay
 * planted; the bar, seen end-on as a red plate, rides on the upper back.
 */
const SQUAT = {
  leg: ['M20 33L20.5 44L20 55', 'M16 44.5L26.5 46L20 55'],
  torso: ['M20 33L20 18', 'M16 44.5L23.8 31.1'],
  arm: ['M20 18L16 23.5L16.8 18', 'M23.8 31.1L17.6 33.9L21 29.5'],
  headX: [20, 26.8],
  headY: [12, 25.9],
  plateX: [16.8, 21],
  plateY: [18, 29.5],
};

/** Stand, sit down under control, a beat at the bottom, drive up. */
const SQUAT_RHYTHM: Rhythm = { poses: [0, 0, 1, 1, 0, 0], keyTimes: [0, 0.1, 0.5, 0.56, 0.86, 1], dur: '2s', begin: '0s' };

function squatFigure(): SVGSVGElement {
  const r = SQUAT_RHYTHM;
  const line = (poses: readonly string[]) => svg('path', { d: poses[0]!, ...STROKE }, morph('d', poses, r));
  return svg(
    'svg',
    { class: 'cheer cheer-squat', width: 88, height: 132, viewBox: '0 0 40 60', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'cheer-ground', d: 'M9 56.5H31', ...STROKE }),
    svg('circle', { class: 'sketch-seal', cx: SQUAT.plateX[0]!, cy: SQUAT.plateY[0]!, r: 2.6 }, morph('cx', SQUAT.plateX, r), morph('cy', SQUAT.plateY, r)),
    svg('path', { d: 'M20 55H24.5', ...STROKE }),
    line(SQUAT.leg),
    line(SQUAT.torso),
    line(SQUAT.arm),
    svg('circle', { cx: SQUAT.headX[0]!, cy: SQUAT.headY[0]!, r: 4.2, ...STROKE }, morph('cx', SQUAT.headX, r), morph('cy', SQUAT.headY, r)),
  );
}

/** Top of the push-up (plank) and bottom (chest near the floor); toes and hands stay put. */
const PUSH_UP = {
  body: ['M4 55L42 39', 'M4 55L44.3 47.5'],
  arm: ['M42 39L42.5 47L42 55', 'M44.3 47.5L36.5 42L42 55'],
  headX: [47.5, 50.2],
  headY: [36.7, 46.4],
};

/** Hold at the top, lower, press back up. */
const PUSH_UP_RHYTHM: Rhythm = { poses: [0, 0, 1, 0], keyTimes: [0, 0.2, 0.55, 1], dur: '1.3s', begin: '0.15s' };

function pushUpFigure(): SVGSVGElement {
  const r = PUSH_UP_RHYTHM;
  return svg(
    'svg',
    { class: 'cheer cheer-pushup', width: 123, height: 132, viewBox: '0 0 56 60', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'cheer-ground', d: 'M2 56.5H54', ...STROKE }),
    svg('path', { d: PUSH_UP.body[0]!, ...STROKE }, morph('d', PUSH_UP.body, r)),
    svg('path', { d: PUSH_UP.arm[0]!, ...STROKE }, morph('d', PUSH_UP.arm, r)),
    svg('circle', { cx: PUSH_UP.headX[0]!, cy: PUSH_UP.headY[0]!, r: 4.2, ...STROKE }, morph('cx', PUSH_UP.headX, r), morph('cy', PUSH_UP.headY, r)),
  );
}

/**
 * Lat pulldown from the front, seated: arms up holding the bar, then the
 * bar pulled down to the chest, elbows driving down and out. The cable
 * runs down behind the head, so it stops at the head once the bar passes.
 */
const PULLDOWN = {
  armL: ['M20 28L13 18L10 8', 'M20 28L10.5 36L10 28.5'],
  armR: ['M20 28L27 18L30 8', 'M20 28L29.5 36L30 28.5'],
  bar: ['M6 8H34', 'M6 28.5H34'],
  cable: ['M20 0V8', 'M20 0V16.3'],
};

/** Hold at the top, pull down, squeeze, let it back up slower. */
const PULLDOWN_RHYTHM: Rhythm = { poses: [0, 0, 1, 1, 0], keyTimes: [0, 0.15, 0.42, 0.55, 1], dur: '1.7s', begin: '0.3s' };

function pulldownFigure(): SVGSVGElement {
  const r = PULLDOWN_RHYTHM;
  const part = (poses: readonly string[], red = false) =>
    svg('path', { d: poses[0]!, ...STROKE, class: red ? 'sketch-red' : null }, morph('d', poses, r));
  return svg(
    'svg',
    { class: 'cheer cheer-pulldown', width: 88, height: 132, viewBox: '0 0 40 60', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'cheer-ground', d: 'M9 56.5H31', ...STROKE }),
    // The seat; thighs on it, shins down to the floor.
    svg('path', { d: 'M12 43.5H28', ...STROKE }),
    svg('path', { d: 'M20 25V41M20 41L14 42.5L14 55M20 41L26 42.5L26 55', ...STROKE }),
    svg('circle', { cx: 20, cy: 20.5, r: 4.2, ...STROKE }),
    part(PULLDOWN.cable, true),
    part(PULLDOWN.armL),
    part(PULLDOWN.armR),
    part(PULLDOWN.bar, true),
  );
}

/** Where the figures' ground line sits, down from the top of their 132 px tall drawings: its top edge. */
const GROUND_PX = (56.5 / 60) * 132 - 1.6;
const CONFETTI_PIECES = 30;

/**
 * Red confetti that falls once, from the top of the dialog onto the
 * figures' ground line, and stays lying there. Each piece gets its own
 * spot, timing, drift and spin through CSS variables.
 */
function confetti(): HTMLElement {
  const between = (min: number, max: number) => min + Math.random() * (max - min);
  const layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < CONFETTI_PIECES; i++) {
    const piece = h('i');
    piece.style.left = `${between(0, 98).toFixed(1)}%`;
    piece.style.setProperty('--delay', `${between(0, 0.7).toFixed(2)}s`);
    piece.style.setProperty('--fall', `${between(1.6, 2.6).toFixed(2)}s`);
    piece.style.setProperty('--sway', `${between(4, 12).toFixed(1)}px`);
    piece.style.setProperty('--spin', `${Math.round(between(1, 3)) * 360 * (Math.random() < 0.5 ? -1 : 1)}deg`);
    // Lands roughly flat, some resting on others.
    piece.style.setProperty('--land', `${Math.round(between(-40, 40))}deg`);
    piece.style.setProperty('--lift', `${(Math.random() < 0.3 ? between(1, 3) : 0).toFixed(1)}px`);
    piece.style.width = `${Math.round(between(4, 8))}px`;
    layer.append(piece);
  }
  return layer;
}

/** Opens the celebration for finishing `day` on `date`. Done goes back to the day. */
export function showCelebration(day: SplitDay, sessions: readonly Session[], date: string): void {
  const done = h('button', { class: 'primary', type: 'button', 'data-autofocus': true }, `Back to ${day.name}`);
  const row = h('div', { class: 'cheer-row' }, squatFigure(), pushUpFigure(), pulldownFigure());
  const layer = confetti();
  const dialog = h(
    'dialog',
    { class: 'celebrate', 'aria-labelledby': 'celebrate-phrase' },
    h('p', { class: 'eyebrow' }, `✓ ${day.name} done`),
    h('h2', { id: 'celebrate-phrase', class: 'celebrate-phrase' }, nextPhrase()),
    row,
    h('p', { class: 'celebrate-summary' }, summaryLine(daySummary(day, sessions, date))),
    done,
  );
  done.addEventListener('click', () => {
    dialog.close();
    go({ name: 'day', dayId: day.id });
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(layer);
  document.body.append(dialog);
  dialog.showModal();
  // Confetti covers the dialog from its top down to the ground, over the figures' width.
  layer.style.left = `${row.offsetLeft}px`;
  layer.style.width = `${row.offsetWidth}px`;
  layer.style.height = `${row.offsetTop + GROUND_PX}px`;
  done.focus();
}
