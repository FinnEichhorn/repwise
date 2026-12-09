import { describe, expect, it } from 'vitest';
import { parseBackup } from '../src/backup';
import { nameKey } from '../src/names';
import { rollingPeriod, summarize } from '../src/summary';
import { currentBreak, daysOff, endBreak, isOff, parseTimeOff, startBreak } from '../src/timeoff';
import type { Exercise, Session } from '../src/types';
import { setGoal, volumeRange, withoutTimeOff } from '../src/volume';

const TODAY = '2026-12-09'; // a Wednesday
const bench: Exercise = { id: 'bench', name: 'Bench press', nameKey: nameKey('Bench press'), createdAt: '2026-01-01T00:00:00.000Z' };
let counter = 0;
const session = (date: string): Session => {
  counter += 1;
  return { id: `s${counter}`, exerciseId: 'bench', date, sets: [{ weight: 60, reps: 8 }], createdAt: `${date}T10:00:00.000Z` };
};

describe('breaks', () => {
  it('starts one today, and only one at a time', () => {
    const list = startBreak(undefined, '2026-12-01');
    expect(list).toEqual([{ from: '2026-12-01' }]);
    expect(startBreak(list, TODAY)).toEqual(list);
    expect(currentBreak(list)).toEqual({ from: '2026-12-01' });
  });

  it('ends yesterday when back today, and drops one started today', () => {
    expect(endBreak([{ from: '2026-12-01' }], TODAY)).toEqual([{ from: '2026-12-01', to: '2026-12-08' }]);
    expect(endBreak([{ from: TODAY }], TODAY)).toEqual([]);
    expect(endBreak([{ from: '2026-11-01', to: '2026-11-03' }, { from: TODAY }], TODAY)).toEqual([{ from: '2026-11-01', to: '2026-11-03' }]);
  });

  it('counts the days off in a range; one still going covers every day from its start', () => {
    const list = [{ from: '2026-11-01', to: '2026-11-03' }, { from: '2026-12-08' }];
    expect(isOff(list, '2026-11-02')).toBe(true);
    expect(isOff(list, '2026-11-04')).toBe(false);
    expect(isOff(list, '2027-01-01')).toBe(true);
    expect(daysOff(list, '2026-11-02', '2026-12-09')).toBe(4);
    expect(daysOff(undefined, '2026-11-02', '2026-12-09')).toBe(0);
  });

  it('reads breaks from a backup, leaving out bad ones and extra breaks still going', () => {
    expect(
      parseTimeOff([
        { from: '2026-11-01', to: '2026-11-03' },
        { from: '2026-11-05', to: '2026-11-04' },
        { from: 'soon' },
        null,
        { from: '2026-12-01' },
        { from: '2026-12-05' },
      ]),
    ).toEqual([{ from: '2026-11-01', to: '2026-11-03' }, { from: '2026-12-05' }]);
    expect(parseTimeOff('nope')).toEqual([]);
  });

  it('survives a backup round trip', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'repwise',
        version: 3,
        exercises: [],
        sessions: [],
        settings: { unit: 'kg', step: 2.5, timeOff: [{ from: '2026-11-01', to: '2026-11-03' }] },
      }),
    );
    expect(backup.settings.timeOff).toEqual([{ from: '2026-11-01', to: '2026-11-03' }]);
  });
});

describe('summary with time off', () => {
  it('leaves the days off out of workouts a week and scales the comparison', () => {
    const sessions = ['2026-10-20', '2026-11-02', '2026-11-12', '2026-11-20', '2026-12-08'].map(session);
    // 2026-11-09 to 2026-12-09 is 31 days; 14 of them off leaves 17.
    const s = summarize(rollingPeriod('1m', TODAY), sessions, [bench], [{ from: '2026-11-21', to: '2026-12-04' }]);
    expect(s.daysOff).toBe(14);
    expect(s.workouts).toBe(3);
    expect(s.perWeek).toBeCloseTo(3 / (17 / 7), 1);
    expect(s.workoutsBefore).toBe(Math.round((2 * 17) / 31));
  });

  it('doesn’t say workouts a week when under a week is left', () => {
    const s = summarize(rollingPeriod('1m', TODAY), [session('2026-11-10')], [bench], [{ from: '2026-11-12' }]);
    expect(s.perWeek).toBeNull();
  });

  it('skips a week on a break without a workout instead of breaking the run', () => {
    const sessions = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-12-07'].map(session);
    expect(summarize(rollingPeriod('1m', TODAY), sessions, [bench]).bestStreakWeeks).toBe(3);
    expect(summarize(rollingPeriod('1m', TODAY), sessions, [bench], [{ from: '2026-11-30', to: '2026-12-06' }]).bestStreakWeeks).toBe(4);
  });
});

describe('volume goals with time off', () => {
  it('takes the days off out of the weeks a goal is multiplied by', () => {
    const range = withoutTimeOff(volumeRange('4w', TODAY), [{ from: '2026-11-26', to: '2026-12-02' }]);
    expect(range.daysOff).toBe(7);
    expect(range.weeks).toBe(3);
    expect(setGoal(range, 15)).toBe(45);
    expect(withoutTimeOff(volumeRange('week', TODAY), [{ from: '2026-12-07' }]).weeks).toBe(0);
    expect(withoutTimeOff(volumeRange('4w', TODAY), undefined).weeks).toBe(4);
  });
});
