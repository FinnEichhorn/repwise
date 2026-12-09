import { rangeStart } from './bodyweight';
import { groupOf, type MuscleGroup } from './catalog';
import { addDays, daysBetween, mondayOf } from './format';
import { bestE1RM, cardioDistance, cardioSeconds, detectPRs, oldestFirst, topSet, volume, workingSets, totalReps } from './stats';
import { daysOff, type TimeOff } from './timeoff';
import type { Exercise, Session, SetEntry } from './types';

// The History summary: a period's training put together, like a year in
// review. Pure: no storage or DOM here. Weights stay in kilograms.

export type SummaryRange = '1m' | '6m' | '1y';

/** Days summed up, both inclusive, and where the same stretch just before starts, for a comparison. */
export interface Period {
  from: string;
  to: string;
  beforeFrom: string;
}

/** The last month, 6 months or year up to today. */
export function rollingPeriod(range: SummaryRange, today: string): Period {
  const from = rangeStart(range, today)!;
  return { from, to: today, beforeFrom: addDays(from, -(daysBetween(from, today) + 1)) };
}

/** A whole calendar month, given any day in it. */
export function monthPeriod(iso: string): Period {
  const from = `${iso.slice(0, 7)}-01`;
  return { from, to: addDays(shiftMonths(from, 1), -1), beforeFrom: shiftMonths(from, -1) };
}

/** January to June or July to December, given any day in it. */
export function halfYearPeriod(iso: string): Period {
  const from = `${iso.slice(0, 4)}-${Number(iso.slice(5, 7)) <= 6 ? '01' : '07'}-01`;
  return { from, to: addDays(shiftMonths(from, 6), -1), beforeFrom: shiftMonths(from, -6) };
}

/** The first of the month `months` away from the first of a month. */
function shiftMonths(firstOfMonth: string, months: number): string {
  const total = Number(firstOfMonth.slice(0, 4)) * 12 + Number(firstOfMonth.slice(5, 7)) - 1 + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

export interface ExerciseGain {
  exerciseId: string;
  /** The best set of the first session in the period, and of the best session. */
  from: SetEntry;
  to: SetEntry;
  /** Strength (estimated one-rep max) up this much, or for bodyweight, reps in one set. */
  percent: number;
}

export interface GroupGain {
  group: MuscleGroup;
  /** The average gain of its exercises. */
  percent: number;
}

export interface Summary {
  /** First and last day counted, inclusive. Starts at the first session ever when that is later. */
  from: string;
  to: string;
  /** Days with anything logged. */
  workouts: number;
  /** In the period of the same length just before, or null when nothing was logged before this period. Scaled to the same days when either had time off. */
  workoutsBefore: number | null;
  /** Workouts per week, counting only days not on a break; null when too few days are left to say. */
  perWeek: number | null;
  /** Days in the period on a break. */
  daysOff: number;
  /** Most weeks in a row (Monday to Sunday) with a workout. A week on a break without one is skipped, not a gap. */
  bestStreakWeeks: number;
  /** 0 = Monday … 6 = Sunday; the weekday trained most, when there's a clear one. */
  favouriteWeekday: number | null;
  sets: number;
  reps: number;
  liftedKg: number;
  cardioSeconds: number;
  cardioKm: number;
  /** Sessions that set a personal record. */
  records: number;
  mostDone: { exerciseId: string; sessions: number } | null;
  topGroup: { group: MuscleGroup; sets: number } | null;
  /** Exercises done at least twice, biggest gain first. */
  gains: ExerciseGain[];
  /** Biggest first. */
  groupGains: GroupGain[];
}

/** 0 = Monday … 6 = Sunday. */
function weekday(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function trainingDates(sessions: readonly Session[], from: string, to: string): Set<string> {
  return new Set(sessions.filter((s) => s.date >= from && s.date <= to).map((s) => s.date));
}

function longestWeekStreak(dates: ReadonlySet<string>, from: string, to: string, breaks: readonly TimeOff[]): number {
  const weeks = new Set([...dates].map(mondayOf));
  let best = 0;
  let run = 0;
  for (let week = mondayOf(from); week <= to; week = addDays(week, 7)) {
    if (!weeks.has(week) && daysOff(breaks, week, addDays(week, 6)) > 0) continue;
    run = weeks.has(week) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function favouriteWeekday(dates: ReadonlySet<string>): number | null {
  if (dates.size < 3) return null;
  const counts = Array.from({ length: 7 }, () => 0);
  for (const d of dates) counts[weekday(d)]!++;
  const top = Math.max(...counts);
  return counts.filter((c) => c === top).length === 1 ? counts.indexOf(top) : null;
}

/** A session's measure for gains: estimated one-rep max, or reps in one set when it's all bodyweight. */
function gainOf(sessions: readonly Session[], exerciseId: string): ExerciseGain | null {
  const logged = oldestFirst(sessions).map((s) => workingSets(s.sets)).filter((sets) => sets.length);
  if (logged.length < 2) return null;
  const bodyweight = logged.every((sets) => sets.every((s) => s.weight === 0));
  const measure = (sets: SetEntry[]): number => (bodyweight ? Math.max(...sets.map((s) => s.reps)) : bestE1RM(sets));
  const best = (sets: SetEntry[]): SetEntry =>
    bodyweight ? sets.reduce((a, b) => (b.reps > a.reps ? b : a)) : topSet(sets)!;
  const first = logged[0]!;
  const start = measure(first);
  if (start <= 0) return null;
  const peak = logged.reduce((a, b) => (measure(b) > measure(a) ? b : a));
  return { exerciseId, from: best(first), to: best(peak), percent: ((measure(peak) - start) / start) * 100 };
}

/** With less than this many days not on a break, workouts a week isn't worked out. */
const MIN_DAYS_FOR_RATE = 7;

export function summarize(
  period: Period,
  sessions: readonly Session[],
  exercises: readonly Exercise[],
  breaks: readonly TimeOff[] = [],
): Summary {
  const { from: periodStart, to: today, beforeFrom } = period;
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const known = sessions.filter((s) => exerciseById.has(s.exerciseId) && s.date <= today);
  const firstEver = known.reduce<string | undefined>((min, s) => (!min || s.date < min ? s.date : min), undefined);
  const from = firstEver && firstEver > periodStart ? firstEver : periodStart;
  const inPeriod = known.filter((s) => s.date >= from && s.date <= today);
  const dates = trainingDates(inPeriod, from, today);

  // The same length of time just before, only when there was training before this period.
  // Scaled to the days not on a break when either stretch had some.
  const off = daysOff(breaks, from, today);
  const days = daysBetween(from, today) + 1;
  const active = days - off;
  let workoutsBefore: number | null = null;
  if (firstEver && firstEver < periodStart) {
    const beforeTo = addDays(periodStart, -1);
    const count = trainingDates(known, beforeFrom, beforeTo).size;
    const offBefore = daysOff(breaks, beforeFrom, beforeTo);
    const activeBefore = daysBetween(beforeFrom, beforeTo) + 1 - offBefore;
    if (!off && !offBefore) workoutsBefore = count;
    else if (activeBefore >= MIN_DAYS_FOR_RATE && active >= MIN_DAYS_FOR_RATE) workoutsBefore = Math.round((count * active) / activeBefore);
  }

  let sets = 0;
  let reps = 0;
  let liftedKg = 0;
  let cardioSecs = 0;
  let cardioKm = 0;
  const sessionCount = new Map<string, number>();
  const groupSets = new Map<MuscleGroup, number>();
  const byExercise = new Map<string, Session[]>();
  for (const s of inPeriod) {
    sessionCount.set(s.exerciseId, (sessionCount.get(s.exerciseId) ?? 0) + 1);
    if (s.cardio?.length) {
      cardioSecs += cardioSeconds(s.cardio);
      cardioKm += cardioDistance(s.cardio);
      continue;
    }
    const working = workingSets(s.sets);
    if (!working.length) continue;
    sets += working.length;
    reps += totalReps(working);
    liftedKg += volume(working);
    const group = groupOf(exerciseById.get(s.exerciseId)!);
    if (group && group !== 'Cardio') groupSets.set(group, (groupSets.get(group) ?? 0) + working.length);
    const list = byExercise.get(s.exerciseId);
    if (list) list.push(s);
    else byExercise.set(s.exerciseId, [s]);
  }

  // Records are judged against everything before, not just this period.
  let records = 0;
  for (const id of sessionCount.keys()) {
    const prs = detectPRs(known.filter((s) => s.exerciseId === id));
    records += inPeriod.filter((s) => s.exerciseId === id && prs.has(s.id)).length;
  }

  const gains = [...byExercise]
    .flatMap(([id, list]) => gainOf(list, id) ?? [])
    .sort((a, b) => b.percent - a.percent);

  const perGroup = new Map<MuscleGroup, number[]>();
  for (const g of gains) {
    const group = groupOf(exerciseById.get(g.exerciseId)!);
    if (!group || group === 'Cardio') continue;
    perGroup.set(group, [...(perGroup.get(group) ?? []), g.percent]);
  }
  const groupGains = [...perGroup]
    .map(([group, list]) => ({ group, percent: list.reduce((a, b) => a + b, 0) / list.length }))
    .sort((a, b) => b.percent - a.percent);

  const mostDoneEntry = [...sessionCount].sort((a, b) => b[1] - a[1])[0];
  const topGroupEntry = [...groupSets].sort((a, b) => b[1] - a[1])[0];
  const weeks = Math.max(1, active / 7);

  return {
    from,
    to: today,
    workouts: dates.size,
    workoutsBefore,
    perWeek: off && active < MIN_DAYS_FOR_RATE ? null : Math.round((dates.size / weeks) * 10) / 10,
    daysOff: off,
    bestStreakWeeks: longestWeekStreak(dates, from, today, breaks),
    favouriteWeekday: favouriteWeekday(dates),
    sets,
    reps,
    liftedKg,
    cardioSeconds: cardioSecs,
    cardioKm,
    records,
    mostDone: mostDoneEntry && mostDoneEntry[1] > 1 ? { exerciseId: mostDoneEntry[0], sessions: mostDoneEntry[1] } : null,
    topGroup: topGroupEntry ? { group: topGroupEntry[0], sets: topGroupEntry[1] } : null,
    gains,
    groupGains,
  };
}

// ---- "Your summary is ready" on the home screen ----

/** How often a finished period's summary is offered. Absent in settings means monthly. */
export type SummaryReminders = 'monthly' | 'half' | 'off';

export interface DueSummary extends Period {
  /** Remembered once seen or closed, so it isn't offered again: 'first', '2026-11' or '2026-H2'. */
  id: string;
}

/** The first month is the first workout and the 29 days after it. */
const FIRST_MONTH_DAYS = 30;
/** A summary is offered for this many days after its period ends. */
const OFFER_DAYS = 14;

/**
 * The summary to offer today, if any: the first month once it's over, then
 * each month or half-year just ended (one that ends after the first month).
 * Only periods with something logged; never one in `seen`.
 */
export function dueSummary(
  reminders: SummaryReminders,
  today: string,
  sessionDates: readonly string[],
  seen: ReadonlySet<string>,
): DueSummary | null {
  if (reminders === 'off') return null;
  const dates = sessionDates.filter((d) => d <= today);
  if (!dates.length) return null;
  const first = dates.reduce((a, b) => (b < a ? b : a));
  const offered = (p: Period): boolean => today > p.to && daysBetween(p.to, today) <= OFFER_DAYS;
  const logged = (p: Period): boolean => dates.some((d) => d >= p.from && d <= p.to);

  const firstTo = addDays(first, FIRST_MONTH_DAYS - 1);
  const firstMonth: DueSummary = { id: 'first', from: first, to: firstTo, beforeFrom: first };
  if (!seen.has('first') && offered(firstMonth)) return firstMonth;

  // The month or half-year that ended most recently: the one before today's.
  const periodOf = reminders === 'half' ? halfYearPeriod : monthPeriod;
  const period = periodOf(addDays(periodOf(today).from, -1));
  const id = reminders === 'half' ? `${period.from.slice(0, 4)}-H${period.from.slice(5, 7) === '01' ? 1 : 2}` : period.from.slice(0, 7);
  if (seen.has(id) || period.to < firstTo || !offered(period) || !logged(period)) return null;
  return { ...period, id };
}
