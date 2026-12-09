import { STRENGTH_GROUPS, groupOf, type MuscleGroup } from './catalog';
import { addDays, daysBetween, mondayOf } from './format';
import { totalReps, workingSets } from './stats';
import { daysOff, type TimeOff } from './timeoff';
import type { Exercise, Session } from './types';

// Training volume: working sets and reps per muscle group over a time frame.
// Pure: no storage or DOM.

/** Working sets per muscle group to aim for each week, until the user picks their own. */
export const DEFAULT_WEEKLY_SET_GOAL = 15;

/** The most weekly sets a goal can be set to. */
export const MAX_WEEKLY_SET_GOAL = 40;

/** A weekly goal is a whole number from 0 (no goal) to the maximum. */
export function isWeeklySetGoal(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_WEEKLY_SET_GOAL;
}

/** The weekly set goal for a muscle group: the user's own, or the default. */
export function weeklyGoal(group: MuscleGroup, goals: Partial<Record<MuscleGroup, number>> | undefined): number {
  return goals?.[group] ?? DEFAULT_WEEKLY_SET_GOAL;
}

/** The set goal for a range: the weekly goal times its weeks, rounded to a whole set. */
export function setGoal(range: Pick<VolumeRange, 'weeks'>, weekly: number = DEFAULT_WEEKLY_SET_GOAL): number {
  return Math.round(weekly * range.weeks);
}

/** The range with days on a break taken out of its weeks (to a tenth of a week), and how many days that was. */
export function withoutTimeOff(range: VolumeRange, breaks: readonly TimeOff[] | undefined): VolumeRange & { daysOff: number } {
  const off = daysOff(breaks, range.from, range.to);
  if (!off) return { ...range, daysOff: 0 };
  const active = daysBetween(range.from, range.to) + 1 - off;
  return { ...range, weeks: Math.round((active / 7) * 10) / 10, daysOff: off };
}

/** How far `sets` are toward `goal`, from 0 to 1 (going past the goal stays at 1). */
export function goalProgress(sets: number, goal: number): number {
  return goal > 0 ? Math.min(1, sets / goal) : 0;
}

/** The time frames the volume screen offers. */
export type VolumeFrame = 'week' | '4w' | '12w';

export interface VolumeRange {
  /** First and last day counted, both YYYY-MM-DD and inclusive. */
  from: string;
  to: string;
  /** Weeks the range spans, for a weekly average. */
  weeks: number;
}

/** This week is the whole week, Monday to Sunday; the others are the last 28 or 84 days, today included. */
export function volumeRange(frame: VolumeFrame, today: string): VolumeRange {
  switch (frame) {
    case 'week':
      return { from: mondayOf(today), to: addDays(mondayOf(today), 6), weeks: 1 };
    case '4w':
      return { from: addDays(today, -27), to: today, weeks: 4 };
    case '12w':
      return { from: addDays(today, -83), to: today, weeks: 12 };
  }
}

export interface GroupVolume {
  /** 'Other' gathers strength exercises with no muscle group. */
  group: MuscleGroup | 'Other';
  sets: number;
  reps: number;
  /** Ids of the exercises that added to it, for naming what has no group. */
  exerciseIds: string[];
}

/**
 * Working sets and reps per muscle group between `from` and `to`
 * (inclusive). Every strength group is listed, in order, even at zero, so
 * a group you skipped shows up; 'Other' comes last, and only when it has
 * sets. Cardio and warm-ups are left out. Each exercise counts toward its
 * main group only.
 */
export function volumeByGroup(
  sessions: readonly Session[],
  exerciseById: ReadonlyMap<string, Exercise>,
  from: string,
  to: string,
): GroupVolume[] {
  const totals = new Map<MuscleGroup | 'Other', GroupVolume>(
    [...STRENGTH_GROUPS, 'Other' as const].map((group) => [group, { group, sets: 0, reps: 0, exerciseIds: [] }]),
  );
  for (const s of sessions) {
    if (s.date < from || s.date > to) continue;
    const exercise = exerciseById.get(s.exerciseId);
    if (!exercise || exercise.kind === 'cardio') continue;
    const sets = workingSets(s.sets);
    if (!sets.length) continue;
    const total = totals.get(groupOf(exercise) ?? 'Other')!;
    total.sets += sets.length;
    total.reps += totalReps(sets);
    if (!total.exerciseIds.includes(exercise.id)) total.exerciseIds.push(exercise.id);
  }
  return [...totals.values()].filter((t) => t.group !== 'Other' || t.sets > 0);
}
