import { describe, expect, it } from 'vitest';
import { STRENGTH_GROUPS } from '../src/catalog';
import { nameKey } from '../src/names';
import type { Exercise, Session, SetEntry } from '../src/types';
import { goalProgress, isWeeklySetGoal, setGoal, volumeByGroup, volumeRange, weeklyGoal } from '../src/volume';

const ex = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise => ({
  id,
  name,
  nameKey: nameKey(name),
  createdAt: '2026-11-01T00:00:00.000Z',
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
  ex('curl', 'Hammer curl'),
  ex('squat', 'Back squat'),
  ex('dip', 'Bench press dip thing', { group: 'Triceps' }),
  ex('odd', 'My weird lift'),
  ex('run', 'Treadmill run', { kind: 'cardio' }),
  ex('pushup', 'Push-up'),
];
const byId = new Map(exercises.map((e) => [e.id, e]));
const pick = (groups: ReturnType<typeof volumeByGroup>, group: string) => groups.find((g) => g.group === group);

describe('volumeByGroup', () => {
  it('adds up working sets and reps per main muscle group, warm-ups left out', () => {
    const groups = volumeByGroup(
      [
        session('bench', '2026-11-30', [set(40, 10, true), set(80, 8), set(80, 6)]),
        session('bench', '2026-12-02', [set(80, 8)]),
        session('curl', '2026-12-01', [set(14, 12), set(14, 10)]),
        session('pushup', '2026-12-01', [set(0, 20)]),
      ],
      byId,
      '2026-11-30',
      '2026-12-06',
    );
    expect(pick(groups, 'Chest')).toEqual({ group: 'Chest', sets: 4, reps: 42, exerciseIds: ['bench', 'pushup'] });
    expect(pick(groups, 'Biceps')).toMatchObject({ sets: 2, reps: 22 });
    // Bench press counts toward Chest only, not Triceps or Shoulders.
    expect(pick(groups, 'Triceps')).toMatchObject({ sets: 0, reps: 0 });
    expect(pick(groups, 'Shoulders')).toMatchObject({ sets: 0, reps: 0 });
  });

  it('lists every strength group in order, even at zero, and no Other when everything has a group', () => {
    const groups = volumeByGroup([], byId, '2026-11-30', '2026-12-06');
    expect(groups.map((g) => g.group)).toEqual([...STRENGTH_GROUPS]);
  });

  it('counts both ends of the range and nothing outside it', () => {
    const groups = volumeByGroup(
      [
        session('squat', '2026-11-29', [set(100, 5)]),
        session('squat', '2026-11-30', [set(100, 5)]),
        session('squat', '2026-12-06', [set(100, 4)]),
        session('squat', '2026-12-07', [set(100, 5)]),
      ],
      byId,
      '2026-11-30',
      '2026-12-06',
    );
    expect(pick(groups, 'Quads')).toMatchObject({ sets: 2, reps: 9 });
  });

  it('uses the group the user chose, puts ungrouped work under Other, and leaves out cardio', () => {
    const groups = volumeByGroup(
      [
        session('dip', '2026-12-01', [set(0, 12)]),
        session('odd', '2026-12-01', [set(20, 10), set(20, 10)]),
        session('run', '2026-12-01', [], { cardio: [{ seconds: 1200, speed: 10 }] }),
        session('gone', '2026-12-01', [set(50, 5)]),
      ],
      byId,
      '2026-11-30',
      '2026-12-06',
    );
    expect(pick(groups, 'Triceps')).toMatchObject({ sets: 1, reps: 12 });
    expect(groups.at(-1)).toEqual({ group: 'Other', sets: 2, reps: 20, exerciseIds: ['odd'] });
    expect(pick(groups, 'Cardio')).toBeUndefined();
  });
});

describe('volumeRange', () => {
  it('runs this week from Monday to Sunday, whatever day it is', () => {
    expect(volumeRange('week', '2026-12-02')).toEqual({ from: '2026-11-30', to: '2026-12-06', weeks: 1 });
    expect(volumeRange('week', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-06', weeks: 1 });
    expect(volumeRange('week', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06', weeks: 1 });
  });

  it('takes the last 28 or 84 days, today included', () => {
    expect(volumeRange('4w', '2026-12-02')).toEqual({ from: '2026-11-05', to: '2026-12-02', weeks: 4 });
    expect(volumeRange('12w', '2026-12-02')).toEqual({ from: '2026-09-10', to: '2026-12-02', weeks: 12 });
  });
});

describe('set goal', () => {
  it('is 15 sets a week, times the weeks in the range', () => {
    expect(setGoal(volumeRange('week', '2026-12-02'))).toBe(15);
    expect(setGoal(volumeRange('4w', '2026-12-02'))).toBe(60);
    expect(setGoal(volumeRange('12w', '2026-12-02'))).toBe(180);
  });

  it('uses each muscle group’s own weekly goal, or 15 when it has none', () => {
    const goals = { Chest: 12, Calves: 0 };
    expect(weeklyGoal('Chest', goals)).toBe(12);
    expect(weeklyGoal('Calves', goals)).toBe(0);
    expect(weeklyGoal('Back', goals)).toBe(15);
    expect(weeklyGoal('Back', undefined)).toBe(15);
    expect(setGoal(volumeRange('4w', '2026-12-02'), 12)).toBe(48);
    expect(setGoal(volumeRange('12w', '2026-12-02'), 0)).toBe(0);
  });

  it('accepts whole numbers from 0 to 40 as a weekly goal', () => {
    for (const ok of [0, 1, 15, 40]) expect(isWeeklySetGoal(ok)).toBe(true);
    for (const bad of [-1, 41, 2.5, NaN, '10', null]) expect(isWeeklySetGoal(bad)).toBe(false);
  });

  it('fills the bar toward the goal and stops at full', () => {
    expect(goalProgress(0, 15)).toBe(0);
    expect(goalProgress(6, 15)).toBeCloseTo(0.4);
    expect(goalProgress(15, 15)).toBe(1);
    expect(goalProgress(22, 15)).toBe(1);
    expect(goalProgress(3, 0)).toBe(0);
  });
});
