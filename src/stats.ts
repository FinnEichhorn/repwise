import type { CardioEntry, Session, SetEntry } from './types';

// Pure calculations. They work in whatever unit the sets are in, as long as
// every set passed in uses the same one.

const EPSILON = 1e-9;

/** The sets that count: everything but warm-ups. */
export function workingSets(sets: readonly SetEntry[]): SetEntry[] {
  return sets.filter((s) => !s.warmup);
}

export function volume(sets: readonly SetEntry[]): number {
  return sets.reduce((sum, s) => sum + s.weight * s.reps, 0);
}

export function totalReps(sets: readonly SetEntry[]): number {
  return sets.reduce((sum, s) => sum + s.reps, 0);
}

/** Estimated one-rep max (Epley). 0 for bodyweight or empty sets. */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function bestE1RM(sets: readonly SetEntry[]): number {
  return sets.reduce((best, s) => Math.max(best, estimate1RM(s.weight, s.reps)), 0);
}

/** Heaviest set; on equal weight, the one with more reps. */
export function topSet(sets: readonly SetEntry[]): SetEntry | undefined {
  let top: SetEntry | undefined;
  for (const s of sets) {
    if (!top || s.weight > top.weight || (s.weight === top.weight && s.reps > top.reps)) top = s;
  }
  return top;
}

export function isUniform(sets: readonly SetEntry[]): boolean {
  const first = sets[0];
  return !!first && sets.every((s) => s.weight === first.weight && s.reps === first.reps);
}

/** Chronological order: by training day, then by when it was logged. */
export function compareSessions(a: Session, b: Session): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return 0;
}

export function oldestFirst(sessions: readonly Session[]): Session[] {
  return [...sessions].sort(compareSessions);
}

export function newestFirst(sessions: readonly Session[]): Session[] {
  return [...sessions].sort((a, b) => compareSessions(b, a));
}

export function lastSession(sessions: readonly Session[]): Session | undefined {
  return newestFirst(sessions)[0];
}

/**
 * Strength — weight: heaviest set ever. e1rm: best estimated one-rep max
 * ever. reps: most reps in one bodyweight set ever.
 * Cardio — distance: farthest session. time: longest session. speed:
 * fastest part.
 */
export type PRKind = 'weight' | 'e1rm' | 'reps' | 'distance' | 'time' | 'speed';

/** What each session is measured on for records, in the order PRs are reported. */
function recordValues(session: Session): [PRKind, number][] | null {
  const cardio = session.cardio ?? [];
  if (cardio.length) {
    return [
      ['distance', cardioDistance(cardio)],
      ['time', cardioSeconds(cardio)],
      ['speed', topSpeed(cardio)],
    ];
  }
  const sets = workingSets(session.sets);
  if (sets.length === 0) return null;
  return [
    ['weight', topSet(sets)?.weight ?? 0],
    ['e1rm', bestE1RM(sets)],
    ['reps', sets.filter((s) => s.weight === 0).reduce((m, s) => Math.max(m, s.reps), 0)],
  ];
}

/**
 * Which sessions set a personal record, compared with every session before
 * them. The first session only sets the baseline, so it is never a PR.
 */
export function detectPRs(sessions: readonly Session[]): Map<string, PRKind[]> {
  const result = new Map<string, PRKind[]>();
  let seenAny = false;
  const best = new Map<PRKind, number>();

  for (const session of oldestFirst(sessions)) {
    const values = recordValues(session);
    if (!values) continue;
    if (seenAny) {
      const kinds = values.filter(([kind, value]) => value > (best.get(kind) ?? 0) + EPSILON).map(([kind]) => kind);
      if (kinds.length) result.set(session.id, kinds);
    }
    seenAny = true;
    for (const [kind, value] of values) best.set(kind, Math.max(best.get(kind) ?? 0, value));
  }
  return result;
}

// ---- Cardio. Like sets, these work in whatever unit the entries are in. ----

export function cardioSeconds(entries: readonly CardioEntry[]): number {
  return entries.reduce((sum, e) => sum + e.seconds, 0);
}

/** Distance of one part: as logged, or worked out from its speed. */
export function partDistance(e: CardioEntry): number {
  return e.distance ?? (e.speed * e.seconds) / 3600;
}

/** Distance covered, in km. */
export function cardioDistance(entries: readonly CardioEntry[]): number {
  return entries.reduce((sum, e) => sum + partDistance(e), 0);
}

/** The average speed of covering `distance` in `seconds`; 0 without a time. */
export function speedOver(distance: number, seconds: number): number {
  return seconds > 0 ? distance / (seconds / 3600) : 0;
}

/** Average speed over the parts that have one; 0 when none do. */
export function averageSpeed(entries: readonly CardioEntry[]): number {
  const timed = entries.filter((e) => e.speed > 0);
  const hours = cardioSeconds(timed) / 3600;
  return hours > 0 ? cardioDistance(timed) / hours : 0;
}

export function topSpeed(entries: readonly CardioEntry[]): number {
  return entries.reduce((best, e) => Math.max(best, e.speed), 0);
}

export interface CardioDelta {
  seconds: number;
  speed: number;
  distance: number;
}

/** Change from the same-numbered part last time; null when there was no such part. */
export function compareCardio(previous: CardioEntry | undefined, current: CardioEntry): CardioDelta | null {
  if (!previous) return null;
  return {
    seconds: current.seconds - previous.seconds,
    speed: round2(current.speed - previous.speed),
    distance: round2(partDistance(current) - partDistance(previous)),
  };
}

export type CardioMetric = 'distance' | 'time' | 'speed';

/** distance in the speed's unit, time in minutes, speed as the average. */
export function cardioMetricValue(entries: readonly CardioEntry[], metric: CardioMetric): number {
  switch (metric) {
    case 'distance':
      return round2(cardioDistance(entries));
    case 'time':
      return round2(cardioSeconds(entries) / 60);
    case 'speed':
      return round2(averageSpeed(entries));
  }
}

export interface SetDelta {
  weight: number;
  reps: number;
}

/** Change from the same-numbered set last time; null when there was no such set. */
export function compareSet(previous: SetEntry | undefined, current: SetEntry): SetDelta | null {
  if (!previous) return null;
  return { weight: round2(current.weight - previous.weight), reps: current.reps - previous.reps };
}

export type Metric = 'top' | 'e1rm' | 'volume' | 'reps';

/** Warm-ups are left out. */
export function metricValue(all: readonly SetEntry[], metric: Metric): number {
  const sets = workingSets(all);
  switch (metric) {
    case 'top':
      return topSet(sets)?.weight ?? 0;
    case 'e1rm':
      return round2(bestE1RM(sets));
    case 'volume':
      return round2(volume(sets));
    case 'reps':
      return totalReps(sets);
  }
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
