import type { MuscleGroup } from '../catalog';
import { getSettings, saveSettings } from '../db';
import { h } from '../dom';
import { formatDate, fmtNum, todayISO } from '../format';
import {
  DEFAULT_WEEKLY_SET_GOAL,
  MAX_WEEKLY_SET_GOAL,
  goalProgress,
  setGoal,
  volumeByGroup,
  volumeRange,
  withoutTimeOff,
  weeklyGoal,
  type GroupVolume,
  type VolumeFrame,
} from '../volume';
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
  const { exercises, sessions, settings } = await loadAll();
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const today = todayISO();

  const results = h('div', { class: 'stack' });

  /** The user's own weekly goals; a group left out uses the default. */
  let goals: Partial<Record<MuscleGroup, number>> = { ...settings.setGoals };
  let editing = false;

  // Saves run one after another, so quick taps land in order.
  let saving = Promise.resolve();
  function saveGoals(): void {
    const setGoals = Object.keys(goals).length ? { ...goals } : undefined;
    saving = saving.then(async () => {
      const { setGoals: _old, ...rest } = await getSettings();
      await saveSettings(setGoals ? { ...rest, setGoals } : rest);
    });
  }

  function changeGoal(group: MuscleGroup, weekly: number): void {
    if (weekly === DEFAULT_WEEKLY_SET_GOAL) delete goals[group];
    else goals[group] = weekly;
    saveGoals();
  }

  /** −/+ buttons around a group's weekly goal, shown while editing. Updates in place, so focus stays put. */
  function goalStepper(group: MuscleGroup): HTMLElement {
    const value = h('span', { class: 'goal-value', 'aria-live': 'polite' });
    const step = (up: boolean) =>
      h(
        'button',
        {
          class: 'step',
          type: 'button',
          'aria-label': `${up ? 'Raise' : 'Lower'} the ${group} goal`,
          onClick: () => {
            const weekly = Math.max(0, Math.min(MAX_WEEKLY_SET_GOAL, weeklyGoal(group, goals) + (up ? 1 : -1)));
            changeGoal(group, weekly);
            show();
          },
        },
        up ? '+' : '−',
      );
    const down = step(false);
    const upBtn = step(true);
    function show(): void {
      const weekly = weeklyGoal(group, goals);
      value.textContent = weekly ? `${weekly} a week` : 'No goal';
      down.disabled = weekly <= 0;
      upBtn.disabled = weekly >= MAX_WEEKLY_SET_GOAL;
    }
    show();
    return h('div', { class: 'stepper goal-stepper' }, down, value, upBtn);
  }

  function row(v: GroupVolume, weeks: number): HTMLElement {
    const other = v.group === 'Other';
    const weekly = other ? 0 : weeklyGoal(v.group as MuscleGroup, goals);
    const goal = setGoal({ weeks }, weekly);
    const tracked = goal > 0;
    const met = tracked && v.sets >= goal;
    // Over 4 or 12 weeks, the weekly average: an average, so it can be a fraction.
    const avg = Math.round((v.sets / weeks) * 10) / 10;
    const perWeek =
      weeks > 1 && v.sets ? h('span', { class: 'muted small' }, `Avg: ${fmtNum(avg)} ${avg === 1 ? 'set' : 'sets'} a week`) : null;
    const unnamed =
      other
        ? h(
            'p',
            { class: 'muted small' },
            `No muscle group: ${v.exerciseIds.map((id) => exerciseById.get(id)!.name).join(', ')}. Pick one on the exercise’s page.`,
          )
        : null;
    if (editing && !other) {
      return h(
        'li',
        { class: 'volume-row' },
        h('div', { class: 'row-between' }, h('span', { class: 'volume-group' }, v.group), goalStepper(v.group as MuscleGroup)),
      );
    }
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
          tracked ? `${fmtNum(v.sets)}/${plural(goal, 'set')} · ${plural(v.reps, 'rep')}` : `${plural(v.sets, 'set')} · ${plural(v.reps, 'rep')}`,
        ),
      ),
      tracked &&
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
    const range = withoutTimeOff(volumeRange(chosen, today), settings.timeOff);
    const { from, to, weeks, daysOff } = range;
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
      editing
        ? h(
            'p',
            { class: 'muted small' },
            `Working sets to aim for each week. Over 4 or 12 weeks the goal is multiplied by the weeks. 0 means no goal. `,
            h('button', { class: 'link', type: 'button', onClick: resetGoals }, `Reset all to ${DEFAULT_WEEKLY_SET_GOAL}`),
          )
        : h(
            'p',
            { class: 'muted small' },
            daysOff
              ? weeks > 0
                ? `Each muscle has a weekly set goal, times ${fmtNum(weeks)} ${weeks === 1 ? 'week' : 'weeks'} here: ${daysOff} ${daysOff === 1 ? 'day' : 'days'} on a break ${daysOff === 1 ? 'is' : 'are'} left out. The bar fills as you get there.`
                : 'You were on a break the whole time, so there’s no goal here.'
              : `Each muscle has a weekly set goal${weeks > 1 ? `, times ${weeks} weeks here` : ''}. The bar fills as you get there.`,
          ),
      h('ul', { class: 'volume-list', 'aria-label': 'Sets and reps per muscle group' }, ...groups.map((g) => row(g, weeks))),
      h(
        'button',
        { class: 'link', type: 'button', onClick: toggleEditing },
        editing ? 'Done' : 'Edit goals',
      ),
    );
  }

  function toggleEditing(): void {
    editing = !editing;
    draw();
  }

  function resetGoals(): void {
    goals = {};
    saveGoals();
    draw();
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
