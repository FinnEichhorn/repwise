import type { Session, SetEntry } from './types';

// Pure calculations. They work in whatever unit the sets are in, as long as
// every set passed in uses the same one.

const EPSILON = 1e-9;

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
 * weight: heaviest set ever. e1rm: best estimated one-rep max ever.
 * reps: most reps in one bodyweight set ever.
 */
export type PRKind = 'weight' | 'e1rm' | 'reps';

/**
 * Which sessions set a personal record, compared with every session before
 * them. The first session only sets the baseline, so it is never a PR.
 */
export function detectPRs(sessions: readonly Session[]): Map<string, PRKind[]> {
  const result = new Map<string, PRKind[]>();
  let seenAny = false;
  let maxWeight = 0;
  let maxE1RM = 0;
  let maxBodyweightReps = 0;

  for (const session of oldestFirst(sessions)) {
    if (session.sets.length === 0) continue;
    const weight = topSet(session.sets)?.weight ?? 0;
    const e1rm = bestE1RM(session.sets);
    const bwReps = session.sets.filter((s) => s.weight === 0).reduce((m, s) => Math.max(m, s.reps), 0);

    if (seenAny) {
      const kinds: PRKind[] = [];
      if (weight > maxWeight + EPSILON) kinds.push('weight');
      if (e1rm > maxE1RM + EPSILON) kinds.push('e1rm');
      if (bwReps > maxBodyweightReps) kinds.push('reps');
      if (kinds.length) result.set(session.id, kinds);
    }

    seenAny = true;
    maxWeight = Math.max(maxWeight, weight);
    maxE1RM = Math.max(maxE1RM, e1rm);
    maxBodyweightReps = Math.max(maxBodyweightReps, bwReps);
  }
  return result;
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

export type Suggestion =
  /** Every set hit the same reps at the same weight: go heavier. */
  | { kind: 'add-weight'; weight: number; reps: number; next: number }
  /** Same weight, but later sets fell short: match the best set first. */
  | { kind: 'fill-reps'; weight: number; reps: number }
  /** Bodyweight only. */
  | { kind: 'add-rep' }
  /** Mixed weights: beat any one set. */
  | { kind: 'beat-one'; step: number };

/** A simple double-progression cue based on the last session. */
export function suggestNext(last: Session | undefined, step: number): Suggestion | undefined {
  const sets = last?.sets ?? [];
  const first = sets[0];
  if (!first) return undefined;
  if (sets.every((s) => s.weight === 0)) return { kind: 'add-rep' };
  if (sets.every((s) => s.weight === first.weight)) {
    const maxReps = Math.max(...sets.map((s) => s.reps));
    if (sets.every((s) => s.reps === maxReps)) {
      return { kind: 'add-weight', weight: first.weight, reps: maxReps, next: round2(first.weight + step) };
    }
    return { kind: 'fill-reps', weight: first.weight, reps: maxReps };
  }
  return { kind: 'beat-one', step };
}

export type Metric = 'top' | 'e1rm' | 'volume' | 'reps';

export function metricValue(sets: readonly SetEntry[], metric: Metric): number {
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
