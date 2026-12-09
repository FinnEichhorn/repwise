import { APP_ID } from './brand';
import { drawPhrase, markCelebrated, wasCelebrated, type Celebrated, type PhraseDeck } from './celebrate';
import { convertWeightText } from './format';
import type { CardioLog, ExerciseKind, Unit } from './types';

// Browser-storage helpers that sit outside the database.

let persistRequested = false;

/**
 * Asks the browser not to clear the app's data when space runs low. Browsers
 * decide for themselves (installed apps are usually granted it), so failure
 * is fine and silent; the settings screen shows the outcome.
 */
export async function requestPersistence(): Promise<boolean> {
  if (persistRequested || !navigator.storage?.persist) return false;
  persistRequested = true;
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export async function isPersisted(): Promise<boolean | null> {
  if (!navigator.storage?.persisted) return null;
  try {
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

// ---- Unsaved log-form drafts ----
// Phones often reload a backgrounded tab. Keeping what was typed in
// localStorage means locking the phone between sets never loses it.

export interface DraftRow {
  /** What was typed in the row's two boxes: weight and reps, or time and speed (or distance). */
  values: [string, string];
  done: boolean;
  /** Strength only: the row is a warm-up set. */
  warmup?: boolean;
}

export interface Draft {
  /** Weights and speeds are typed text in this unit. */
  unit: Unit;
  /** Absent in drafts saved before cardio existed, which were all strength. */
  kind?: ExerciseKind;
  /** For cardio, whether the second box held speed or distance. Absent means speed. */
  cardioLog?: CardioLog;
  date: string;
  rows: DraftRow[];
  note: string;
  savedAt: number;
}

const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const draftKey = (exerciseId: string) => `${APP_ID}:draft:${exerciseId}`;

/** Rows saved before cardio existed were `{ weight, reps, done }`. */
function readRow(row: unknown): DraftRow {
  const r = (row ?? {}) as Partial<DraftRow> & { weight?: unknown; reps?: unknown };
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const values: [string, string] = Array.isArray(r.values) ? [text(r.values[0]), text(r.values[1])] : [text(r.weight), text(r.reps)];
  return r.warmup === true ? { values, done: r.done === true, warmup: true } : { values, done: r.done === true };
}

/**
 * The unsaved draft for an exercise, if it is recent and for this kind of
 * exercise. A strength draft typed in the other unit has its weights
 * converted, so switching kg/lb in Settings mid-workout loses nothing;
 * cardio is always km/h and km, so its draft carries over as it is.
 */
export function loadDraft(exerciseId: string, unit: Unit, kind: ExerciseKind, cardioLog: CardioLog = 'speed'): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(exerciseId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (
      !Array.isArray(draft.rows) ||
      (draft.unit !== 'kg' && draft.unit !== 'lb') ||
      (draft.kind ?? 'strength') !== kind ||
      (draft.cardioLog ?? 'speed') !== cardioLog ||
      Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS
    ) {
      clearDraft(exerciseId);
      return null;
    }
    const rows = draft.rows.map(readRow);
    if (draft.unit === unit || kind === 'cardio') return { ...draft, unit, rows };
    return {
      ...draft,
      unit,
      rows: rows.map((row) => ({ ...row, values: [convertWeightText(row.values[0], draft.unit, unit), row.values[1]] })),
    };
  } catch {
    return null;
  }
}

export function saveDraft(exerciseId: string, draft: Omit<Draft, 'savedAt'>): void {
  try {
    localStorage.setItem(draftKey(exerciseId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Storage full or blocked: the draft is a convenience, so carry on.
  }
}

export function clearDraft(exerciseId: string): void {
  try {
    localStorage.removeItem(draftKey(exerciseId));
  } catch {
    // Ignore, as above.
  }
}

/**
 * Whether an exercise has sets typed or ticked, or a note, that weren't saved.
 * A draft is only written once something is typed or tapped, and cleared on
 * saving, so just opening an exercise never counts.
 */
export function hasUnsavedDraft(exerciseId: string): boolean {
  try {
    const raw = localStorage.getItem(draftKey(exerciseId));
    if (!raw) return false;
    const draft = JSON.parse(raw) as Partial<Draft>;
    if (typeof draft.savedAt !== 'number' || Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) return false;
    const rows = Array.isArray(draft.rows) ? draft.rows.map(readRow) : [];
    return rows.some((r) => r.done || r.values.some((v) => v.trim() !== '')) || (typeof draft.note === 'string' && draft.note.trim() !== '');
  } catch {
    return false;
  }
}

// ---- Today's order of a day ----
// Changing the order for one day's workout leaves the plan alone: it's kept
// on the device with its date and ignored from the next day on.

const todayOrderKey = (dayId: string) => `${APP_ID}:order:${dayId}`;

/** The order a day was changed to for `today`, or null to follow the plan. */
export function loadTodayOrder(dayId: string, today: string): string[] | null {
  try {
    const raw = localStorage.getItem(todayOrderKey(dayId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { date?: unknown; ids?: unknown };
    if (saved.date !== today || !Array.isArray(saved.ids)) {
      localStorage.removeItem(todayOrderKey(dayId));
      return null;
    }
    return saved.ids.filter((id): id is string => typeof id === 'string');
  } catch {
    return null;
  }
}

export function saveTodayOrder(dayId: string, today: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(todayOrderKey(dayId), JSON.stringify({ date: today, ids }));
  } catch {
    // Storage full or blocked: the order just isn't kept.
  }
}

export function clearTodayOrder(dayId: string): void {
  try {
    localStorage.removeItem(todayOrderKey(dayId));
  } catch {
    // Ignore, as above.
  }
}

// ---- Day-done celebration ----
// Kept on the device like drafts: which days were celebrated today, so the
// screen shows once, and where the phrase deck is, so phrases don't repeat.

const celebratedKey = `${APP_ID}:celebrated`;
const phraseDeckKey = `${APP_ID}:phrases`;

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: at worst a celebration shows twice.
  }
}

/** True the first time it's asked for a day on a date, and records it; false after that. */
export function claimCelebration(dayId: string, date: string): boolean {
  const record = readJSON<Celebrated>(celebratedKey);
  if (wasCelebrated(record, dayId, date)) return false;
  writeJSON(celebratedKey, markCelebrated(record, dayId, date));
  return true;
}

// ---- Summaries offered on the home screen ----
// Ids of the ones already opened or closed, so each is offered once.

const summariesSeenKey = `${APP_ID}:summaries-seen`;

export function seenSummaries(): Set<string> {
  const ids = readJSON<unknown>(summariesSeenKey);
  return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
}

export function markSummarySeen(id: string): void {
  writeJSON(summariesSeenKey, [...seenSummaries(), id].slice(-24));
}

// ---- Backup reminder put away with ✕ ----

const backupSnoozeKey = `${APP_ID}:backup-snoozed-until`;

/** The day the closed backup reminder may show again (YYYY-MM-DD), if it was closed. */
export function backupSnoozedUntil(): string | null {
  const until = readJSON<unknown>(backupSnoozeKey);
  return typeof until === 'string' ? until : null;
}

export function snoozeBackupUntil(date: string): void {
  writeJSON(backupSnoozeKey, date);
}

/** The next phrase from the shuffled deck. */
export function nextPhrase(): string {
  const { phrase, deck } = drawPhrase(readJSON<PhraseDeck>(phraseDeckKey));
  writeJSON(phraseDeckKey, deck);
  return phrase;
}

// ---- Bar choice for the plate calculator ----
// Kept per exercise on the device, so a curl can use a lighter bar than a squat.

const barKey = (exerciseId: string) => `${APP_ID}:bar:${exerciseId}`;

/**
 * What the plates sit on: one of the listed bars, or a custom starting
 * resistance (a leg press sled, say). `custom` is the last custom number,
 * kept while a listed bar is chosen so it is there when Custom is picked again.
 */
export interface BarChoice {
  bar: number;
  isCustom: boolean;
  custom: number | null;
}

interface SavedBar {
  unit: Unit;
  bar: number;
  isCustom?: boolean;
  custom?: number;
}

const isWeight = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** The bar last chosen for an exercise in `unit`. A listed bar must be one of `bars`. */
export function loadBar(exerciseId: string, unit: Unit, bars: readonly number[]): BarChoice | null {
  const saved = readJSON<SavedBar>(barKey(exerciseId));
  if (saved?.unit !== unit) return null;
  const custom = isWeight(saved.custom) ? saved.custom : null;
  if (saved.isCustom) return { bar: custom ?? 0, isCustom: true, custom };
  return bars.includes(saved.bar) ? { bar: saved.bar, isCustom: false, custom } : null;
}

export function saveBar(exerciseId: string, unit: Unit, choice: BarChoice): void {
  const saved: SavedBar = { unit, bar: choice.bar };
  if (choice.isCustom) saved.isCustom = true;
  if (choice.custom !== null) saved.custom = choice.custom;
  writeJSON(barKey(exerciseId), saved);
}
