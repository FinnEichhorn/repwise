import { describe, expect, it } from 'vitest';
import {
  bestE1RM,
  compareSet,
  detectPRs,
  estimate1RM,
  isUniform,
  lastSession,
  metricValue,
  newestFirst,
  suggestNext,
  topSet,
  totalReps,
  volume,
} from '../src/stats';
import type { Session, SetEntry } from '../src/types';

const sets = (...pairs: [number, number][]): SetEntry[] => pairs.map(([weight, reps]) => ({ weight, reps }));

let counter = 0;
function session(date: string, s: SetEntry[], createdAt = `${date}T10:00:00.000Z`): Session {
  counter += 1;
  return { id: `s${counter}`, exerciseId: 'e1', date, sets: s, createdAt };
}

describe('volume and reps', () => {
  it('sums weight × reps over varied sets', () => {
    expect(volume(sets([60, 8], [65, 6], [70, 5]))).toBe(480 + 390 + 350);
  });
  it('is 0 for no sets', () => {
    expect(volume([])).toBe(0);
    expect(totalReps([])).toBe(0);
  });
  it('counts total reps', () => {
    expect(totalReps(sets([0, 10], [0, 8]))).toBe(18);
  });
});

describe('estimate1RM', () => {
  it('uses Epley', () => {
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2);
  });
  it('returns the weight itself for a single rep', () => {
    expect(estimate1RM(140, 1)).toBe(140);
  });
  it('is 0 for bodyweight or zero reps', () => {
    expect(estimate1RM(0, 12)).toBe(0);
    expect(estimate1RM(60, 0)).toBe(0);
  });
  it('picks the best set of a session', () => {
    // 60×10 -> 80, 70×5 -> 81.67
    expect(bestE1RM(sets([60, 10], [70, 5]))).toBeCloseTo(81.67, 2);
  });
});

describe('topSet', () => {
  it('picks the heaviest set', () => {
    expect(topSet(sets([60, 8], [70, 5], [65, 6]))).toEqual({ weight: 70, reps: 5 });
  });
  it('breaks ties on reps', () => {
    expect(topSet(sets([70, 5], [70, 6]))).toEqual({ weight: 70, reps: 6 });
  });
  it('is undefined for no sets', () => {
    expect(topSet([])).toBeUndefined();
  });
});

describe('isUniform', () => {
  it('is true when every set matches', () => {
    expect(isUniform(sets([60, 8], [60, 8], [60, 8]))).toBe(true);
  });
  it('is false for varied weights or reps', () => {
    expect(isUniform(sets([60, 8], [65, 8]))).toBe(false);
    expect(isUniform(sets([60, 8], [60, 7]))).toBe(false);
  });
  it('is false for no sets', () => {
    expect(isUniform([])).toBe(false);
  });
});

describe('ordering', () => {
  it('orders by date, then by when logged', () => {
    const a = session('2026-11-01', sets([60, 8]));
    const b = session('2026-11-05', sets([60, 8]), '2026-11-05T08:00:00.000Z');
    const c = session('2026-11-05', sets([62.5, 8]), '2026-11-05T09:00:00.000Z');
    expect(newestFirst([a, c, b]).map((s) => s.id)).toEqual([c.id, b.id, a.id]);
    expect(lastSession([b, a, c])?.id).toBe(c.id);
  });
  it('uses the training date, not the logging time, for back-dated sessions', () => {
    const recent = session('2026-11-10', sets([60, 8]), '2026-11-10T10:00:00.000Z');
    const backDated = session('2026-11-03', sets([55, 8]), '2026-11-11T10:00:00.000Z');
    expect(lastSession([recent, backDated])?.id).toBe(recent.id);
  });
  it('returns undefined when there are no sessions', () => {
    expect(lastSession([])).toBeUndefined();
  });
});

describe('detectPRs', () => {
  it('never marks the first session', () => {
    expect(detectPRs([session('2026-11-01', sets([100, 5]))]).size).toBe(0);
  });
  it('flags heavier weight and better estimated 1RM', () => {
    const first = session('2026-11-01', sets([60, 8], [60, 8]));
    const heavier = session('2026-11-04', sets([62.5, 8]));
    const sameWeightMoreReps = session('2026-11-07', sets([62.5, 10]));
    const worse = session('2026-11-10', sets([50, 5]));
    const prs = detectPRs([worse, sameWeightMoreReps, first, heavier]);
    expect(prs.get(heavier.id)).toEqual(['weight', 'e1rm']);
    expect(prs.get(sameWeightMoreReps.id)).toEqual(['e1rm']);
    expect(prs.has(first.id)).toBe(false);
    expect(prs.has(worse.id)).toBe(false);
  });
  it('tracks rep records for bodyweight sets', () => {
    const a = session('2026-11-01', sets([0, 10], [0, 8]));
    const b = session('2026-11-03', sets([0, 12]));
    const c = session('2026-11-05', sets([0, 11]));
    const prs = detectPRs([a, b, c]);
    expect(prs.get(b.id)).toEqual(['reps']);
    expect(prs.has(c.id)).toBe(false);
  });
  it('does not flag a tie', () => {
    const a = session('2026-11-01', sets([60, 8]));
    const b = session('2026-11-03', sets([60, 8]));
    expect(detectPRs([a, b]).size).toBe(0);
  });
});

describe('compareSet', () => {
  it('returns the change from the same set last time', () => {
    expect(compareSet({ weight: 70, reps: 5 }, { weight: 70, reps: 6 })).toEqual({ weight: 0, reps: 1 });
    expect(compareSet({ weight: 60, reps: 8 }, { weight: 62.5, reps: 7 })).toEqual({ weight: 2.5, reps: -1 });
  });
  it('avoids floating point noise', () => {
    expect(compareSet({ weight: 0.1, reps: 5 }, { weight: 0.3, reps: 5 })?.weight).toBe(0.2);
  });
  it('is null for a set that did not exist last time', () => {
    expect(compareSet(undefined, { weight: 60, reps: 8 })).toBeNull();
  });
});

describe('suggestNext', () => {
  const last = (s: SetEntry[]) => session('2026-11-01', s);

  it('suggests more weight when every set hit the same reps', () => {
    expect(suggestNext(last(sets([60, 8], [60, 8], [60, 8])), 2.5)).toEqual({
      kind: 'add-weight',
      weight: 60,
      reps: 8,
      next: 62.5,
    });
  });
  it('suggests filling the reps when later sets fell short', () => {
    expect(suggestNext(last(sets([60, 8], [60, 7], [60, 6])), 2.5)).toEqual({ kind: 'fill-reps', weight: 60, reps: 8 });
  });
  it('suggests beating one set when weights varied', () => {
    expect(suggestNext(last(sets([60, 8], [65, 6], [70, 5])), 2.5)).toEqual({ kind: 'beat-one', step: 2.5 });
  });
  it('suggests another rep for bodyweight work', () => {
    expect(suggestNext(last(sets([0, 10], [0, 8])), 2.5)).toEqual({ kind: 'add-rep' });
  });
  it('has nothing to say without a previous session', () => {
    expect(suggestNext(undefined, 2.5)).toBeUndefined();
  });
});

describe('metricValue', () => {
  const s = sets([60, 10], [70, 5]);
  it('computes each chart metric', () => {
    expect(metricValue(s, 'top')).toBe(70);
    expect(metricValue(s, 'e1rm')).toBe(81.67);
    expect(metricValue(s, 'volume')).toBe(950);
    expect(metricValue(s, 'reps')).toBe(15);
  });
});
