import { APP_ID } from './brand';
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

/** The unsaved draft for an exercise, if it is recent and typed in `unit` for this kind of exercise. */
export function loadDraft(exerciseId: string, unit: Unit, kind: ExerciseKind, cardioLog: CardioLog = 'speed'): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(exerciseId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (
      !Array.isArray(draft.rows) ||
      draft.unit !== unit ||
      (draft.kind ?? 'strength') !== kind ||
      (draft.cardioLog ?? 'speed') !== cardioLog ||
      Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS
    ) {
      clearDraft(exerciseId);
      return null;
    }
    return { ...draft, rows: draft.rows.map(readRow) };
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
