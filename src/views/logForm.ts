import { saveSession } from '../db';
import { errorMessage, h, svg, toast } from '../dom';
import { displaySets, fmtNum, formatDate, fromDisplay, isISODate, parseNumber, todayISO } from '../format';
import { newId } from '../id';
import { rerender } from '../router';
import { compareSet, detectPRs, newestFirst, round2, type PRKind } from '../stats';
import { clearDraft, loadDraft, requestPersistence, saveDraft, type DraftRow } from '../storage';
import type { Exercise, Session, SetEntry, Settings } from '../types';

const MAX_SETS = 30;
const MAX_REPS = 999;
const MAX_WEIGHT = 2000;
const SWIPE_DELETE_PX = 90;

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'heaviest weight',
  e1rm: 'best estimated 1RM',
  reps: 'most reps',
};

export interface LogForm {
  el: HTMLElement;
  /** Loads a past session into the form for correction. */
  edit(session: Session): void;
}

const plain = (n: number) => String(round2(n));
const rowsFrom = (sets: SetEntry[]): DraftRow[] =>
  sets.map((s) => ({ weight: plain(s.weight), reps: String(s.reps), done: false }));
const blankRow = (): DraftRow => ({ weight: '', reps: '', done: false });

/** `dayId`: the split day being trained; new sessions are tagged with it. */
export function logForm(exercise: Exercise, sessions: Session[], settings: Settings, dayId?: string): LogForm {
  const { unit, step } = settings;
  const today = todayISO();
  const history = newestFirst(sessions);
  const lastDisplay = history[0] ? displaySets(history[0].sets, unit) : [];
  const prefill = (): DraftRow[] => (lastDisplay.length ? rowsFrom(lastDisplay) : [blankRow()]);

  let editing: Session | null = null;
  let compareTo: SetEntry[] = lastDisplay;
  let rows: DraftRow[] = prefill();
  let date = today;
  let note = '';

  const draft = loadDraft(exercise.id, unit);
  if (draft && draft.rows.length) {
    rows = draft.rows;
    date = isISODate(draft.date) ? draft.date : today;
    note = draft.note ?? '';
  }

  // ---- Elements ----
  const heading = h('h2', null, 'Log today');
  const notice = h('div', { class: 'notice', hidden: !draft });
  // Shown until the first set is ticked, so it's clear what the tick buttons are for.
  const hint = h('p', { class: 'set-hint' }, 'Tap ✓ after each set to tick it off.');
  const updateHint = () => {
    hint.hidden = rows.some((r) => r.done);
  };
  const dateInput = h('input', { type: 'date', id: 'log-date', max: today, value: date, required: true });
  const list = h('ol', { class: 'sets', 'aria-label': 'Sets' });
  const noteInput = h('input', {
    type: 'text',
    id: 'log-note',
    maxlength: 200,
    placeholder: 'Note (optional), e.g. seat 4, felt easy',
    'aria-label': 'Note',
    value: note,
  });
  const error = h('p', { class: 'error', role: 'alert' });
  const saveButton = h('button', { class: 'primary', type: 'submit' }, 'Save session');
  const cancelButton = h('button', { class: 'secondary', type: 'button', hidden: true }, 'Cancel edit');

  /** For each row, the input boxes, so validation can flag them. */
  let inputs: { weight: HTMLInputElement; reps: HTMLInputElement }[] = [];

  function persistDraft(): void {
    if (editing) return;
    saveDraft(exercise.id, { unit, date, rows, note });
  }

  function deltaText(i: number): { text: string; trend: 'up' | 'down' | 'flat' | 'new' } | null {
    const row = rows[i]!;
    const weight = parseNumber(row.weight);
    const reps = parseNumber(row.reps);
    if (weight === null || reps === null) return null;
    const delta = compareSet(compareTo[i], { weight, reps });
    if (!delta) return compareTo.length ? { text: 'Extra set', trend: 'new' } : null;
    const parts: string[] = [];
    if (delta.weight) parts.push(`${delta.weight > 0 ? '+' : '−'}${fmtNum(Math.abs(delta.weight))} ${unit}`);
    if (delta.reps) parts.push(`${delta.reps > 0 ? '+' : '−'}${Math.abs(delta.reps)} rep${Math.abs(delta.reps) === 1 ? '' : 's'}`);
    if (!parts.length) return { text: 'Same as last time', trend: 'flat' };
    const up = delta.weight > 0 || (delta.weight === 0 && delta.reps > 0);
    const down = delta.weight < 0 || (delta.weight === 0 && delta.reps < 0);
    const trend = up && delta.reps >= 0 ? 'up' : down && delta.reps <= 0 ? 'down' : 'flat';
    const arrow = trend === 'up' ? '▲ ' : trend === 'down' ? '▼ ' : '';
    return { text: arrow + parts.join(', '), trend };
  }

  function rowEl(i: number): HTMLLIElement {
    const row = rows[i]!;
    const n = i + 1;
    const delta = h('span', { class: 'delta' });
    const updateDelta = () => {
      const d = deltaText(i);
      delta.textContent = d?.text ?? '';
      delta.dataset.trend = d?.trend ?? '';
    };

    const changed = () => {
      error.textContent = '';
      updateDelta();
      persistDraft();
    };

    const weight = h('input', {
      class: 'num',
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      enterkeyhint: 'next',
      placeholder: unit,
      value: row.weight,
      'aria-label': `Set ${n} weight in ${unit}`,
      onInput: () => {
        row.weight = weight.value;
        weight.removeAttribute('aria-invalid');
        changed();
      },
    });
    const reps = h('input', {
      class: 'num',
      type: 'text',
      inputmode: 'numeric',
      autocomplete: 'off',
      enterkeyhint: 'next',
      placeholder: 'reps',
      value: row.reps,
      'aria-label': `Set ${n} reps`,
      onInput: () => {
        row.reps = reps.value;
        reps.removeAttribute('aria-invalid');
        changed();
      },
    });
    inputs[i] = { weight, reps };

    const stepper = (input: HTMLInputElement, field: 'weight' | 'reps', amount: number, label: string) =>
      h(
        'button',
        {
          class: 'step',
          type: 'button',
          'aria-label': `${amount > 0 ? 'Increase' : 'Decrease'} set ${n} ${label}`,
          onClick: () => {
            const current = parseNumber(input.value) ?? 0;
            const next = Math.max(0, round2(current + amount));
            input.value = plain(next);
            row[field] = input.value;
            input.removeAttribute('aria-invalid');
            changed();
          },
        },
        amount > 0 ? '+' : '−',
      );

    // A tick box at the end of the row: an outlined circle with a faint tick,
    // stamped with the red seal once the set is done.
    const done = h(
      'button',
      {
        class: 'set-done',
        type: 'button',
        'aria-pressed': String(row.done),
        'aria-label': `Set ${n} done`,
        title: 'Tick when you finish the set',
        onClick: () => {
          row.done = !row.done;
          done.setAttribute('aria-pressed', String(row.done));
          updateHint();
          persistDraft();
        },
      },
      svg(
        'svg',
        { width: 20, height: 20, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        svg('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }),
      ),
    );

    const li = h(
      'li',
      { class: 'set-row' },
      h('span', { class: 'set-label', 'aria-hidden': 'true' }, String(n)),
      h('div', { class: 'stepper' }, stepper(weight, 'weight', -step, 'weight'), weight, stepper(weight, 'weight', step, 'weight')),
      h('div', { class: 'stepper reps' }, stepper(reps, 'reps', -1, 'reps'), reps, stepper(reps, 'reps', 1, 'reps')),
      done,
      delta,
    );
    enableSwipeToDelete(li, i);
    updateDelta();
    return li;
  }

  /** Swipe a row left to remove that set (as long as one set remains). */
  function enableSwipeToDelete(li: HTMLLIElement, i: number): void {
    let startX = 0;
    let dx = 0;
    let tracking = false;
    li.addEventListener('pointerdown', (e) => {
      if (rows.length < 2 || (e.target as Element).closest('input, button')) return;
      tracking = true;
      startX = e.clientX;
      dx = 0;
      li.setPointerCapture(e.pointerId);
    });
    li.addEventListener('pointermove', (e) => {
      if (!tracking) return;
      dx = Math.min(0, e.clientX - startX);
      li.style.transform = `translateX(${dx}px)`;
      li.classList.toggle('will-delete', dx < -SWIPE_DELETE_PX);
    });
    const end = () => {
      if (!tracking) return;
      tracking = false;
      li.style.transform = '';
      li.classList.remove('will-delete');
      if (dx < -SWIPE_DELETE_PX) {
        rows.splice(i, 1);
        renderRows();
        persistDraft();
        toast(`Removed set ${i + 1}`);
      }
    };
    li.addEventListener('pointerup', end);
    li.addEventListener('pointercancel', end);
  }

  function renderRows(): void {
    inputs = [];
    list.replaceChildren(...rows.map((_, i) => rowEl(i)));
    updateHint();
    removeButton.disabled = rows.length < 2;
    addButton.disabled = rows.length >= MAX_SETS;
  }

  const addButton = h(
    'button',
    {
      class: 'secondary',
      type: 'button',
      onClick: () => {
        const previous = rows[rows.length - 1];
        rows.push(previous ? { weight: previous.weight, reps: previous.reps, done: false } : blankRow());
        renderRows();
        persistDraft();
      },
    },
    '+ Add set',
  );
  const removeButton = h(
    'button',
    {
      class: 'secondary',
      type: 'button',
      onClick: () => {
        if (rows.length < 2) return;
        rows.pop();
        renderRows();
        persistDraft();
      },
    },
    '− Remove last',
  );

  function showDraftNotice(): void {
    notice.replaceChildren(
      h('span', null, 'Restored the sets you hadn’t saved yet.'),
      h(
        'button',
        {
          class: 'link',
          type: 'button',
          onClick: () => {
            clearDraft(exercise.id);
            reset();
          },
        },
        'Start over',
      ),
    );
  }
  if (draft) showDraftNotice();

  function reset(): void {
    editing = null;
    compareTo = lastDisplay;
    rows = prefill();
    date = today;
    note = '';
    dateInput.value = date;
    noteInput.value = '';
    heading.textContent = 'Log today';
    saveButton.textContent = 'Save session';
    cancelButton.hidden = true;
    notice.hidden = true;
    error.textContent = '';
    renderRows();
  }

  /** Checks every row; returns the sets in kg, or null after flagging problems. */
  function collect(): SetEntry[] | null {
    const sets: SetEntry[] = [];
    const problems: string[] = [];
    rows.forEach((row, i) => {
      const box = inputs[i]!;
      if (!row.weight.trim() && !row.reps.trim()) return; // an untouched blank row is ignored
      const weight = parseNumber(row.weight);
      const reps = parseNumber(row.reps);
      if (weight === null || weight > MAX_WEIGHT) {
        problems.push(`Set ${i + 1}: enter a weight (0 for bodyweight).`);
        box.weight.setAttribute('aria-invalid', 'true');
      }
      if (reps === null || !Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) {
        problems.push(`Set ${i + 1}: enter the reps as a whole number.`);
        box.reps.setAttribute('aria-invalid', 'true');
      }
      if (weight !== null && reps !== null) sets.push({ weight: fromDisplay(weight, unit), reps });
    });
    if (!problems.length && !sets.length) problems.push('Enter at least one set.');
    if (!isISODate(date) || date > today) problems.push('Choose a date that isn’t in the future.');
    if (problems.length) {
      error.textContent = problems.join(' ');
      return null;
    }
    return sets;
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const sets = collect();
    if (!sets) return;
    const now = new Date().toISOString();
    const trimmedNote = note.trim();
    const session: Session = editing
      ? { ...editing, date, sets, updatedAt: now }
      : { id: newId(), exerciseId: exercise.id, date, sets, createdAt: now, ...(dayId ? { dayId } : {}) };
    if (trimmedNote) session.note = trimmedNote;
    else delete session.note;

    saveButton.disabled = true;
    try {
      await saveSession(session);
    } catch (err) {
      error.textContent = `Couldn’t save: ${errorMessage(err)}`;
      saveButton.disabled = false;
      return;
    }
    if (!editing) clearDraft(exercise.id);
    void requestPersistence();

    const others = sessions.filter((s) => s.id !== session.id);
    const pr = detectPRs([...others, session]).get(session.id);
    toast(pr ? `Saved. New PR: ${PR_LABEL[pr[0]!]}!` : editing ? 'Session updated' : 'Saved');
    rerender(false);
  }

  dateInput.addEventListener('change', () => {
    date = dateInput.value;
    persistDraft();
  });
  noteInput.addEventListener('input', () => {
    note = noteInput.value;
    persistDraft();
  });
  cancelButton.addEventListener('click', reset);

  const el = h(
    'form',
    { class: 'card log-form', novalidate: true, onSubmit: submit },
    h('div', { class: 'row-between' }, heading, h('label', { class: 'date-field' }, h('span', { class: 'sr-only' }, 'Date'), dateInput)),
    notice,
    h(
      'div',
      { class: 'sets-head', 'aria-hidden': 'true' },
      h('span', null, 'Set'),
      h('span', null, `Weight (${unit})`),
      h('span', null, 'Reps'),
      h('span', null, 'Done'),
    ),
    hint,
    list,
    h('div', { class: 'row-gap' }, addButton, removeButton),
    noteInput,
    error,
    h('div', { class: 'row-gap' }, cancelButton, saveButton),
  );
  renderRows();

  return {
    el,
    edit(session: Session) {
      editing = session;
      const older = history.filter((s) => s.id !== session.id && (s.date < session.date || (s.date === session.date && s.createdAt < session.createdAt)));
      compareTo = older[0] ? displaySets(older[0].sets, unit) : [];
      rows = rowsFrom(displaySets(session.sets, unit));
      date = session.date;
      note = session.note ?? '';
      dateInput.value = date;
      noteInput.value = note;
      heading.textContent = `Edit ${formatDate(session.date)}`;
      saveButton.textContent = 'Update session';
      cancelButton.hidden = false;
      notice.hidden = true;
      error.textContent = '';
      renderRows();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  };
}
