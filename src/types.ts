export type Unit = 'kg' | 'lb';

/** One set. Weight is always stored in kilograms; 0 means bodyweight. */
export interface SetEntry {
  weight: number;
  reps: number;
}

export interface Exercise {
  id: string;
  /** Display name, as the user typed it (whitespace tidied). */
  name: string;
  /** Lower-cased name used to stop duplicates like "Bench press" / "bench press". */
  nameKey: string;
  createdAt: string;
}

export interface Session {
  id: string;
  exerciseId: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  sets: SetEntry[];
  note?: string;
  /** The split day it was logged under, when opened from a day. */
  dayId?: string;
  createdAt: string;
  updatedAt?: string;
}

/** One day of the user's split, e.g. "Chest & Back". Names are entirely up to the user. */
export interface SplitDay {
  id: string;
  name: string;
  /** Lower-cased name used to stop duplicate day names. */
  nameKey: string;
  /** Position in the user's list of days. */
  order: number;
  /** Exercises in the order the user does them. An exercise can be in several days. */
  exerciseIds: string[];
  createdAt: string;
}

export interface Settings {
  unit: Unit;
  /** Amount the weight [−]/[+] buttons change by, in the display unit. */
  step: number;
  lastBackupAt?: string;
  /** The user chose to use the app without a split; the opening screen lists all exercises. */
  skipSplitSetup?: boolean;
}

export const DEFAULT_STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', step: DEFAULT_STEP.kg };
