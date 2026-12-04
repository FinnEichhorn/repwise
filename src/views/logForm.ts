import { saveSession, setCardioLog } from '../db';
import { clearOnFocus, errorMessage, h, svg, toast } from '../dom';
import {
  DISTANCE_UNIT,
  SPEED_UNIT,
  displayCardio,
  displaySets,
  fmtNum,
  formatDate,
  formatDuration,
  fromDisplay,
  isISODate,
  parseDuration,
  parseNumber,
  plainDuration,
  todayISO,
} from '../format';
import { newId } from '../id';
import { platePanel } from './plates';
import { startRest } from './restTimer';
import { rerender } from '../router';
import { compareCardio, compareSet, detectPRs, newestFirst, partDistance, round2, speedOver, type PRKind } from '../stats';
import { clearDraft, loadDraft, requestPersistence, saveDraft, type DraftRow } from '../storage';
import {
  cardioLogOf,
  isCardio,
  type CardioEntry,
  type CardioLog,
  type Exercise,
  type Session,
  type SetEntry,
  type Settings,
} from '../types';

const MAX_SETS = 30;
const MAX_REPS = 999;
const MAX_WEIGHT = 2000;
/** In km/h. */
const MAX_SPEED = 100;
/** In km. */
const MAX_DISTANCE = 1000;
const MAX_SECONDS = 24 * 3600;
const SPEED_STEP = 0.5;
const DISTANCE_STEP = 0.5;
const SWIPE_DELETE_PX = 90;

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'heaviest weight',
  e1rm: 'best estimated 1RM',
  reps: 'most reps',
  distance: 'farthest distance',
  time: 'longest session',
  speed: 'fastest speed',
};

export interface LogForm {
  el: HTMLElement;
  /** Loads a past session into the form for correction. */
  edit(session: Session): void;
}

type Trend = 'up' | 'down' | 'flat' | 'new';

/** One of the two boxes in a row. */
interface Field {
  /** Column heading. */
  head: string;
  placeholder: string;
  inputmode: 'decimal' | 'numeric';
  /** Box label after "Set 2 ", e.g. "weight in kg". */
  label: string;
  /** Stepper label after "Increase set 2 ", e.g. "weight". */
  stepLabel: string;
  /** The text one step up or down from what's typed. */
  bump(text: string, up: boolean): string;
}

/**
 * What a row of the form holds: a strength set (weight × reps) or a part of
 * a cardio session (time and speed). Entries here are in the display unit.
 */
interface RowKind<E> {
  fields: [Field, Field];
  /** What a row is called: "set" or "part". */
  noun: string;
  hint: string;
  notePlaceholder: string;
  /** A session's entries, in the display unit. */
  entries(session: Session): E[];
  values(entry: E): [string, string];
  /** Reads a row; any problems name the box (0 or 1) to flag. */
  read(values: [string, string], n: number): { entry: E | null; problems: [0 | 1, string][] };
  /** How this row compares with the same row last time. */
  delta(previous: E, current: E): { text: string; trend: Trend };
  /** The session fields to save, converted to the stored units. */
  store(entries: E[]): Pick<Session, 'sets' | 'cardio'>;
  /** Strength only: offer the plate calculator for the weights typed. */
  plates?: true;
  /** Strength only: reading and setting the warm-up mark. */
  warmup?: { of(entry: E): boolean; mark(entry: E, on: boolean): E };
}

/** Set while switching speed/distance, so the redrawn form doesn't announce its own draft as restored. */
let switchedLogBy: string | null = null;

/** Cardio only: the choice between asking for speed or for distance. */
interface LogBy<E> {
  current: CardioLog;
  /** The rows for each choice. */
  kinds: Record<CardioLog, RowKind<E>>;
}

const plain = (n: number) => String(round2(n));
const signed = (n: number) => (n > 0 ? '+' : '−');

/** Ahead when the main number went up, or held while the second one went up. */
function trendOf(main: number, second: number): Trend {
  const up = main > 0 || (main === 0 && second > 0);
  const down = main < 0 || (main === 0 && second < 0);
  return up && second >= 0 ? 'up' : down && second <= 0 ? 'down' : 'flat';
}

function describe(parts: string[], trend: Trend): { text: string; trend: Trend } {
  if (!parts.length) return { text: 'Same as last time', trend: 'flat' };
  const arrow = trend === 'up' ? '▲ ' : trend === 'down' ? '▼ ' : '';
  return { text: arrow + parts.join(', '), trend };
}

function numberBump(step: number): Field['bump'] {
  return (text, up) => plain(Math.max(0, round2((parseNumber(text) ?? 0) + (up ? step : -step))));
}

function strengthRows({ unit, step }: Settings): RowKind<SetEntry> {
  return {
    fields: [
      { head: `Weight (${unit})`, placeholder: unit, inputmode: 'decimal', label: `weight in ${unit}`, stepLabel: 'weight', bump: numberBump(step) },
      { head: 'Reps', placeholder: 'reps', inputmode: 'numeric', label: 'reps', stepLabel: 'reps', bump: numberBump(1) },
    ],
    noun: 'set',
    hint: 'Tap ✓ after each set to tick it off. Tap a set’s number to mark it as a warm-up. Swipe a set left to delete it.',
    plates: true,
    notePlaceholder: 'Note (optional), e.g. seat 4, felt easy',
    entries: (session) => displaySets(session.sets, unit),
    values: (s) => [plain(s.weight), String(s.reps)],
    read([weightText, repsText], n) {
      const problems: [0 | 1, string][] = [];
      const weight = parseNumber(weightText);
      const reps = parseNumber(repsText);
      if (weight === null || weight > MAX_WEIGHT) problems.push([0, `Set ${n}: enter a weight (0 for bodyweight).`]);
      if (reps === null || !Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) {
        problems.push([1, `Set ${n}: enter the reps as a whole number.`]);
      }
      return { entry: weight !== null && reps !== null ? { weight, reps } : null, problems };
    },
    delta(previous, current) {
      const d = compareSet(previous, current)!;
      const parts: string[] = [];
      if (d.weight) parts.push(`${signed(d.weight)}${fmtNum(Math.abs(d.weight))} ${unit}`);
      if (d.reps) parts.push(`${signed(d.reps)}${Math.abs(d.reps)} rep${Math.abs(d.reps) === 1 ? '' : 's'}`);
      return describe(parts, trendOf(d.weight, d.reps));
    },
    store: (entries) => ({
      sets: entries.map((s) => ({ weight: fromDisplay(s.weight, unit), reps: s.reps, ...(s.warmup ? { warmup: true as const } : {}) })),
    }),
    warmup: {
      of: (s) => !!s.warmup,
      mark: (s, on) => (on ? { weight: s.weight, reps: s.reps, warmup: true } : { weight: s.weight, reps: s.reps }),
    },
  };
}

const timeField: Field = {
  head: 'Time (min)',
  placeholder: 'min',
  inputmode: 'decimal',
  label: 'time in minutes',
  stepLabel: 'time',
  bump: (text, up) => plainDuration(Math.max(0, (parseDuration(text) ?? 0) + (up ? 60 : -60))),
};

/** The time box of a cardio row, and the problem with it if there is one. */
function readTime(text: string, n: number): { seconds: number | null; problem?: [0, string] } {
  const seconds = parseDuration(text);
  return seconds === null || seconds <= 0 || seconds > MAX_SECONDS
    ? { seconds, problem: [0, `Part ${n}: enter the time in minutes, e.g. 30 or 25:30.`] }
    : { seconds };
}

/** Time and speed: a treadmill, or a bike with a speed readout. */
function cardioRows(): RowKind<CardioEntry> {
  const su = SPEED_UNIT;
  return {
    fields: [
      timeField,
      { head: `Speed (${su})`, placeholder: su, inputmode: 'decimal', label: `speed in ${su}`, stepLabel: 'speed', bump: numberBump(SPEED_STEP) },
    ],
    noun: 'part',
    hint: 'Tap ✓ when each part is done. Add a part for a warm-up or a change of speed.',
    notePlaceholder: 'Note (optional), e.g. incline 3, felt easy',
    entries: (session) => displayCardio(session.cardio ?? []),
    values: (e) => [plainDuration(e.seconds), e.speed ? plain(e.speed) : ''],
    read([timeText, speedText], n) {
      const problems: [0 | 1, string][] = [];
      const { seconds, problem } = readTime(timeText, n);
      if (problem) problems.push(problem);
      // No speed is fine (a stair climber has none); it's kept as 0.
      const speed = speedText.trim() ? parseNumber(speedText) : 0;
      if (speed === null || speed > MAX_SPEED) problems.push([1, `Part ${n}: enter the speed, or leave it empty.`]);
      return { entry: seconds !== null && speed !== null ? { seconds, speed } : null, problems };
    },
    delta(previous, current) {
      const d = compareCardio(previous, current)!;
      const parts: string[] = [];
      if (d.speed) parts.push(`${signed(d.speed)}${fmtNum(Math.abs(d.speed))} ${su}`);
      if (d.seconds) parts.push(`${signed(d.seconds)}${formatDuration(Math.abs(d.seconds))}`);
      return describe(parts, trendOf(d.speed, d.seconds));
    },
    store: (entries) => ({ sets: [], cardio: entries.map((e) => ({ seconds: e.seconds, speed: e.speed })) }),
  };
}

/** Time and distance: an outdoor run or ride. The speed is worked out and kept alongside. */
function distanceRows(): RowKind<CardioEntry> {
  const du = DISTANCE_UNIT;
  const su = SPEED_UNIT;
  return {
    fields: [
      timeField,
      { head: `Distance (${du})`, placeholder: du, inputmode: 'decimal', label: `distance in ${du}`, stepLabel: 'distance', bump: numberBump(DISTANCE_STEP) },
    ],
    noun: 'part',
    hint: 'Tap ✓ when each part is done. Add a part for a warm-up or a second leg.',
    notePlaceholder: 'Note (optional), e.g. hilly route, windy',
    entries: (session) => displayCardio(session.cardio ?? []),
    // A part logged by speed shows the distance it works out to.
    values: (e) => {
      const distance = partDistance(e);
      return [plainDuration(e.seconds), distance > 0 ? plain(distance) : ''];
    },
    read([timeText, distanceText], n) {
      const problems: [0 | 1, string][] = [];
      const { seconds, problem } = readTime(timeText, n);
      if (problem) problems.push(problem);
      // No distance is fine too; the part is kept as time only.
      const distance = distanceText.trim() ? parseNumber(distanceText) : 0;
      if (distance === null || distance > MAX_DISTANCE) problems.push([1, `Part ${n}: enter the distance, or leave it empty.`]);
      if (seconds === null || distance === null) return { entry: null, problems };
      const entry: CardioEntry = distance > 0 ? { seconds, speed: speedOver(distance, seconds), distance } : { seconds, speed: 0 };
      return { entry, problems };
    },
    delta(previous, current) {
      const d = compareCardio(previous, current)!;
      const parts: string[] = [];
      if (d.distance) parts.push(`${signed(d.distance)}${fmtNum(Math.abs(d.distance))} ${du}`);
      if (d.seconds) parts.push(`${signed(d.seconds)}${formatDuration(Math.abs(d.seconds))}`);
      // Farther is ahead, and so is the same distance in less time.
      const faster = Math.abs(d.speed) >= 0.05 ? d.speed : 0;
      if (!d.distance && faster) parts.push(`${signed(faster)}${fmtNum(Math.abs(faster))} ${su}`);
      return describe(parts, trendOf(d.distance, faster));
    },
    store: (entries) => ({
      sets: [],
      cardio: entries.map((e) =>
        e.distance
          ? { seconds: e.seconds, speed: e.speed, distance: e.distance }
          : { seconds: e.seconds, speed: 0 },
      ),
    }),
  };
}

/** What new sessions are tagged with: the split day being trained, and the exercise this one stands in for. */
export type SessionTag = Pick<Session, 'dayId' | 'swappedFrom'>;

/** Only the tags that apply: a stand-in is always logged under a day. */
function tagFields({ dayId, swappedFrom }: SessionTag): SessionTag {
  if (!dayId) return {};
  return swappedFrom ? { dayId, swappedFrom } : { dayId };
}

export function logForm(exercise: Exercise, sessions: Session[], settings: Settings, tag: SessionTag = {}): LogForm {
  if (!isCardio(exercise)) return buildForm(strengthRows(settings), exercise, sessions, settings, tag);
  const logBy: LogBy<CardioEntry> = {
    current: cardioLogOf(exercise),
    kinds: { speed: cardioRows(), distance: distanceRows() },
  };
  return buildForm(logBy.kinds[logBy.current], exercise, sessions, settings, tag, logBy);
}

function buildForm<E>(
  kind: RowKind<E>,
  exercise: Exercise,
  sessions: Session[],
  settings: Settings,
  tag: SessionTag,
  logBy?: LogBy<E>,
): LogForm {
  const { unit } = settings;
  const { noun } = kind;
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);
  const today = todayISO();
  const history = newestFirst(sessions);
  const lastDisplay = history[0] ? kind.entries(history[0]) : [];
  const isWarmup = (e: E): boolean => kind.warmup?.of(e) ?? false;
  const rowsFrom = (entries: E[]): DraftRow[] =>
    entries.map((e) => (isWarmup(e) ? { values: kind.values(e), done: false, warmup: true } : { values: kind.values(e), done: false }));
  const blankRow = (): DraftRow => ({ values: ['', ''], done: false });
  const prefill = (): DraftRow[] => (lastDisplay.length ? rowsFrom(lastDisplay) : [blankRow()]);

  let editing: Session | null = null;
  let compareTo: E[] = lastDisplay;
  let rows: DraftRow[] = prefill();
  let date = today;
  let note = '';

  const exerciseKind = exercise.kind ?? 'strength';
  const cardioLog = logBy?.current;
  const draft = loadDraft(exercise.id, unit, exerciseKind, cardioLog);
  /** Whether there's a draft to carry over when switching between speed and distance. */
  let drafted = !!draft;
  const justSwitched = switchedLogBy === exercise.id;
  switchedLogBy = null;
  if (draft && draft.rows.length) {
    rows = draft.rows;
    date = isISODate(draft.date) ? draft.date : today;
    note = draft.note ?? '';
  }

  // ---- Elements ----
  const heading = h('h2', null, 'Log today');
  const notice = h('div', { class: 'notice', hidden: !draft || justSwitched });
  // Shown until the first row is ticked, so it's clear what the tick buttons are for.
  const hint = h('p', { class: 'set-hint' }, kind.hint);
  const updateHint = () => {
    hint.hidden = rows.some((r) => r.done);
  };
  const dateInput = h('input', { type: 'date', id: 'log-date', max: today, value: date, required: true });
  const list = h('ol', { class: 'sets', 'aria-label': `${Noun}s` });
  const noteInput = h('input', {
    type: 'text',
    id: 'log-note',
    maxlength: 200,
    placeholder: kind.notePlaceholder,
    'aria-label': 'Note',
    value: note,
  });
  const error = h('p', { class: 'error', role: 'alert' });
  /** The row "Put in set" fills: the first one not ticked yet, or the last. */
  const plateTarget = () => {
    const i = rows.findIndex((r) => !r.done);
    return i === -1 ? rows.length - 1 : i;
  };
  const plates = kind.plates
    ? platePanel(exercise.id, unit, (weight) => {
        const i = plateTarget();
        rows[i]!.values[0] = plain(weight);
        error.textContent = '';
        renderRows();
        persistDraft();
      })
    : null;
  const updatePlates = () => plates?.update(plateTarget() + 1);
  const saveButton = h('button', { class: 'primary', type: 'submit' }, 'Save session');
  const cancelButton = h('button', { class: 'secondary', type: 'button', hidden: true }, 'Cancel edit');

  /** For each row, its two input boxes, so validation can flag them. */
  let inputs: [HTMLInputElement, HTMLInputElement][] = [];

  function persistDraft(): void {
    if (editing) return;
    drafted = true;
    saveDraft(exercise.id, { unit, kind: exerciseKind, ...(cardioLog ? { cardioLog } : {}), date, rows, note });
  }

  /**
   * Speed | Distance, for cardio. Switching keeps what's typed, converted
   * where there's a time to convert with, then redraws the screen.
   */
  const logByEl = logBy
    ? h(
        'div',
        { class: 'log-by' },
        h('span', { class: 'muted small', id: 'log-by-label' }, 'Log by'),
        h(
          'div',
          { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'log-by-label' },
          ...(['speed', 'distance'] as const).map((choice) =>
            h(
              'button',
              {
                type: 'button',
                role: 'radio',
                'aria-checked': String(choice === logBy.current),
                onClick: async () => {
                  if (choice === logBy.current) return;
                  const next = logBy.kinds[choice];
                  const converted = rows.map((row): DraftRow => {
                    const { entry, problems } = kind.read(row.values, 1);
                    return { values: entry && !problems.length ? next.values(entry) : [row.values[0], ''], done: row.done };
                  });
                  try {
                    await setCardioLog(exercise.id, choice);
                  } catch (err) {
                    toast(`Couldn’t change: ${errorMessage(err)}`);
                    return;
                  }
                  if (drafted) saveDraft(exercise.id, { unit, kind: exerciseKind, cardioLog: choice, date, rows: converted, note });
                  switchedLogBy = exercise.id;
                  void rerender(true);
                },
              },
              choice === 'speed' ? 'Speed' : 'Distance',
            ),
          ),
        ),
      )
    : null;

  /** Where row i sits among rows of its own type: warm-ups and working sets are counted apart. */
  function positionInType(i: number): number {
    const warmup = !!rows[i]!.warmup;
    return rows.slice(0, i).filter((r) => !!r.warmup === warmup).length;
  }

  /** Warm-ups are compared with last time's warm-ups, working sets with working sets. */
  function deltaText(i: number): { text: string; trend: Trend } | null {
    const row = rows[i]!;
    const { entry, problems } = kind.read(row.values, i + 1);
    if (!entry || problems.length) return null;
    const warmup = !!row.warmup;
    const previous = compareTo.filter((e) => isWarmup(e) === warmup)[positionInType(i)];
    if (previous === undefined) return compareTo.length ? { text: `Extra ${warmup ? 'warm-up' : noun}`, trend: 'new' } : null;
    return kind.delta(previous, entry);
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
      updatePlates();
      persistDraft();
    };

    const boxes = kind.fields.map((field, f) => {
      const input = h('input', {
        class: 'num',
        type: 'text',
        inputmode: field.inputmode,
        autocomplete: 'off',
        enterkeyhint: 'next',
        placeholder: field.placeholder,
        value: row.values[f],
        'aria-label': `${Noun} ${n} ${field.label}`,
        onInput: () => {
          row.values[f] = input.value;
          input.removeAttribute('aria-invalid');
          changed();
        },
      });
      clearOnFocus(input);
      return input;
    }) as [HTMLInputElement, HTMLInputElement];
    inputs[i] = boxes;

    const stepper = (f: 0 | 1, up: boolean) => {
      const input = boxes[f];
      return h(
        'button',
        {
          class: 'step',
          type: 'button',
          'aria-label': `${up ? 'Increase' : 'Decrease'} ${noun} ${n} ${kind.fields[f].stepLabel}`,
          onClick: () => {
            // From the kept value: the box may be showing empty while it has focus.
            input.value = kind.fields[f].bump(row.values[f], up);
            row.values[f] = input.value;
            input.removeAttribute('aria-invalid');
            changed();
          },
        },
        up ? '+' : '−',
      );
    };

    // A tick box at the end of the row: an outlined circle with a faint tick,
    // stamped with the red seal once the row is done.
    const done = h(
      'button',
      {
        class: 'set-done',
        type: 'button',
        'aria-pressed': String(row.done),
        'aria-label': `${Noun} ${n} done`,
        title: `Tick when you finish the ${noun}`,
        onClick: () => {
          row.done = !row.done;
          done.setAttribute('aria-pressed', String(row.done));
          // The optional rest timer: only for strength sets being logged now, not a past session being fixed.
          if (row.done && settings.restSeconds && !isCardio(exercise) && !editing) startRest(settings.restSeconds);
          updateHint();
          updatePlates();
          persistDraft();
        },
      },
      svg(
        'svg',
        { width: 20, height: 20, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        svg('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }),
      ),
    );

    // Strength: the set's number doubles as the warm-up switch. Working sets
    // are numbered among themselves; warm-ups read W.
    const label = kind.warmup
      ? h(
          'button',
          {
            class: `set-label set-type${row.warmup ? ' warmup' : ''}`,
            type: 'button',
            'aria-pressed': String(!!row.warmup),
            'aria-label': `${Noun} ${n} is a warm-up`,
            title: row.warmup ? 'Warm-up set. Tap to make it a working set' : 'Tap to mark as a warm-up set',
            onClick: () => {
              if (row.warmup) delete row.warmup;
              else row.warmup = true;
              renderRows();
              persistDraft();
            },
          },
          row.warmup ? 'W' : String(positionInType(i) + 1),
        )
      : h('span', { class: 'set-label', 'aria-hidden': 'true' }, String(n));

    const li = h(
      'li',
      { class: `set-row${row.warmup ? ' warmup' : ''}` },
      label,
      h('div', { class: 'stepper' }, stepper(0, false), boxes[0], stepper(0, true)),
      h('div', { class: 'stepper' }, stepper(1, false), boxes[1], stepper(1, true)),
      done,
      delta,
    );
    enableSwipeToDelete(li, i);
    updateDelta();
    return li;
  }

  /** Swipe a row left to remove it (as long as one row remains). */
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
        toast(`Removed ${noun} ${i + 1}`);
      }
    };
    li.addEventListener('pointerup', end);
    li.addEventListener('pointercancel', end);
  }

  function renderRows(): void {
    inputs = [];
    list.replaceChildren(...rows.map((_, i) => rowEl(i)));
    updateHint();
    updatePlates();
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
        rows.push(previous ? { values: [...previous.values], done: false } : blankRow());
        renderRows();
        persistDraft();
      },
    },
    `+ Add ${noun}`,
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
      h('span', null, `Restored the ${noun}s you hadn’t saved yet.`),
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
    if (logByEl) logByEl.hidden = false;
    notice.hidden = true;
    error.textContent = '';
    renderRows();
  }

  /** Checks every row; returns the entries in the display unit, or null after flagging problems. */
  function collect(): E[] | null {
    const entries: E[] = [];
    const problems: string[] = [];
    rows.forEach((row, i) => {
      if (!row.values[0].trim() && !row.values[1].trim()) return; // an untouched blank row is ignored
      const read = kind.read(row.values, i + 1);
      for (const [box, text] of read.problems) {
        problems.push(text);
        inputs[i]![box].setAttribute('aria-invalid', 'true');
      }
      if (read.entry && !read.problems.length) entries.push(kind.warmup ? kind.warmup.mark(read.entry, !!row.warmup) : read.entry);
    });
    if (!problems.length && !entries.length) problems.push(`Enter at least one ${noun}.`);
    if (!isISODate(date) || date > today) problems.push('Choose a date that isn’t in the future.');
    if (problems.length) {
      error.textContent = problems.join(' ');
      return null;
    }
    return entries;
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const entries = collect();
    if (!entries) return;
    const now = new Date().toISOString();
    const trimmedNote = note.trim();
    const logged = kind.store(entries);
    const session: Session = editing
      ? { ...editing, date, ...logged, updatedAt: now }
      : { id: newId(), exerciseId: exercise.id, date, ...logged, createdAt: now, ...tagFields(tag) };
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
    logByEl,
    h(
      'div',
      { class: 'sets-head', 'aria-hidden': 'true' },
      h('span', null, Noun),
      h('span', null, kind.fields[0].head),
      h('span', null, kind.fields[1].head),
      h('span', null, 'Done'),
    ),
    hint,
    list,
    h('div', { class: 'row-gap' }, addButton, removeButton),
    plates?.el,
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
      compareTo = older[0] ? kind.entries(older[0]) : [];
      rows = rowsFrom(kind.entries(session));
      date = session.date;
      note = session.note ?? '';
      dateInput.value = date;
      noteInput.value = note;
      heading.textContent = `Edit ${formatDate(session.date)}`;
      saveButton.textContent = 'Update session';
      cancelButton.hidden = false;
      // A past session is corrected the way the exercise is logged now; switching mid-edit would lose the edit.
      if (logByEl) logByEl.hidden = true;
      notice.hidden = true;
      error.textContent = '';
      renderRows();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  };
}
