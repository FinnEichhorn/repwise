import { describe, expect, it } from 'vitest';
import {
  daysContaining,
  doneInDay,
  exercisesDoneOn,
  exercisesInDay,
  exercisesWithoutDay,
  lastTrained,
  moveItem,
  neighbours,
  nextExercise,
  orderForToday,
  pastAlternatives,
  sortDays,
  swapsOn,
  validateDayName,
  withMembership,
} from '../src/split';
import type { Exercise, Session, SplitDay } from '../src/types';

const ex = (id: string): Exercise => ({ id, name: id, nameKey: id, createdAt: '2026-11-01T00:00:00.000Z' });
const day = (id: string, order: number, exerciseIds: string[] = []): SplitDay => ({
  id,
  name: id,
  nameKey: id,
  order,
  exerciseIds,
  createdAt: `2026-11-0${order + 1}T00:00:00.000Z`,
});
const session = (exerciseId: string, date: string, dayId?: string): Session => ({
  id: `${exerciseId}-${date}`,
  exerciseId,
  date,
  sets: [{ weight: 50, reps: 5 }],
  createdAt: `${date}T10:00:00.000Z`,
  ...(dayId ? { dayId } : {}),
});

describe('validateDayName', () => {
  it('accepts any name the user likes', () => {
    expect(validateDayName('Chest & Tris')).toBeNull();
    expect(validateDayName('Monday')).toBeNull();
  });
  it('rejects empty and overly long names', () => {
    expect(validateDayName('  ')).not.toBeNull();
    expect(validateDayName('x'.repeat(31))).not.toBeNull();
  });
});

describe('sortDays', () => {
  it('orders by the user order', () => {
    expect(sortDays([day('b', 1), day('c', 2), day('a', 0)]).map((d) => d.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('moveItem', () => {
  it('moves up and down', () => {
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
  });
  it('stays put at the ends and for bad indexes', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 5, 1)).toEqual(['a', 'b']);
  });
  it('does not modify the original', () => {
    const list = ['a', 'b'];
    moveItem(list, 0, 1);
    expect(list).toEqual(['a', 'b']);
  });
});

describe('exercises and days', () => {
  const exercises = [ex('bench'), ex('row'), ex('squat'), ex('curl')];
  const days = [day('upper', 0, ['row', 'bench', 'gone']), day('lower', 1, ['squat', 'bench'])];

  it('lists a day in the user order, skipping deleted exercises', () => {
    expect(exercisesInDay(days[0]!, exercises).map((e) => e.id)).toEqual(['row', 'bench']);
  });
  it('lets one exercise belong to several days', () => {
    expect(daysContaining('bench', days).map((d) => d.id)).toEqual(['upper', 'lower']);
  });
  it('finds exercises not in any day', () => {
    expect(exercisesWithoutDay(exercises, days).map((e) => e.id)).toEqual(['curl']);
  });
});

describe('progress through a day', () => {
  it('knows what was done on a date', () => {
    const sessions = [session('bench', '2026-12-01'), session('row', '2026-11-30')];
    expect([...exercisesDoneOn(sessions, '2026-12-01')]).toEqual(['bench']);
  });

  it('finds when a day was last trained, by the day it was logged under', () => {
    const upper = day('upper', 0, ['bench', 'row']);
    const lower = day('lower', 1, ['bench', 'squat']);
    const arms = day('arms', 2, ['curl']);
    const days = [upper, lower, arms];
    const sessions = [
      session('bench', '2026-11-20', 'upper'),
      session('bench', '2026-11-27', 'lower'),
      session('row', '2026-11-25', 'upper'),
    ];
    expect(lastTrained(upper, sessions, days)).toBe('2026-11-25');
    expect(lastTrained(lower, sessions, days)).toBe('2026-11-27');
    expect(lastTrained(arms, sessions, days)).toBeUndefined();
  });

  it('counts sessions logged outside a day for exercises in that day only', () => {
    const upper = day('upper', 0, ['bench', 'row']);
    const lower = day('lower', 1, ['bench', 'squat']);
    const days = [upper, lower];
    // Logged from All exercises (no day): row is only in Upper, bench is in both.
    const sessions = [session('row', '2026-11-29'), session('bench', '2026-11-30')];
    expect(lastTrained(upper, sessions, days)).toBe('2026-11-29');
    expect(lastTrained(lower, sessions, days)).toBeUndefined();
  });

  it('suggests the next exercise not yet done, wrapping round', () => {
    const d = day('upper', 0, ['a', 'b', 'c', 'd']);
    expect(nextExercise(d.exerciseIds, 'a', new Set(['a']))).toBe('b');
    expect(nextExercise(d.exerciseIds, 'b', new Set(['a', 'b', 'c']))).toBe('d');
    expect(nextExercise(d.exerciseIds, 'd', new Set(['b', 'c', 'd']))).toBe('a');
    expect(nextExercise(d.exerciseIds, 'c', new Set(['a', 'b', 'c', 'd']))).toBeUndefined();
  });

  it('handles an exercise opened from a day it is not in', () => {
    expect(nextExercise(['a', 'b'], 'z', new Set())).toBe('a');
  });
});

describe('withMembership', () => {
  it('adds to the end and removes without reordering the rest', () => {
    expect(withMembership(['a', 'b'], 'c', true)).toEqual(['a', 'b', 'c']);
    expect(withMembership(['a', 'b', 'c'], 'b', false)).toEqual(['a', 'c']);
    expect(withMembership(['a', 'b'], 'a', true)).toEqual(['a', 'b']);
  });
});

describe('swaps', () => {
  const push = day('push', 0, ['bench', 'fly']);
  const swap = (exerciseId: string, from: string, date: string, at = '10'): Session => ({
    ...session(exerciseId, date, 'push'),
    id: `${exerciseId}-${date}-${at}`,
    swappedFrom: from,
    createdAt: `${date}T${at}:00:00.000Z`,
  });

  it('shows a stand-in on its day, only on the date it was done', () => {
    const sessions = [swap('db-press', 'bench', '2026-12-01')];
    expect(swapsOn(push, sessions, '2026-12-01')).toEqual(new Map([['bench', 'db-press']]));
    expect(swapsOn(push, sessions, '2026-12-02').size).toBe(0);
    expect(swapsOn(day('legs', 1, ['bench']), sessions, '2026-12-01').size).toBe(0);
  });

  it('ignores it once the original is done that day, left the day, or the stand-in is in the day', () => {
    const date = '2026-12-01';
    expect(swapsOn(push, [swap('db-press', 'bench', date), session('bench', date, 'push')], date).size).toBe(0);
    expect(swapsOn(day('push', 0, ['fly']), [swap('db-press', 'bench', date)], date).size).toBe(0);
    expect(swapsOn(push, [swap('fly', 'bench', date)], date).size).toBe(0);
  });

  it('uses the latest stand-in when there were several', () => {
    const date = '2026-12-01';
    const sessions = [swap('incline', 'bench', date, '11'), swap('db-press', 'bench', date, '10')];
    expect(swapsOn(push, sessions, date).get('bench')).toBe('incline');
  });

  it('counts the original as done, so "Next" skips it', () => {
    const date = '2026-12-01';
    const done = doneInDay(push, [swap('db-press', 'bench', date)], date);
    expect([...done].sort()).toEqual(['bench', 'db-press']);
    expect(nextExercise(push.exerciseIds, 'bench', done)).toBe('fly');
  });

  it('lists past stand-ins for an exercise, most recently used first', () => {
    const sessions = [
      swap('db-press', 'bench', '2026-11-01'),
      swap('db-press', 'bench', '2026-11-08'),
      swap('incline', 'bench', '2026-11-15'),
      swap('cable', 'fly', '2026-11-20'),
      session('db-press', '2026-11-22'),
    ];
    expect(pastAlternatives('bench', sessions)).toEqual([
      { exerciseId: 'incline', count: 1, last: '2026-11-15' },
      { exerciseId: 'db-press', count: 2, last: '2026-11-08' },
    ]);
    expect(pastAlternatives('squat', sessions)).toEqual([]);
  });
});

describe("today's order", () => {
  it('follows the plan when nothing was changed for today', () => {
    expect(orderForToday(['a', 'b', 'c'], null)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the order changed for today, dropping removed and adding new exercises at the end', () => {
    expect(orderForToday(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
    expect(orderForToday(['a', 'b', 'd'], ['c', 'b', 'a'])).toEqual(['b', 'a', 'd']);
    expect(orderForToday(['a', 'b'], ['b', 'b', 'a'])).toEqual(['b', 'a']);
  });

  it('gives the exercises either side, wrapping round, and the position', () => {
    expect(neighbours(['a', 'b', 'c'], 'b')).toEqual({ prev: 'a', next: 'c', position: 2 });
    expect(neighbours(['a', 'b', 'c'], 'a')).toEqual({ prev: 'c', next: 'b', position: 1 });
    expect(neighbours(['a', 'b', 'c'], 'c')).toEqual({ prev: 'b', next: 'a', position: 3 });
  });

  it('has no neighbours when alone or not in the day', () => {
    expect(neighbours(['a'], 'a')).toBeUndefined();
    expect(neighbours(['a', 'b'], 'z')).toBeUndefined();
  });

  it('"Next" follows the order given', () => {
    expect(nextExercise(['c', 'a', 'b'], 'c', new Set(['c']))).toBe('a');
  });
});
