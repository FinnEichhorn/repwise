import { cleanName } from './names';
import type { Exercise, Session, SplitDay } from './types';

// Pure helpers for the user's split. No storage or DOM here.

export const MAX_DAY_NAME_LENGTH = 30;

/** Returns an error message, or null if the day name is usable. */
export function validateDayName(raw: string): string | null {
  const name = cleanName(raw);
  if (!name) return 'Enter a name for the day.';
  if (name.length > MAX_DAY_NAME_LENGTH) return `Keep day names under ${MAX_DAY_NAME_LENGTH} characters.`;
  return null;
}

/** Days in the user's order (ties fall back to creation time). */
export function sortDays(days: readonly SplitDay[]): SplitDay[] {
  return [...days].sort((a, b) => a.order - b.order || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

/** A copy of `list` with the item at `index` moved by `delta` places (clamped to the ends). */
export function moveItem<T>(list: readonly T[], index: number, delta: number): T[] {
  const result = [...list];
  const target = Math.min(Math.max(index + delta, 0), result.length - 1);
  if (index < 0 || index >= result.length || target === index) return result;
  const [item] = result.splice(index, 1);
  result.splice(target, 0, item as T);
  return result;
}

/** The day's exercises in the user's order, skipping any that no longer exist. */
export function exercisesInDay(day: SplitDay, exercises: readonly Exercise[]): Exercise[] {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  return day.exerciseIds.flatMap((id) => byId.get(id) ?? []);
}

/** Names of the days an exercise belongs to, in day order. */
export function daysContaining(exerciseId: string, days: readonly SplitDay[]): SplitDay[] {
  return sortDays(days).filter((d) => d.exerciseIds.includes(exerciseId));
}

/** Exercises that aren't in any day. */
export function exercisesWithoutDay(exercises: readonly Exercise[], days: readonly SplitDay[]): Exercise[] {
  const assigned = new Set(days.flatMap((d) => d.exerciseIds));
  return exercises.filter((e) => !assigned.has(e.id));
}

/** Ids of exercises with at least one session on `date`. */
export function exercisesDoneOn(sessions: readonly Session[], date: string): Set<string> {
  return new Set(sessions.filter((s) => s.date === date).map((s) => s.exerciseId));
}

/**
 * The most recent date this day was trained, if ever. Counts sessions logged
 * under the day, plus sessions logged elsewhere (e.g. from All exercises) for
 * an exercise that belongs to this day only. An exercise shared by several
 * days counts only when logged from inside a day, so one log doesn't mark
 * several days as trained.
 */
export function lastTrained(day: SplitDay, sessions: readonly Session[], days: readonly SplitDay[]): string | undefined {
  const onlyHere = new Set(day.exerciseIds.filter((id) => days.every((d) => d.id === day.id || !d.exerciseIds.includes(id))));
  let latest: string | undefined;
  for (const s of sessions) {
    const counts = s.dayId ? s.dayId === day.id : onlyHere.has(s.exerciseId);
    if (counts && (!latest || s.date > latest)) latest = s.date;
  }
  return latest;
}

/**
 * Where to go after finishing `currentId`: the next exercise in the day's
 * order that isn't done yet, wrapping round to any earlier one that was
 * skipped. Undefined when everything is done.
 */
export function nextExercise(ids: readonly string[], currentId: string, done: ReadonlySet<string>): string | undefined {
  const start = ids.indexOf(currentId);
  for (let step = 1; step <= ids.length; step++) {
    const id = ids[(start + step) % ids.length];
    if (id !== undefined && id !== currentId && !done.has(id)) return id;
  }
  return undefined;
}

/**
 * The day's exercise ids in today's order: `saved` (the order changed for
 * today on the day screen) for the ones still in the day, then any added
 * since, in plan order. With nothing saved it's the plan as it is.
 */
export function orderForToday(planIds: readonly string[], saved: readonly string[] | null): string[] {
  if (!saved) return [...planIds];
  const inPlan = new Set(planIds);
  const kept = [...new Set(saved)].filter((id) => inPlan.has(id));
  const placed = new Set(kept);
  return [...kept, ...planIds.filter((id) => !placed.has(id))];
}

/**
 * The exercises before and after `currentId` in `ids`, wrapping round at the
 * ends, and its 1-based position. Undefined when it isn't in the list or
 * there's nothing else to move to.
 */
export function neighbours(ids: readonly string[], currentId: string): { prev: string; next: string; position: number } | undefined {
  const i = ids.indexOf(currentId);
  if (i < 0 || ids.length < 2) return undefined;
  return { prev: ids[(i - 1 + ids.length) % ids.length]!, next: ids[(i + 1) % ids.length]!, position: i + 1 };
}

/**
 * The day's exercise list after toggling membership: added ones go to the
 * end, removed ones disappear, and everything else keeps its place.
 */
export function withMembership(exerciseIds: readonly string[], exerciseId: string, member: boolean): string[] {
  const has = exerciseIds.includes(exerciseId);
  if (member && !has) return [...exerciseIds, exerciseId];
  if (!member && has) return exerciseIds.filter((id) => id !== exerciseId);
  return [...exerciseIds];
}

/**
 * The stand-ins used in this day on `date`: original exercise id -> id of
 * the exercise done instead. A swap only counts while the original is still
 * in the day, wasn't itself done that day, and the stand-in isn't one of the
 * day's own exercises. If several stood in for one, the latest wins.
 */
export function swapsOn(day: SplitDay, sessions: readonly Session[], date: string): Map<string, string> {
  const inDay = new Set(day.exerciseIds);
  const done = exercisesDoneOn(sessions, date);
  const swaps = new Map<string, string>();
  const latest = new Map<string, string>();
  for (const s of sessions) {
    const from = s.swappedFrom;
    if (!from || s.dayId !== day.id || s.date !== date) continue;
    if (!inDay.has(from) || done.has(from) || inDay.has(s.exerciseId)) continue;
    const seen = latest.get(from);
    if (seen && seen > s.createdAt) continue;
    latest.set(from, s.createdAt);
    swaps.set(from, s.exerciseId);
  }
  return swaps;
}

/** Exercises that count as done in this day on `date`: those logged, plus any that something stood in for. */
export function doneInDay(day: SplitDay, sessions: readonly Session[], date: string): Set<string> {
  const done = exercisesDoneOn(sessions, date);
  for (const original of swapsOn(day, sessions, date).keys()) done.add(original);
  return done;
}

export interface PastAlternative {
  exerciseId: string;
  /** How many sessions it was logged in place of the original. */
  count: number;
  /** The latest date it stood in, YYYY-MM-DD. */
  last: string;
}

/** Exercises done in place of `originalId` before, most recently used first. */
export function pastAlternatives(originalId: string, sessions: readonly Session[]): PastAlternative[] {
  const found = new Map<string, PastAlternative>();
  for (const s of sessions) {
    if (s.swappedFrom !== originalId || s.exerciseId === originalId) continue;
    const seen = found.get(s.exerciseId);
    if (!seen) found.set(s.exerciseId, { exerciseId: s.exerciseId, count: 1, last: s.date });
    else {
      seen.count++;
      if (s.date > seen.last) seen.last = s.date;
    }
  }
  return [...found.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : b.count - a.count));
}
