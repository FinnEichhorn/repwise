import {
  DuplicateDayError,
  addDay,
  addExercisesToDay,
  deleteDay,
  renameDay,
  reorderDays,
  setDayExercises,
} from '../db';
import { errorMessage, h, toast } from '../dom';
import { go, href, rerender } from '../router';
import { MAX_DAY_NAME_LENGTH, exercisesInDay, moveItem } from '../split';
import type { Exercise, SplitDay } from '../types';
import { byName, loadAll, moveButtons } from './parts';
import type { View } from './view';

async function attempt(action: () => Promise<unknown>, success?: string): Promise<void> {
  try {
    await action();
    if (success) toast(success);
    await rerender(true);
  } catch (error) {
    toast(errorMessage(error));
  }
}

const NEW_DAY_ID = 'new-day';

function showDayError(message: string): void {
  const input = document.getElementById(NEW_DAY_ID) as HTMLInputElement | null;
  const error = document.getElementById('new-day-error');
  if (error) error.textContent = message;
  input?.setAttribute('aria-invalid', 'true');
  // The inline message can sit behind the phone keyboard, so say it in a toast too.
  toast(message);
}

let adding = false;

/**
 * Adds whatever is typed in the new-day box. Returns false if a typed name
 * couldn't be added (the reason is shown), true otherwise, including when
 * the box is empty. Every "Done" calls this first, so a typed day is never
 * silently dropped.
 */
export async function savePendingDay(): Promise<boolean> {
  const input = document.getElementById(NEW_DAY_ID) as HTMLInputElement | null;
  const name = input?.value.trim() ?? '';
  if (!name) return true;
  if (adding) return false;
  adding = true;
  try {
    await addDay(name);
    if (input) input.value = '';
    return true;
  } catch (err) {
    showDayError(err instanceof DuplicateDayError ? err.message : errorMessage(err));
    return false;
  } finally {
    adding = false;
  }
}

/**
 * The list of days with add / rename / reorder / delete. Used on the Edit
 * split screen and for first-time setup.
 */
export function daysEditor(days: SplitDay[], exercises: Exercise[]): HTMLElement {
  const add = async (): Promise<void> => {
    if (!input.value.trim()) {
      showDayError('Type a name for the day first.');
      return;
    }
    if (!(await savePendingDay())) return;
    await rerender(true);
    // Keep the box (and its Add button) in view above the keyboard for the next name.
    const next = document.getElementById(NEW_DAY_ID);
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'center' });
  };

  const input = h('input', {
    type: 'text',
    id: NEW_DAY_ID,
    maxlength: MAX_DAY_NAME_LENGTH,
    placeholder: 'Day name',
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'enter',
    'aria-label': 'New day name',
    'aria-describedby': 'new-day-error',
    'data-autofocus': days.length === 0 ? true : undefined,
    onInput: () => {
      error.textContent = '';
      input.removeAttribute('aria-invalid');
    },
    // Some phone keyboards don't submit the form from their return key; handle it directly.
    onKeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      void add();
    },
    onFocus: () => setTimeout(() => input.scrollIntoView({ block: 'center' }), 300),
  });
  const error = h('p', { class: 'error', role: 'alert', id: 'new-day-error' });

  const form = h(
    'form',
    {
      class: 'add-row',
      onSubmit: (e: SubmitEvent) => {
        e.preventDefault();
        void add();
      },
    },
    input,
    h('button', { class: 'secondary', type: 'submit' }, 'Add day'),
  );

  const known = new Set(exercises.map((e) => e.id));
  const list = h(
    'ol',
    { class: 'edit-list' },
    ...days.map((day, i) => {
      const count = day.exerciseIds.filter((id) => known.has(id)).length;
      return h(
        'li',
        null,
        h(
          'a',
          { class: 'edit-main', href: href({ name: 'splitDay', dayId: day.id }) },
          h('span', { class: 'edit-name' }, day.name),
          h('span', { class: 'muted small' }, `${count} exercise${count === 1 ? '' : 's'} · edit ›`),
        ),
        moveButtons(day.name, i, days.length, (delta) =>
          attempt(() => reorderDays(moveItem(days, i, delta).map((d) => d.id))),
        ),
      );
    }),
  );

  return h('div', { class: 'stack' }, days.length ? list : null, form, error);
}

/** Checklist of exercises not yet in `day`, with "Add selected". */
export function exercisePicker(day: SplitDay, exercises: Exercise[]): HTMLElement {
  const candidates = exercises.filter((e) => !day.exerciseIds.includes(e.id)).sort(byName);
  const newLink = h('a', { class: 'button secondary', href: href({ name: 'new', dayId: day.id }) }, '+ New exercise');
  if (!candidates.length) {
    return h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, exercises.length ? `All your exercises are already in ${day.name}.` : 'You haven’t created any exercises yet.'),
      newLink,
    );
  }
  const chosen = new Set<string>();
  const addButton = h('button', { class: 'primary', type: 'button', disabled: true }, 'Add selected');
  const update = () => {
    addButton.disabled = chosen.size === 0;
    addButton.textContent = chosen.size ? `Add ${chosen.size} to ${day.name}` : 'Add selected';
  };
  addButton.addEventListener('click', () =>
    attempt(
      // Keep the alphabetical order of the list for what gets appended.
      () => addExercisesToDay(day.id, candidates.filter((e) => chosen.has(e.id)).map((e) => e.id)),
      `Added to ${day.name}`,
    ),
  );
  return h(
    'div',
    { class: 'stack' },
    h(
      'ul',
      { class: 'pick-list' },
      ...candidates.map((exercise) => {
        const box = h('input', {
          type: 'checkbox',
          onChange: () => {
            if (box.checked) chosen.add(exercise.id);
            else chosen.delete(exercise.id);
            update();
          },
        });
        return h('li', null, h('label', { class: 'pick-row' }, box, h('span', null, exercise.name)));
      }),
    ),
    addButton,
    newLink,
  );
}

export async function splitView(): Promise<View> {
  const { days, exercises } = await loadAll();
  return {
    title: 'Edit split',
    back: { name: 'home' },
    body: h(
      'div',
      { class: 'stack' },
      h(
        'section',
        { class: 'card stack' },
        h('h2', null, 'Your days'),
        h('p', { class: 'muted' }, 'In the order you train them. Name them anything. Tap a day to choose its exercises.'),
        daysEditor(days, exercises),
      ),
      h(
        'button',
        {
          class: 'primary',
          type: 'button',
          onClick: async () => {
            if (await savePendingDay()) go({ name: 'home' });
          },
        },
        'Done',
      ),
    ),
  };
}

export async function splitDayView(dayId: string): Promise<View> {
  const { days, exercises } = await loadAll();
  const day = days.find((d) => d.id === dayId);
  if (!day) {
    return {
      title: 'Not found',
      back: { name: 'split' },
      body: h('div', { class: 'empty' }, h('p', null, 'This day doesn’t exist any more.')),
    };
  }

  const inDay = exercisesInDay(day, exercises);
  const ids = inDay.map((e) => e.id);
  const list = inDay.length
    ? h(
        'ol',
        { class: 'edit-list' },
        ...inDay.map((exercise, i) =>
          h(
            'li',
            null,
            h('span', { class: 'edit-main' }, h('span', { class: 'edit-name' }, `${i + 1}. ${exercise.name}`)),
            moveButtons(exercise.name, i, inDay.length, (delta) => attempt(() => setDayExercises(day.id, moveItem(ids, i, delta)))),
            h(
              'button',
              {
                type: 'button',
                class: 'icon-btn danger',
                'aria-label': `Remove ${exercise.name} from ${day.name}`,
                onClick: () =>
                  attempt(
                    () => setDayExercises(day.id, ids.filter((id) => id !== exercise.id)),
                    `Removed ${exercise.name} from ${day.name}`,
                  ),
              },
              '✕',
            ),
          ),
        ),
      )
    : h('p', { class: 'muted' }, 'No exercises in this day yet.');

  const body = h(
    'div',
    { class: 'stack' },
    h(
      'section',
      { class: 'card stack' },
      h('h2', null, 'Exercises, in order'),
      list,
      inDay.length > 1 && h('p', { class: 'muted small' }, 'Removing an exercise from a day keeps its history.'),
    ),
    h('section', { class: 'card stack' }, h('h2', null, 'Add exercises'), exercisePicker(day, exercises)),
    h('a', { class: 'button primary', href: href({ name: 'day', dayId: day.id }) }, `Done: go to ${day.name}`),
    h(
      'section',
      { class: 'manage row-gap' },
      h(
        'button',
        {
          class: 'secondary',
          type: 'button',
          onClick: () => {
            const name = prompt('Rename day', day.name);
            if (name === null || name.trim() === day.name) return;
            void attempt(() => renameDay(day.id, name), 'Renamed');
          },
        },
        'Rename day',
      ),
      h(
        'button',
        {
          class: 'secondary danger',
          type: 'button',
          onClick: async () => {
            if (!confirm(`Delete the day “${day.name}”? Its exercises and their history are kept.`)) return;
            try {
              await deleteDay(day.id);
              toast(`Deleted ${day.name}`);
              go({ name: 'split' });
            } catch (error) {
              toast(errorMessage(error));
            }
          },
        },
        'Delete day',
      ),
    ),
  );
  return { title: day.name, back: { name: 'split' }, body };
}
