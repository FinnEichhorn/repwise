import { describe, expect, it } from 'vitest';
import { changeLabel, inRange, parseBodyWeight, rangeStart, type WeightRange } from '../src/bodyweight';
import type { BodyWeight } from '../src/types';

const w = (date: string, lb: number): BodyWeight => ({ date, lb, createdAt: '2026-01-01T00:00:00.000Z' });

describe('rangeStart', () => {
  it.each<[WeightRange, string, string | null]>([
    ['1m', '2026-12-03', '2026-11-03'],
    ['1m', '2026-03-31', '2026-02-28'],
    ['1m', '2024-03-31', '2024-02-29'],
    ['1m', '2026-01-15', '2025-12-15'],
    ['6m', '2026-12-03', '2026-06-03'],
    ['6m', '2026-08-31', '2026-02-28'],
    ['1y', '2026-12-03', '2025-12-03'],
    ['1y', '2024-02-29', '2023-02-28'],
    ['all', '2026-12-03', null],
  ])('%s before %s starts on %s', (range, today, start) => {
    expect(rangeStart(range, today)).toBe(start);
  });
});

describe('inRange', () => {
  const entries = [w('2026-12-01', 180), w('2025-01-01', 200), w('2026-11-03', 182), w('2026-11-02', 183), w('2026-07-01', 190)];

  it('keeps the range, oldest first, including its first day', () => {
    expect(inRange(entries, '1m', '2026-12-03').map((e) => e.date)).toEqual(['2026-11-03', '2026-12-01']);
  });

  it('keeps everything for all time', () => {
    expect(inRange(entries, 'all', '2026-12-03').map((e) => e.lb)).toEqual([200, 190, 183, 182, 180]);
  });

  it('leaves out anything after today', () => {
    expect(inRange([w('2026-12-04', 1)], 'all', '2026-12-03')).toEqual([]);
  });
});

describe('parseBodyWeight', () => {
  it.each([
    ['182.4', 182.4],
    ['182,4', 182.4],
    [' 175 ', 175],
    ['180.06', 180.1],
  ])('reads %j as %s lb', (text, lb) => {
    expect(parseBodyWeight(text)).toEqual({ lb });
  });

  it.each(['', 'abc', '-5', '0', '5', '1500'])('rejects %j', (text) => {
    expect(parseBodyWeight(text)).toHaveProperty('error');
  });
});

describe('changeLabel', () => {
  it('shows the change from first to last', () => {
    expect(changeLabel([w('2026-01-01', 185), w('2026-02-01', 181.8)])).toBe('−3.2 lb');
    expect(changeLabel([w('2026-01-01', 180), w('2026-02-01', 181.5)])).toBe('+1.5 lb');
    expect(changeLabel([w('2026-01-01', 180), w('2026-02-01', 180)])).toBe('±0 lb');
  });

  it('needs two weigh-ins', () => {
    expect(changeLabel([w('2026-01-01', 180)])).toBeNull();
  });
});
