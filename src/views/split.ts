import {
  DuplicateDayError,
  addDay,
  addExercisesToDayByName,
  deleteDay,
  renameDay,
  reorderDays,
  setDayExercises,
} from '../db';
import { MUSCLE_GROUPS, groupOf, kindForName, searchBank, type MuscleGroup } from '../catalog';
import { errorMessage, h, toast } from '../dom';
import { nameKey } from '../names';
import { go, href, rerender, type Route } from '../router';
import { sketchFor, sketchIcon } from '../sketches';
import { MAX_DAY_NAME_LENGTH, exercisesInDay, moveItem } from '../split';
import type { Exercise, SplitDay } from '../types';
import { groupChips, loadAll, moveButtons } from './parts';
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
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn danger',
            'aria-label': `Delete ${day.name}`,
            onClick: () => {
              if (!confirm(`Delete the day “${day.name}”? Its exercises and their history are kept.`)) return;
              void attempt(() => deleteDay(day.id), `Deleted ${day.name}`);
            },
          },
          '✕',
        ),
      );
    }),
  );
  const note = days.length ? h('p', { class: 'muted small' }, '✕ deletes the day. Its exercises and their history are kept.') : null;

  return h('div', { class: 'stack' }, days.length ? list : null, note, form, error);
}

/**
 * Search across the user's exercises (including any taken out of this day)
 * and the built-in bank; tick several, then add them to `day` in the order
 * ticked. A typed name that matches nothing can be created the same way.
 */
export function exercisePicker(day: SplitDay, exercises: Exercise[]): HTMLElement {
  const exclude = new Set(day.exerciseIds);
  /** nameKey -> display name, in the order ticked. Survives changing the search. */
  const chosen = new Map<string, string>();
  /** nameKey -> muscle group picked for a new exercise. */
  const groups = new Map<string, MuscleGroup>();
  const results = h('div', { class: 'pick-results' });
  const selected = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const addButton = h('button', { class: 'primary', type: 'button', disabled: true }, 'Add selected');
  /** Once something is ticked, sticks to the bottom of the screen so it's reachable without scrolling. */
  const bar = h('div', { class: 'pick-bar stack' }, selected, addButton);

  const update = (): void => {
    bar.classList.toggle('pick-bar--active', chosen.size > 0);
    addButton.disabled = chosen.size === 0;
    addButton.textContent = chosen.size ? `Add ${chosen.size} to ${day.name}` : 'Add selected';
    const names = [...chosen].map(([key, name]) => (groups.has(key) ? `${name} (${groups.get(key)})` : name));
    selected.textContent = chosen.size ? `Selected: ${names.join(', ')}` : '';
  };

  const row = (name: string, options: { label?: string; tag?: string; group?: MuscleGroup } = {}): HTMLLIElement => {
    const key = nameKey(name);
    const box = h('input', {
      type: 'checkbox',
      checked: chosen.has(key),
      onChange: () => {
        if (box.checked) chosen.set(key, name);
        else chosen.delete(key);
        update();
      },
    });
    return h(
      'li',
      null,
      h(
        'label',
        { class: 'pick-row' },
        box,
        h('span', { class: 'pick-name' }, options.label ?? name),
        options.tag && h('span', { class: 'pick-tag' }, options.tag),
        sketchIcon(sketchFor(name, options.group), 36),
      ),
    );
  };

  /** A made-up name: once ticked, asks which muscle group it trains (skippable). */
  const createRow = (name: string): HTMLLIElement => {
    const key = nameKey(name);
    const li = row(name, { label: `+ Create “${name}”`, group: groups.get(key) });
    if (kindForName(name) === 'cardio') return li;
    const ask = h(
      'div',
      { class: 'pick-group stack' },
      h('p', { class: 'field-label' }, `Which muscle group is ${name}?`),
      groupChips('Muscle group', groups.get(key), (g) => {
        groups.set(key, g);
        li.querySelector('.sketch')?.replaceWith(sketchIcon(sketchFor(name, g), 36));
        update();
      }),
      h('p', { class: 'muted small' }, 'Optional: it counts the sets in Volume. You can set it later on its page.'),
    );
    const show = (): void => {
      ask.hidden = !chosen.has(key);
    };
    li.addEventListener('change', show);
    show();
    li.append(ask);
    return li;
  };

  const section = (title: string, rows: HTMLLIElement[]): HTMLElement[] =>
    rows.length ? [h('h3', { class: 'pick-heading' }, title), h('ul', { class: 'pick-list' }, ...rows)] : [];

  function render(query: string): void {
    const { yours, bank, create } = searchBank(query, exercises, { exclude });
    const searching = query.trim() !== '';
    const parts = [
      ...section('Your exercises', yours.map((e) => row(e.name, { group: groupOf(e) }))),
      ...(searching
        ? section('From the bank', bank.map((b) => row(b.name, { tag: b.group })))
        : MUSCLE_GROUPS.flatMap((group) => section(group, bank.filter((b) => b.group === group).map((b) => row(b.name))))),
      ...(create ? section('New exercise', [createRow(create)]) : []),
    ];
    results.replaceChildren(
      ...(parts.length
        ? parts
        : [h('p', { class: 'muted pick-empty' }, searching ? 'Nothing matches.' : `Everything is already in ${day.name}.`)]),
    );
    results.scrollTop = 0;
  }

  const search = h('input', {
    type: 'search',
    class: 'search',
    placeholder: 'Search, or type a new exercise',
    'aria-label': 'Search exercises',
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'search',
    onInput: () => render(search.value),
    onKeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      search.blur(); // put the phone keyboard away so the results are visible
    },
  });

  addButton.addEventListener('click', () => {
    addButton.disabled = true;
    void attempt(() => addExercisesToDayByName(day.id, [...chosen.values()], groups), `Added to ${day.name}`).finally(update);
  });

  render('');
  update();
  return h('div', { class: 'stack' }, search, results, bar);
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

  const dayRoute: Route = { name: 'day', dayId: day.id };

  const body = h(
    'div',
    { class: 'stack' },
    h(
      'section',
      { class: 'card stack' },
      h('h2', null, 'Exercises, in order'),
      list,
      inDay.length > 0 && h('p', { class: 'muted small' }, '✕ only takes it out of this day. It keeps its history, and you can add it back below any time.'),
    ),
    h('section', { class: 'card stack' }, h('h2', null, 'Add exercises'), exercisePicker(day, exercises)),
    // Also down here, where you are after adding exercises.
    h('a', { class: 'button primary', href: href(dayRoute) }, `Done: go to ${day.name}`),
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
  // In the header, which stays put, so finishing never needs scrolling past the picker.
  const action = { label: 'Done', name: `Done: go to ${day.name}`, route: dayRoute };
  return { title: day.name, back: { name: 'split' }, action, body };
}
