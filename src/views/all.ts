import { searchBank, type BankEntry } from '../catalog';
import { DuplicateExerciseError, addExercise } from '../db';
import { sketchFor, sketchIcon } from '../sketches';
import { errorMessage, h, toast } from '../dom';
import { nameKey } from '../names';
import { go, href } from '../router';
import { daysContaining } from '../split';
import type { Exercise } from '../types';
import { lastSummary, latestByExercise, type AppData, exerciseRow } from './parts';

/** Opens the exercise with this name, creating it first if it's new. */
async function openOrCreate(name: string): Promise<void> {
  try {
    const exercise = await addExercise(name);
    go({ name: 'exercise', id: exercise.id });
  } catch (error) {
    if (error instanceof DuplicateExerciseError) go({ name: 'exercise', id: error.existing.id });
    else toast(errorMessage(error));
  }
}

/** Every exercise A–Z with search; typing a new name offers to create it. */
export function allExercisesList(data: AppData): HTMLElement {
  const { exercises, sessions, days, settings } = data;
  const latest = latestByExercise(sessions);

  const list = h('ul', { class: 'exercise-list' });
  const bankList = h('ul', { class: 'exercise-list' });
  const bankSection = h('div', { hidden: true }, h('h3', { class: 'pick-heading' }, 'From the bank'), bankList);
  const noMatch = h('div', { class: 'no-match', hidden: true });

  const dayLabel = (e: Exercise): string | undefined => {
    if (!days.length) return undefined;
    const names = daysContaining(e.id, days).map((d) => d.name);
    return names.length ? names.join(' · ') : 'Not in a day';
  };

  /** A bank exercise: tapping it adds it to the user's exercises and opens it. */
  const bankRow = (entry: BankEntry): HTMLLIElement =>
    h(
      'li',
      null,
      h(
        'button',
        { type: 'button', class: 'exercise-link bank-link', onClick: () => openOrCreate(entry.name) },
        h(
          'span',
          { class: 'ex-text' },
          h('span', { class: 'exercise-name' }, entry.name),
          h('span', { class: 'exercise-meta' }, `${entry.group} · tap to add`),
        ),
        sketchIcon(sketchFor(entry.name), 36),
      ),
    );

  function render(query: string): void {
    const searching = query.trim() !== '';
    const { yours, bank, create } = searchBank(query, exercises);
    list.replaceChildren(
      ...yours.map((e) =>
        exerciseRow(e, { route: { name: 'exercise', id: e.id }, meta: lastSummary(latest.get(e.id), settings), extra: dayLabel(e) }),
      ),
    );
    list.hidden = !yours.length;
    // The bank only shows while searching, so the unsearched list is just the user's own.
    bankList.replaceChildren(...(searching ? bank.map(bankRow) : []));
    bankSection.hidden = !bankList.childElementCount;
    noMatch.hidden = !create;
    noMatch.replaceChildren(
      h('button', { class: 'secondary', type: 'button', onClick: () => openOrCreate(query) }, `+ Add "${create ?? ''}"`),
    );
  }

  const search = h('input', {
    type: 'search',
    class: 'search',
    placeholder: 'Find or add an exercise',
    'aria-label': 'Find or add an exercise',
    autocomplete: 'off',
    enterkeyhint: 'go',
    onInput: () => render(search.value),
    onKeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !search.value.trim()) return;
      const key = nameKey(search.value);
      const { yours, bank } = searchBank(search.value, exercises);
      const mine = yours.find((x) => x.nameKey === key) ?? (yours.length === 1 && !bank.length ? yours[0] : undefined);
      const fromBank = bank.find((b) => nameKey(b.name) === key) ?? (bank.length === 1 && !yours.length ? bank[0] : undefined);
      if (mine) go({ name: 'exercise', id: mine.id });
      else if (fromBank) void openOrCreate(fromBank.name);
      else if (!yours.length && !bank.length) void openOrCreate(search.value);
    },
  });
  render('');

  if (!exercises.length) {
    return h(
      'div',
      { class: 'stack' },
      h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, 'No exercises yet'), h('p', null, 'Search for the first one you’re doing today.')),
      search,
      bankSection,
      noMatch,
      h('a', { class: 'button primary', href: href({ name: 'new' }) }, '+ New exercise'),
    );
  }
  return h(
    'div',
    { class: 'stack' },
    search,
    list,
    bankSection,
    noMatch,
    h('a', { class: 'button primary', href: href({ name: 'new' }) }, '+ New exercise'),
  );
}
