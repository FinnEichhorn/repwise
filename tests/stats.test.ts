import { describe, expect, it } from 'vitest';
import {
  averageSpeed,
  bestE1RM,
  cardioDistance,
  cardioMetricValue,
  cardioSeconds,
  compareCardio,
  compareSet,
  detectPRs,
  estimate1RM,
  isUniform,
  lastSession,
  metricValue,
  newestFirst,
  partDistance,
  speedOver,
  topSet,
  topSpeed,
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

describe('metricValue', () => {
  const s = sets([60, 10], [70, 5]);
  it('computes each chart metric', () => {
    expect(metricValue(s, 'top')).toBe(70);
    expect(metricValue(s, 'e1rm')).toBe(81.67);
    expect(metricValue(s, 'volume')).toBe(950);
    expect(metricValue(s, 'reps')).toBe(15);
  });
});

describe('cardio', () => {
  const cardio = (date: string, ...parts: [number, number][]): Session => ({
    ...session(date, []),
    cardio: parts.map(([seconds, speed]) => ({ seconds, speed })),
  });

  it('adds up time and distance, and averages speed over the parts that have one', () => {
    const parts = [
      { seconds: 300, speed: 6 },
      { seconds: 1200, speed: 10 },
      { seconds: 600, speed: 0 },
    ];
    expect(cardioSeconds(parts)).toBe(2100);
    expect(cardioDistance(parts)).toBeCloseTo(0.5 + 3.3333, 3);
    expect(averageSpeed(parts)).toBeCloseTo(9.2, 6); // 3.83 km over the 25 timed minutes
    expect(topSpeed(parts)).toBe(10);
  });

  it('has no average speed when nothing has a speed', () => {
    expect(averageSpeed([{ seconds: 600, speed: 0 }])).toBe(0);
    expect(cardioMetricValue([{ seconds: 600, speed: 0 }], 'distance')).toBe(0);
  });

  it('gives chart values: distance, minutes and average speed', () => {
    const parts = [{ seconds: 1800, speed: 10 }];
    expect(cardioMetricValue(parts, 'distance')).toBe(5);
    expect(cardioMetricValue(parts, 'time')).toBe(30);
    expect(cardioMetricValue(parts, 'speed')).toBe(10);
  });

  it('compares a part with the same part last time', () => {
    expect(compareCardio({ seconds: 1800, speed: 10 }, { seconds: 1860, speed: 10.5 })).toEqual({ seconds: 60, speed: 0.5, distance: 0.42 });
    expect(compareCardio(undefined, { seconds: 1800, speed: 10 })).toBeNull();
  });

  it('uses a logged distance as it is, and works out its speed', () => {
    expect(speedOver(5, 1500)).toBe(12); // 5 km in 25 min
    expect(speedOver(5, 0)).toBe(0);
    const run = { seconds: 1513, speed: speedOver(5, 1513), distance: 5 };
    expect(partDistance(run)).toBe(5);
    expect(cardioDistance([run, { seconds: 600, speed: 6 }])).toBeCloseTo(6, 6);
    expect(cardioMetricValue([run], 'distance')).toBe(5);
    expect(averageSpeed([run])).toBeCloseTo(11.897, 3);
  });

  it('compares distances whether the last part was logged by speed or by distance', () => {
    const lastTime = { seconds: 1800, speed: 10 }; // 5 km
    const today = { seconds: 1800, speed: speedOver(5.5, 1800), distance: 5.5 };
    expect(compareCardio(lastTime, today)).toMatchObject({ seconds: 0, distance: 0.5 });
  });

  it('finds a farthest-distance record from logged distances', () => {
    const first: Session = { ...session('2026-11-01', []), cardio: [{ seconds: 1800, speed: 10, distance: 5 }] };
    const farther: Session = { ...session('2026-11-02', []), cardio: [{ seconds: 2400, speed: 10, distance: 6.6 }] };
    expect(detectPRs([first, farther]).get(farther.id)).toEqual(['distance', 'time']);
  });

  it('finds distance, time and speed records', () => {
    const first = cardio('2026-11-01', [1800, 10]);
    const longer = cardio('2026-11-03', [2400, 9]); // 40 min, 6 km: farther and longer, not faster
    const faster = cardio('2026-11-05', [600, 12]); // short sprint: fastest only
    const same = cardio('2026-11-07', [600, 12]);
    const prs = detectPRs([same, faster, longer, first]);
    expect(prs.get(first.id)).toBeUndefined();
    expect(prs.get(longer.id)).toEqual(['distance', 'time']);
    expect(prs.get(faster.id)).toEqual(['speed']);
    expect(prs.get(same.id)).toBeUndefined();
  });
});

describe('warm-up sets', () => {
  const w = (weight: number, reps: number): SetEntry => ({ weight, reps, warmup: true });

  it('are left out of every metric', () => {
    const mixed = [w(100, 5), ...sets([60, 8], [60, 8])];
    expect(metricValue(mixed, 'top')).toBe(60);
    expect(metricValue(mixed, 'e1rm')).toBe(76);
    expect(metricValue(mixed, 'volume')).toBe(960);
    expect(metricValue(mixed, 'reps')).toBe(16);
  });

  it('never set a PR, and a session of only warm-ups is skipped', () => {
    const prs = detectPRs([
      session('2026-11-01', sets([60, 8])),
      session('2026-11-03', [w(80, 5), ...sets([60, 8])]),
      session('2026-11-05', [w(90, 3)]),
      session('2026-11-07', sets([62.5, 8])),
    ]);
    expect([...prs.values()]).toEqual([['weight', 'e1rm']]);
  });
});
