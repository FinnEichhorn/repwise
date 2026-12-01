import { APP_ID } from './brand';
import type { Unit } from './types';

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
  weight: string;
  reps: string;
  done: boolean;
}

export interface Draft {
  /** Weights are typed text in this unit. */
  unit: Unit;
  date: string;
  rows: DraftRow[];
  note: string;
  savedAt: number;
}

const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const draftKey = (exerciseId: string) => `${APP_ID}:draft:${exerciseId}`;

/** The unsaved draft for an exercise, if it is recent and typed in `unit`. */
export function loadDraft(exerciseId: string, unit: Unit): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(exerciseId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (!Array.isArray(draft.rows) || draft.unit !== unit || Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
      clearDraft(exerciseId);
      return null;
    }
    return draft;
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
