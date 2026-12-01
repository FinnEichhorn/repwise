import { describe, expect, it } from 'vitest';
import {
  daysContaining,
  exercisesDoneOn,
  exercisesInDay,
  exercisesWithoutDay,
  lastTrained,
  moveItem,
  nextExercise,
  sortDays,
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
    expect(nextExercise(d, 'a', new Set(['a']))).toBe('b');
    expect(nextExercise(d, 'b', new Set(['a', 'b', 'c']))).toBe('d');
    expect(nextExercise(d, 'd', new Set(['b', 'c', 'd']))).toBe('a');
    expect(nextExercise(d, 'c', new Set(['a', 'b', 'c', 'd']))).toBeUndefined();
  });

  it('handles an exercise opened from a day it is not in', () => {
    expect(nextExercise(day('x', 0, ['a', 'b']), 'z', new Set())).toBe('a');
  });
});

describe('withMembership', () => {
  it('adds to the end and removes without reordering the rest', () => {
    expect(withMembership(['a', 'b'], 'c', true)).toEqual(['a', 'b', 'c']);
    expect(withMembership(['a', 'b', 'c'], 'b', false)).toEqual(['a', 'c']);
    expect(withMembership(['a', 'b'], 'a', true)).toEqual(['a', 'b']);
  });
});
