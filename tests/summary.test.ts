import { describe, expect, it } from 'vitest';
import { nameKey } from '../src/names';
import { dueSummary, monthPeriod, rollingPeriod, summarize } from '../src/summary';
import type { Exercise, Session, SetEntry } from '../src/types';

const ex = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise => ({
  id,
  name,
  nameKey: nameKey(name),
  createdAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});

let counter = 0;
function session(exerciseId: string, date: string, sets: SetEntry[], extra: Partial<Session> = {}): Session {
  counter += 1;
  return { id: `s${counter}`, exerciseId, date, sets, createdAt: `${date}T10:00:00.000Z`, ...extra };
}
const set = (weight: number, reps: number, warmup = false): SetEntry => (warmup ? { weight, reps, warmup: true } : { weight, reps });

const exercises = [
  ex('bench', 'Bench press'),
  ex('row', 'Barbell row'),
  ex('pushup', 'Push-up'),
  ex('mine', 'Cable Y-raise', { group: 'Shoulders' }),
  ex('run', 'Treadmill run', { kind: 'cardio' }),
];
const TODAY = '2026-12-09'; // a Wednesday

describe('summarize', () => {
  it('counts workouts as days trained, per week, against the period before', () => {
    const sessions = [
      session('bench', '2026-10-20', [set(60, 8)]), // before: makes the comparison count
      session('bench', '2026-11-02', [set(60, 8)]),
      session('bench', '2026-11-12', [set(60, 8)]),
      session('bench', '2026-11-20', [set(60, 8)]),
      session('row', '2026-11-20', [set(50, 10)]), // same day: one workout
      session('bench', '2026-12-08', [set(60, 8)]),
    ];
    const s = summarize(rollingPeriod('1m', TODAY), sessions, exercises);
    expect(s.from).toBe('2026-11-09');
    expect(s.workouts).toBe(3);
    expect(s.workoutsBefore).toBe(2);
    expect(s.perWeek).toBeCloseTo(3 / (31 / 7), 1);
  });

  it('starts at the first session ever when that is inside the period, with nothing to compare', () => {
    const s = summarize(rollingPeriod('1y', TODAY), [session('bench', '2026-12-01', [set(60, 8)])], exercises);
    expect(s.from).toBe('2026-12-01');
    expect(s.workoutsBefore).toBeNull();
    expect(s.perWeek).toBe(0.8); // 1 workout over 9 days
  });

  it('finds the best run of weeks in a row and a clear favourite weekday', () => {
    const sessions = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-12-07', '2026-11-11'].map((d) =>
      session('bench', d, [set(60, 8)]),
    );
    const s = summarize(rollingPeriod('1m', TODAY), sessions, exercises);
    expect(s.bestStreakWeeks).toBe(3);
    expect(s.favouriteWeekday).toBe(0); // Mondays
  });

  it('adds up working sets, reps, weight lifted and cardio, leaving warm-ups out', () => {
    const sessions = [
      session('bench', '2026-12-01', [set(20, 10, true), set(60, 8), set(60, 8)]),
      session('pushup', '2026-12-02', [set(0, 20)]),
      session('run', '2026-12-03', [], { cardio: [{ seconds: 1800, speed: 10 }] }),
    ];
    const s = summarize(rollingPeriod('1m', TODAY), sessions, exercises);
    expect(s.sets).toBe(3);
    expect(s.reps).toBe(36);
    expect(s.liftedKg).toBe(960);
    expect(s.cardioSeconds).toBe(1800);
    expect(s.cardioKm).toBeCloseTo(5);
  });

  it('measures gains from the first session to the best, by estimated max or by reps for bodyweight', () => {
    const sessions = [
      session('bench', '2026-11-20', [set(60, 8)]),
      session('bench', '2026-11-27', [set(70, 8)]),
      session('bench', '2026-12-04', [set(65, 8)]), // a lighter day doesn't undo the best
      session('pushup', '2026-11-20', [set(0, 20)]),
      session('pushup', '2026-12-04', [set(0, 25)]),
      session('mine', '2026-12-01', [set(10, 12)]), // only once: no gain
    ];
    const s = summarize(rollingPeriod('1m', TODAY), sessions, exercises);
    expect(s.gains.map((g) => g.exerciseId)).toEqual(['pushup', 'bench']);
    expect(s.gains[0]!.percent).toBeCloseTo(25);
    expect(s.gains[1]!.percent).toBeCloseTo((70 / 60 - 1) * 100);
    expect(s.gains[1]!.to).toEqual(set(70, 8));
    expect(s.groupGains.map((g) => g.group)).toEqual(['Chest']);
  });

  it('names the top muscle group and the most done exercise, and counts records against all time', () => {
    const sessions = [
      session('bench', '2026-10-01', [set(80, 5)]), // an old best
      session('bench', '2026-11-20', [set(70, 5), set(70, 5)]),
      session('bench', '2026-12-01', [set(85, 5)]), // a record
      session('mine', '2026-12-02', [set(10, 12)]),
    ];
    const s = summarize(rollingPeriod('1m', TODAY), sessions, exercises);
    expect(s.topGroup).toEqual({ group: 'Chest', sets: 3 });
    expect(s.mostDone).toEqual({ exerciseId: 'bench', sessions: 2 });
    expect(s.records).toBe(1);
  });

  it('is empty with nothing in the period', () => {
    const s = summarize(rollingPeriod('1m', TODAY), [session('bench', '2026-01-05', [set(60, 8)])], exercises);
    expect(s.workouts).toBe(0);
    expect(s.mostDone).toBeNull();
    expect(s.gains).toEqual([]);
  });
});

describe('dueSummary', () => {
  const none = new Set<string>();

  it('offers the first month once its 30 days are over, for two weeks', () => {
    const dates = ['2026-11-10', '2026-11-20'];
    expect(dueSummary('monthly', '2026-12-09', dates, none)).toBeNull(); // day 30: not over yet
    expect(dueSummary('monthly', '2026-12-10', dates, none)).toMatchObject({ id: 'first', from: '2026-11-10', to: '2026-12-09' });
    expect(dueSummary('half', '2026-12-23', dates, none)?.id).toBe('first');
    expect(dueSummary('monthly', '2026-12-24', dates, none)).toBeNull();
    expect(dueSummary('monthly', '2026-12-10', dates, new Set(['first']))).toBeNull();
  });

  it('then offers the month just ended, only if something was logged in it', () => {
    const dates = ['2026-09-01', '2026-11-03'];
    expect(dueSummary('monthly', '2026-12-01', dates, none)).toMatchObject({ id: '2026-11', from: '2026-11-01', to: '2026-11-30' });
    expect(dueSummary('monthly', '2026-12-14', dates, none)?.id).toBe('2026-11');
    expect(dueSummary('monthly', '2026-12-15', dates, none)).toBeNull(); // more than two weeks on
    expect(dueSummary('monthly', '2026-11-05', dates, none)).toBeNull(); // nothing logged in October
    expect(dueSummary('monthly', '2026-12-01', dates, new Set(['2026-11']))).toBeNull();
    expect(dueSummary('off', '2026-12-01', dates, none)).toBeNull();
  });

  it('skips a month that ends before the first month does', () => {
    // First workout 10 Nov: November ends before the first month (to 9 Dec), so it isn't offered.
    expect(dueSummary('monthly', '2026-12-01', ['2026-11-10'], none)).toBeNull();
  });

  it('every 6 months: January to June, and July to December across the new year', () => {
    const dates = ['2025-01-05', '2026-03-01', '2026-08-01'];
    expect(dueSummary('half', '2026-07-01', dates, none)).toMatchObject({ id: '2026-H1', from: '2026-01-01', to: '2026-06-30' });
    expect(dueSummary('half', '2027-01-02', dates, none)).toMatchObject({ id: '2026-H2', from: '2026-07-01', to: '2026-12-31' });
    expect(dueSummary('half', '2026-12-01', dates, none)).toBeNull();
  });
});

describe('summarize over a calendar month', () => {
  it('compares with the whole month before', () => {
    const sessions = [
      session('bench', '2026-10-01', [set(60, 8)]),
      session('bench', '2026-10-31', [set(60, 8)]),
      session('bench', '2026-11-15', [set(60, 8)]),
    ];
    const s = summarize(monthPeriod('2026-11-15'), sessions, exercises);
    expect([s.from, s.to]).toEqual(['2026-11-01', '2026-11-30']);
    expect(s.workouts).toBe(1);
    expect(s.workoutsBefore).toBe(2);
  });
});
