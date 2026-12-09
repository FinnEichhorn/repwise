import { cleanName, nameKey, validateName } from './names';
import type { CardioLog, Exercise, ExerciseKind } from './types';

// The built-in exercise bank, and search across it and the user's own
// exercises. Bank entries only become real exercises once the user adds one.
// No storage or DOM here.

/** The bank's groups: muscle groups, plus Cardio. Each exercise counts toward its main group only. */
export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Quads',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Core',
  'Cardio',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** The groups a strength exercise can belong to. */
export const STRENGTH_GROUPS = MUSCLE_GROUPS.filter((g) => g !== 'Cardio');

export function isStrengthGroup(value: unknown): value is MuscleGroup {
  return typeof value === 'string' && value !== 'Cardio' && (MUSCLE_GROUPS as readonly string[]).includes(value);
}

/** Wider words a search also matches, so "arms" and "legs" still find their exercises. */
const REGION: Partial<Record<MuscleGroup, string>> = {
  Biceps: 'arms',
  Triceps: 'arms',
  Quads: 'legs',
  Hamstrings: 'legs',
  Glutes: 'legs',
  Calves: 'legs',
};

export interface BankEntry {
  name: string;
  group: MuscleGroup;
}

const BANK_NAMES: Record<MuscleGroup, string[]> = {
  Chest: [
    'Bench press',
    'Incline bench press',
    'Decline bench press',
    'Dumbbell bench press',
    'Incline dumbbell press',
    'Dumbbell fly',
    'Cable fly',
    'Low-to-high cable fly',
    'Machine chest press',
    'Pec deck',
    'Push-up',
    'Chest dip',
  ],
  Back: [
    'Deadlift',
    'Pull-up',
    'Chin-up',
    'Lat pulldown',
    'Close-grip lat pulldown',
    'Barbell row',
    'Pendlay row',
    'Dumbbell row',
    'Seated cable row',
    'T-bar row',
    'Chest-supported row',
    'Machine row',
    'Straight-arm pulldown',
    'Rack pull',
    'Back extension',
    'Barbell shrug',
    'Dumbbell shrug',
  ],
  Shoulders: [
    'Overhead press',
    'Seated dumbbell shoulder press',
    'Arnold press',
    'Machine shoulder press',
    'Push press',
    'Lateral raise',
    'Cable lateral raise',
    'Front raise',
    'Reverse fly',
    'Reverse pec deck',
    'Face pull',
    'Upright row',
  ],
  Biceps: [
    'Barbell curl',
    'EZ-bar curl',
    'Dumbbell curl',
    'Hammer curl',
    'Incline dumbbell curl',
    'Preacher curl',
    'Cable curl',
    'Concentration curl',
    'Wrist curl',
  ],
  Triceps: [
    'Close-grip bench press',
    'Skull crusher',
    'Triceps pushdown',
    'Rope pushdown',
    'Overhead triceps extension',
    'Triceps dip',
  ],
  Quads: [
    'Back squat',
    'Front squat',
    'Goblet squat',
    'Hack squat',
    'Leg press',
    'Bulgarian split squat',
    'Walking lunge',
    'Reverse lunge',
    'Step-up',
    'Leg extension',
  ],
  Hamstrings: [
    'Romanian deadlift',
    'Stiff-leg deadlift',
    'Good morning',
    'Lying leg curl',
    'Seated leg curl',
    'Nordic curl',
  ],
  Glutes: ['Hip thrust', 'Glute bridge', 'Sumo deadlift', 'Hip abduction', 'Hip adduction'],
  Calves: ['Standing calf raise', 'Seated calf raise'],
  Core: [
    'Plank',
    'Side plank',
    'Hanging leg raise',
    'Hanging knee raise',
    'Cable crunch',
    'Crunch',
    'Ab wheel rollout',
    'Russian twist',
    'Pallof press',
    'Dead bug',
    'Decline sit-up',
  ],
  Cardio: [
    'Treadmill run',
    'Treadmill walk',
    'Incline walk',
    'Outdoor run',
    'Walk',
    'Stationary bike',
    'Cycling',
    'Rowing machine',
    'Elliptical',
    'Stair climber',
    'Swimming',
  ],
};

export const EXERCISE_BANK: readonly BankEntry[] = MUSCLE_GROUPS.flatMap((group) =>
  BANK_NAMES[group].map((name) => ({ name, group })),
);

const CARDIO_KEYS = new Set(BANK_NAMES.Cardio.map(nameKey));

/** Cardio for the bank's cardio exercises; anything else, including names the user made up, is strength. */
export function kindForName(name: string): ExerciseKind {
  return CARDIO_KEYS.has(nameKey(name)) ? 'cardio' : 'strength';
}

/** Cardio done outdoors or on a machine that counts distance is logged by distance; the rest by speed. */
const DISTANCE_KEYS = new Set(['Outdoor run', 'Walk', 'Cycling', 'Rowing machine', 'Swimming'].map(nameKey));

export function cardioLogForName(name: string): CardioLog {
  return DISTANCE_KEYS.has(nameKey(name)) ? 'distance' : 'speed';
}

export interface BankSearch {
  /** The user's exercises that match, A–Z. */
  yours: Exercise[];
  /** Bank entries that match and that the user doesn't have yet, by muscle group then A–Z. */
  bank: BankEntry[];
  /** The typed name, tidied, when it's usable and matches nothing exactly. */
  create?: string;
}

function words(query: string): string[] {
  return nameKey(query).split(' ').filter(Boolean);
}

/** True when every typed word appears somewhere in `text` ("press bench" finds "Bench press"). */
function matches(terms: readonly string[], text: string): boolean {
  return terms.every((t) => text.includes(t));
}

const byNameKey = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/**
 * Searches the user's exercises and the bank together. `exclude` hides
 * exercises by id (e.g. ones already in the day); a bank entry is hidden
 * whenever the user already has an exercise of that name, excluded or not.
 * Bank entries also match on their muscle group and its region, so "legs" lists leg work.
 */
export function searchBank(
  query: string,
  exercises: readonly Exercise[],
  options: { exclude?: ReadonlySet<string>; bank?: readonly BankEntry[] } = {},
): BankSearch {
  const { exclude, bank = EXERCISE_BANK } = options;
  const terms = words(query);
  const owned = new Set(exercises.map((e) => e.nameKey));

  const yours = exercises.filter((e) => !exclude?.has(e.id) && matches(terms, e.nameKey)).sort(byNameKey);
  const groupOrder = (g: MuscleGroup): number => MUSCLE_GROUPS.indexOf(g);
  const found = bank
    .filter((b) => {
      const key = nameKey(b.name);
      return !owned.has(key) && matches(terms, `${key} ${b.group.toLocaleLowerCase()} ${REGION[b.group] ?? ''}`);
    })
    .sort((a, b) => groupOrder(a.group) - groupOrder(b.group) || byNameKey(a, b));

  const key = nameKey(query);
  const exact = owned.has(key) || bank.some((b) => nameKey(b.name) === key);
  const create = key && !exact && !validateName(query) ? cleanName(query) : undefined;
  return { yours, bank: found, create };
}

const GROUP_BY_KEY = new Map(EXERCISE_BANK.map((b) => [nameKey(b.name), b.group]));

/** The bank's muscle group for a name, if the bank knows it. */
export function bankGroupOf(name: string): MuscleGroup | undefined {
  return GROUP_BY_KEY.get(nameKey(name));
}

/**
 * An exercise's muscle group: the one the user chose, else the bank's.
 * Cardio the user made up still counts as Cardio.
 */
export function groupOf(exercise: Pick<Exercise, 'nameKey' | 'kind' | 'group'>): MuscleGroup | undefined {
  if (exercise.kind === 'cardio') return 'Cardio';
  const bank = GROUP_BY_KEY.get(exercise.nameKey);
  return exercise.group ?? (bank === 'Cardio' ? undefined : bank);
}

/**
 * Whether to ask which muscle group a new exercise trains: a made-up
 * strength exercise with no group yet, before its first session.
 */
export function asksForGroup(exercise: Pick<Exercise, 'nameKey' | 'kind' | 'group'>, sessionCount: number): boolean {
  return sessionCount === 0 && groupOf(exercise) === undefined;
}

export interface Similar {
  group?: MuscleGroup;
  /** The user's exercises in the same group, A–Z. */
  yours: Exercise[];
  /** Bank entries in the same group that the user doesn't have yet, A–Z. */
  bank: BankEntry[];
}

/**
 * Stand-ins for `original`: everything in its muscle group, the user's own
 * first. `exclude` hides exercises by id (the original is always hidden).
 * Empty when the bank doesn't know the original's group.
 */
export function similarExercises(
  original: Exercise,
  exercises: readonly Exercise[],
  exclude: ReadonlySet<string> = new Set(),
): Similar {
  const group = groupOf(original);
  if (!group) return { yours: [], bank: [] };
  const owned = new Set(exercises.map((e) => e.nameKey));
  const yours = exercises
    .filter((e) => e.id !== original.id && !exclude.has(e.id) && groupOf(e) === group)
    .sort(byNameKey);
  const bank = EXERCISE_BANK.filter((b) => b.group === group && !owned.has(nameKey(b.name))).sort(byNameKey);
  return { group, yours, bank };
}
