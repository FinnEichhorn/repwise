import { h } from '../dom';
import { formatDate, fmtNum, todayISO } from '../format';
import { WEEKLY_SET_GOAL, goalProgress, setGoal, volumeByGroup, volumeRange, type GroupVolume, type VolumeFrame } from '../volume';
import { loadAll } from './parts';
import type { View } from './view';

const FRAMES: { frame: VolumeFrame; label: string }[] = [
  { frame: 'week', label: 'This week' },
  { frame: '4w', label: '4 weeks' },
  { frame: '12w', label: '12 weeks' },
];

/** Kept while the app is open, so coming back shows the same frame. */
let chosen: VolumeFrame = 'week';

const plural = (n: number, one: string): string => `${fmtNum(n)} ${one}${n === 1 ? '' : 's'}`;

/** Working sets and reps per muscle group over a chosen time frame. */
export async function volumeView(): Promise<View> {
  const { exercises, sessions } = await loadAll();
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const today = todayISO();

  const results = h('div', { class: 'stack' });

  function row(v: GroupVolume, goal: number, weeks: number): HTMLElement {
    const other = v.group === 'Other';
    const met = !other && v.sets >= goal;
    const perWeek =
      weeks > 1 && v.sets
        ? h('span', { class: 'muted small' }, `${plural(Math.round((v.sets / weeks) * 10) / 10, 'set')} a week`)
        : null;
    const unnamed =
      other
        ? h(
            'p',
            { class: 'muted small' },
            `No muscle group: ${v.exerciseIds.map((id) => exerciseById.get(id)!.name).join(', ')}. Pick one on the exercise’s page.`,
          )
        : null;
    return h(
      'li',
      { class: `volume-row${v.sets ? '' : ' is-empty'}${met ? ' is-met' : ''}` },
      h(
        'div',
        { class: 'row-between' },
        h('span', { class: 'volume-group' }, v.group),
        h(
          'span',
          { class: 'volume-figures' },
          other ? `${plural(v.sets, 'set')} · ${plural(v.reps, 'rep')}` : `${fmtNum(v.sets)}/${plural(goal, 'set')} · ${plural(v.reps, 'rep')}`,
        ),
      ),
      !other &&
        h(
          'div',
          { class: 'volume-bar', 'aria-hidden': 'true' },
          h('span', { style: `width: ${goalProgress(v.sets, goal) * 100}%` }),
        ),
      perWeek,
      unnamed,
    );
  }

  function draw(): void {
    const range = volumeRange(chosen, today);
    const { from, to, weeks } = range;
    const goal = setGoal(range);
    const groups = volumeByGroup(sessions, exerciseById, from, to);
    const sets = groups.reduce((n, g) => n + g.sets, 0);
    const reps = groups.reduce((n, g) => n + g.reps, 0);
    const span = from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
    results.replaceChildren(
      h(
        'p',
        { class: 'muted' },
        sets ? `${plural(sets, 'working set')} · ${plural(reps, 'rep')}, ${span}` : `No working sets logged, ${span}.`,
      ),
      h(
        'p',
        { class: 'muted small' },
        `Goal: ${WEEKLY_SET_GOAL} sets per muscle a week${weeks > 1 ? `, so ${goal} over ${weeks} weeks` : ''}. The bar fills as you get there.`,
      ),
      h('ul', { class: 'volume-list', 'aria-label': 'Sets and reps per muscle group' }, ...groups.map((g) => row(g, goal, weeks))),
    );
  }

  const tabs = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Time frame' },
    ...FRAMES.map(({ frame, label }) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(frame === chosen),
          'data-frame': frame,
          onClick: () => {
            chosen = frame;
            for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.frame === frame));
            draw();
          },
        },
        label,
      ),
    ),
  );
  draw();

  return {
    title: 'Volume',
    back: { name: 'home' },
    body: h(
      'div',
      { class: 'stack' },
      tabs,
      results,
      h('p', { class: 'muted small' }, 'Warm-ups and cardio aren’t counted. Each exercise counts toward its main muscle group.'),
    ),
  };
}
