import { h } from '../dom';
import { lastTrainedLabel, todayISO } from '../format';
import { href } from '../router';
import { doneInDay, exercisesInDay, lastTrained, swapsOn } from '../split';
import { exerciseRow, lastSummary, latestByExercise, loadAll } from './parts';
import { exercisePicker } from './split';
import type { View } from './view';

/** One day of the split: its exercises in the user's order, ticked off as they're logged today. */
export async function dayView(dayId: string): Promise<View> {
  const { days, exercises, sessions, settings } = await loadAll();
  const day = days.find((d) => d.id === dayId);
  if (!day) {
    return {
      title: 'Not found',
      back: { name: 'home' },
      body: h(
        'div',
        { class: 'empty' },
        h('p', null, 'This day doesn’t exist any more.'),
        h('a', { class: 'button secondary', href: href({ name: 'home' }) }, 'Back'),
      ),
    };
  }

  const inDay = exercisesInDay(day, exercises);
  const today = todayISO();
  const done = doneInDay(day, sessions, today);
  const swaps = swapsOn(day, sessions, today);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const latest = latestByExercise(sessions);
  const doneCount = inDay.filter((e) => done.has(e.id)).length;

  const picker = h('section', { class: 'card stack', hidden: true }, h('h2', null, `Add to ${day.name}`), exercisePicker(day, exercises));
  const addButton = h(
    'button',
    {
      class: 'secondary',
      type: 'button',
      'aria-expanded': 'false',
      onClick: () => {
        picker.hidden = !picker.hidden;
        addButton.setAttribute('aria-expanded', String(!picker.hidden));
        if (!picker.hidden) picker.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      },
    },
    '+ Add exercises',
  );

  const body = h(
    'div',
    { class: 'stack' },
    h('p', { class: 'day-last' }, lastTrainedLabel(lastTrained(day, sessions, days))),
    inDay.length
      ? h(
          'p',
          { class: `day-progress${doneCount === inDay.length ? ' complete' : ''}`, role: 'status' },
          doneCount === inDay.length ? `All ${inDay.length} done today. Nice work.` : `${doneCount} of ${inDay.length} done today`,
        )
      : h('p', { class: 'muted' }, `No exercises in ${day.name} yet. Add the ones you do, then reorder them under Edit day.`),
    h(
      'ol',
      { class: 'exercise-list' },
      ...inDay.map((e, i) => {
        // Something stood in for it today: show that instead, just for today.
        const stand = byId.get(swaps.get(e.id) ?? '');
        if (stand) {
          return exerciseRow(stand, {
            route: { name: 'exercise', id: stand.id, dayId: day.id, swapFor: e.id },
            meta: lastSummary(latest.get(stand.id), settings),
            extra: `Instead of ${e.name}`,
            status: { done: true, label: String(i + 1) },
          });
        }
        return exerciseRow(e, {
          route: { name: 'exercise', id: e.id, dayId: day.id },
          meta: lastSummary(latest.get(e.id), settings),
          status: { done: done.has(e.id), label: String(i + 1) },
        });
      }),
    ),
    h('div', { class: 'row-gap' }, addButton, h('a', { class: 'button secondary', href: href({ name: 'splitDay', dayId: day.id }) }, 'Edit day')),
    picker,
  );
  return { title: day.name, back: { name: 'home' }, body };
}
