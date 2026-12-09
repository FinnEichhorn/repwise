import { h } from '../dom';
import { lastTrainedLabel, todayISO } from '../format';
import { href, rerender, type Route } from '../router';
import { doneInDay, lastTrained, moveItem, swapsOn } from '../split';
import { clearTodayOrder, hasUnsavedDraft, loadTodayOrder, saveTodayOrder } from '../storage';
import type { Exercise, SplitDay } from '../types';
import { exerciseRow, lastSummary, latestByExercise, loadAll, moveButtons, todaysOrder } from './parts';
import { exercisePicker } from './split';
import type { View } from './view';

/** The day whose order is being changed for today, so a redraw keeps the ↑ / ↓ buttons showing. */
let ordering: string | null = null;

function setOrdering(dayId: string | null): void {
  ordering = dayId;
  void rerender(true);
}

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

  const today = todayISO();
  const done = doneInDay(day, sessions, today);
  const swaps = swapsOn(day, sessions, today);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  // Today's order, skipping any exercise that no longer exists.
  const order = todaysOrder(day).filter((id) => byId.has(id));
  const inDay = order.flatMap((id) => byId.get(id) ?? []);
  const changedToday = loadTodayOrder(day.id, today) !== null && order.join() !== day.exerciseIds.filter((id) => byId.has(id)).join();
  const isOrdering = ordering === day.id && inDay.length > 1;
  const move = (i: number, delta: number): void => {
    saveTodayOrder(day.id, today, moveItem(order, i, delta));
    void rerender(true);
  };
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
    isOrdering && h('p', { class: 'muted small' }, `Move exercises up or down for today’s workout. ${day.name} goes back to its usual order tomorrow; to change it for good, use Edit day.`),
    h(
      'ol',
      { class: `exercise-list${isOrdering ? ' ordering' : ''}` },
      ...inDay.map((e, i) => {
        // Something stood in for it today: show that instead, just for today.
        const stand = byId.get(swaps.get(e.id) ?? '');
        const row = stand
          ? exerciseRow(stand, {
              route: { name: 'exercise', id: stand.id, dayId: day.id, swapFor: e.id },
              meta: lastSummary(latest.get(stand.id), settings),
              extra: `Instead of ${e.name}`,
              status: { done: true, label: String(i + 1) },
            })
          : exerciseRow(e, {
              route: { name: 'exercise', id: e.id, dayId: day.id },
              meta: lastSummary(latest.get(e.id), settings),
              status: { done: done.has(e.id), label: String(i + 1) },
            });
        if (isOrdering) row.append(moveButtons((stand ?? e).name, i, inDay.length, (delta) => move(i, delta)));
        return row;
      }),
    ),
    isOrdering
      ? h(
          'div',
          { class: 'row-gap' },
          h('button', { class: 'primary', type: 'button', onClick: () => setOrdering(null) }, 'Done'),
          changedToday &&
            h(
              'button',
              { class: 'secondary', type: 'button', onClick: () => {
                  clearTodayOrder(day.id);
                  void rerender(true);
                } },
              'Back to usual order',
            ),
        )
      : h(
          'div',
          { class: 'row-gap' },
          addButton,
          inDay.length > 1 &&
            h('button', { class: 'secondary', type: 'button', onClick: () => setOrdering(day.id) }, 'Change today’s order'),
          h('a', { class: 'button secondary', href: href({ name: 'splitDay', dayId: day.id }) }, 'Edit day'),
        ),
    picker,
    unsavedCard(day, inDay, swaps, byId),
  );
  return { title: day.name, back: { name: 'home' }, body };
}

/**
 * "Not saved yet": exercises in the day with sets typed or ticked but not
 * saved, each a button that opens it, so a workout isn't left half-logged.
 */
function unsavedCard(day: SplitDay, inDay: readonly Exercise[], swaps: ReadonlyMap<string, string>, byId: ReadonlyMap<string, Exercise>): HTMLElement | null {
  const open: { exercise: Exercise; route: Route }[] = [];
  for (const e of inDay) {
    const stand = byId.get(swaps.get(e.id) ?? '');
    if (stand && hasUnsavedDraft(stand.id)) open.push({ exercise: stand, route: { name: 'exercise', id: stand.id, dayId: day.id, swapFor: e.id } });
    if (hasUnsavedDraft(e.id)) open.push({ exercise: e, route: { name: 'exercise', id: e.id, dayId: day.id } });
  }
  if (!open.length) return null;
  return h(
    'section',
    { class: 'card stack unsaved-card', 'aria-label': 'Not saved yet' },
    h('h2', null, 'Not saved yet'),
    h('p', { class: 'muted' }, open.length === 1 ? 'You started this one but didn’t save it.' : 'You started these but didn’t save them.'),
    ...open.map(({ exercise, route }) => h('a', { class: 'button secondary', href: href(route) }, `${exercise.name} →`)),
  );
}
