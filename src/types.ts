import type { MuscleGroup } from './catalog';
import type { TimeOff } from './timeoff';

export type Unit = 'kg' | 'lb';

/** One set. Weight is always stored in kilograms; 0 means bodyweight. */
export interface SetEntry {
  weight: number;
  reps: number;
  /** A warm-up set: shown, but left out of progress, records and volume. Absent means a working set. */
  warmup?: true;
}

/**
 * One stretch of cardio. Speed is always stored in km/h; 0 means not
 * recorded. A part logged by distance (an outdoor run) also keeps the
 * distance, in km, and its speed is the average worked out from it.
 */
export interface CardioEntry {
  /** Whole seconds. */
  seconds: number;
  speed: number;
  /** Km, when the part was logged by distance rather than speed. */
  distance?: number;
}

/** Strength exercises log weight × reps; cardio logs time and speed, or time and distance. */
export type ExerciseKind = 'strength' | 'cardio';

/** What a cardio exercise asks for besides time: speed (a treadmill) or distance (an outdoor run). */
export type CardioLog = 'speed' | 'distance';

export interface Exercise {
  id: string;
  /** Display name, as the user typed it (whitespace tidied). */
  name: string;
  /** Lower-cased name used to stop duplicates like "Bench press" / "bench press". */
  nameKey: string;
  /** Absent means strength, so exercises saved before cardio existed need no change. */
  kind?: ExerciseKind;
  /** Cardio only. Absent means speed. */
  cardioLog?: CardioLog;
  /**
   * Strength only: the muscle group the user chose. Absent means the bank's
   * group for its name, or none for a name the bank doesn't know.
   */
  group?: MuscleGroup;
  createdAt: string;
}

export function isCardio(exercise: Pick<Exercise, 'kind'>): boolean {
  return exercise.kind === 'cardio';
}

export function cardioLogOf(exercise: Pick<Exercise, 'cardioLog'>): CardioLog {
  return exercise.cardioLog === 'distance' ? 'distance' : 'speed';
}

export interface Session {
  id: string;
  exerciseId: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** Strength sets. Empty for a cardio session. */
  sets: SetEntry[];
  /** Cardio parts (e.g. a warm-up and the main run), for cardio exercises only. */
  cardio?: CardioEntry[];
  note?: string;
  /** The split day it was logged under, when opened from a day. */
  dayId?: string;
  /**
   * When done in place of an exercise in the day (that one was unavailable):
   * the id of the exercise it stood in for. Only set together with `dayId`.
   */
  swappedFrom?: string;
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

/** One weigh-in. One per day: weighing in again that day replaces it. */
export interface BodyWeight {
  /** Local calendar day, YYYY-MM-DD; also the record's key. */
  date: string;
  /** Always pounds. */
  lb: number;
  createdAt: string;
}

export interface Settings {
  unit: Unit;
  /** Amount the weight [−]/[+] buttons change by, in the display unit. */
  step: number;
  lastBackupAt?: string;
  /** The user chose to use the app without a split; the opening screen lists all exercises. */
  skipSplitSetup?: boolean;
  /** Weekly working-set goal per muscle group; groups not listed use the default. 0 means no goal. */
  setGoals?: Partial<Record<MuscleGroup, number>>;
  /** Light or dark chosen in Settings; absent follows the phone. */
  theme?: 'light' | 'dark';
  /** Rest timer length in seconds; absent means the rest timer is off. */
  restSeconds?: number;
  /** The welcome cards were shown on a first open (or skipped). */
  seenWelcome?: boolean;
  /** How often the home screen offers a finished period's summary; absent means monthly. */
  summaryReminders?: 'half' | 'off';
  /** Breaks left out of the weekly numbers; workouts logged on them still count. */
  timeOff?: TimeOff[];
  /** Ids of the What's new cards already seen; kept in backups so a restore doesn't offer them again. */
  seenNews?: string[];
}

export const DEFAULT_STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', step: DEFAULT_STEP.kg };
