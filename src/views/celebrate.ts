import { daySummary, summaryLine } from '../celebrate';
import { h, svg } from '../dom';
import { go } from '../router';
import { nextPhrase } from '../storage';
import type { Session, SplitDay } from '../types';

// "Day done": a phrase, three stick figures celebrating and what the day
// added up to. Drawn like the exercise sketches (ink lines, one red plate);
// the limbs are separate so CSS can move them. The push-up keeps its hands
// planted while the elbows bend, so it morphs its lines with SVG animation
// instead. Still under reduced motion.

type Move = 'jump' | 'dance';

const STROKE = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

const SHOULDER = 'M20 17';
const HIP = 'M20 32';
const LIMBS = {
  armL: `${SHOULDER}L15.5 23L12 29`,
  armR: `${SHOULDER}L24.5 23L28 29`,
  /** Holding the plate overhead. */
  armUp: `${SHOULDER}L26.5 12L27.5 5`,
  /** Hand on hip. */
  armHip: `${SHOULDER}L14 22.5L19 27`,
  legL: `${HIP}L16.5 43L16 54`,
  legR: `${HIP}L23.5 43L24 54`,
};

function figure(move: Move): SVGSVGElement {
  const stroke = STROKE;
  const limb = (part: string, d: string, ...extra: SVGElement[]) => svg('g', { class: `cheer-${part}` }, svg('path', { d, ...stroke }), ...extra);
  const dance = move === 'dance';
  return svg(
    'svg',
    { class: `cheer cheer-${move}`, width: 88, height: 132, viewBox: '0 0 40 60', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'cheer-ground', d: 'M9 56.5H31', ...stroke }),
    svg(
      'g',
      { class: 'cheer-body' },
      svg('circle', { cx: 20, cy: 9, r: 4.2, ...stroke }),
      svg('path', { d: 'M20 13.2V32', ...stroke }),
      limb('arm-l', dance ? LIMBS.armHip : LIMBS.armL),
      dance
        ? limb('arm-r', LIMBS.armUp, svg('circle', { class: 'sketch-seal', cx: 27.6, cy: 3.4, r: 2.6 }))
        : limb('arm-r', LIMBS.armR),
      limb('leg-l', LIMBS.legL),
      limb('leg-r', LIMBS.legR),
    ),
  );
}

/** Top of the push-up (plank) and bottom (chest near the floor); toes and hands stay put. */
const PUSH_UP = {
  body: ['M4 55L42 39', 'M4 55L44.3 47.5'],
  arm: ['M42 39L42.5 47L42 55', 'M44.3 47.5L36.5 42L42 55'],
  headX: [47.5, 50.2],
  headY: [36.7, 46.4],
};

function pushUpFigure(): SVGSVGElement {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Hold at the top, lower, press back up.
  const move = (attributeName: string, [top, bottom]: (string | number)[]) =>
    still
      ? null
      : svg('animate', {
          attributeName,
          values: [top, top, bottom, top].join(';'),
          keyTimes: '0;0.2;0.55;1',
          calcMode: 'spline',
          keySplines: '0 0 1 1;0.42 0 0.58 1;0.42 0 0.58 1',
          dur: '1.3s',
          begin: '0.15s',
          repeatCount: 'indefinite',
        });
  return svg(
    'svg',
    { class: 'cheer cheer-pushup', width: 123, height: 132, viewBox: '0 0 56 60', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'cheer-ground', d: 'M2 56.5H54', ...STROKE }),
    svg('path', { d: PUSH_UP.body[0]!, ...STROKE }, move('d', PUSH_UP.body)),
    svg('path', { d: PUSH_UP.arm[0]!, ...STROKE }, move('d', PUSH_UP.arm)),
    svg('circle', { cx: PUSH_UP.headX[0]!, cy: PUSH_UP.headY[0]!, r: 4.2, ...STROKE }, move('cx', PUSH_UP.headX), move('cy', PUSH_UP.headY)),
  );
}

/** Opens the celebration for finishing `day` on `date`. Done goes back to the day. */
export function showCelebration(day: SplitDay, sessions: readonly Session[], date: string): void {
  const done = h('button', { class: 'primary', type: 'button', 'data-autofocus': true }, `Back to ${day.name}`);
  const dialog = h(
    'dialog',
    { class: 'celebrate', 'aria-labelledby': 'celebrate-phrase' },
    h('p', { class: 'eyebrow' }, `✓ ${day.name} done`),
    h('h2', { id: 'celebrate-phrase', class: 'celebrate-phrase' }, nextPhrase()),
    h('div', { class: 'cheer-row' }, figure('jump'), pushUpFigure(), figure('dance')),
    h('p', { class: 'celebrate-summary' }, summaryLine(daySummary(day, sessions, date))),
    done,
  );
  done.addEventListener('click', () => {
    dialog.close();
    go({ name: 'day', dayId: day.id });
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  done.focus();
}
