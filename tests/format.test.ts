import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  displaySets,
  fmtNum,
  formatSets,
  formatWeight,
  fromDisplay,
  isISODate,
  lastTrainedLabel,
  parseNumber,
  relativeDay,
  toDisplay,
  todayISO,
} from '../src/format';
import { cleanName, nameKey, validateName } from '../src/names';

describe('formatSets', () => {
  it('shortens identical sets', () => {
    expect(formatSets([{ weight: 60, reps: 8 }, { weight: 60, reps: 8 }, { weight: 60, reps: 8 }], 'kg')).toBe(
      '3 × 8 @ 60 kg',
    );
  });
  it('lists varied sets', () => {
    expect(
      formatSets(
        [
          { weight: 60, reps: 8 },
          { weight: 65, reps: 6 },
          { weight: 70, reps: 5 },
        ],
        'kg',
      ),
    ).toBe('60×8 · 65×6 · 70×5 kg');
  });
  it('handles bodyweight', () => {
    expect(formatSets([{ weight: 0, reps: 10 }, { weight: 0, reps: 10 }], 'kg')).toBe('2 × 10 · bodyweight');
    expect(formatSets([{ weight: 0, reps: 10 }, { weight: 0, reps: 8 }], 'kg')).toBe('BW×10 · BW×8');
    expect(formatSets([{ weight: 0, reps: 10 }, { weight: 10, reps: 6 }], 'kg')).toBe('BW×10 · 10×6 kg');
  });
  it('handles a single set and no sets', () => {
    expect(formatSets([{ weight: 100, reps: 3 }], 'lb')).toBe('1 × 3 @ 100 lb');
    expect(formatSets([], 'kg')).toBe('No sets');
  });
});

describe('numbers and units', () => {
  it('formats without trailing zeros', () => {
    expect(fmtNum(62.5)).toBe('62.5');
    expect(fmtNum(60)).toBe('60');
    expect(fmtNum(61.25)).toBe('61.25');
    expect(fmtNum(12000)).toBe('12,000');
  });
  it('formats weights', () => {
    expect(formatWeight(0, 'kg')).toBe('bodyweight');
    expect(formatWeight(62.5, 'kg')).toBe('62.5 kg');
  });
  it('round-trips pounds through kilograms', () => {
    const kg = fromDisplay(135, 'lb');
    expect(kg).toBeCloseTo(61.235, 3);
    expect(displaySets([{ weight: kg, reps: 5 }], 'lb')).toEqual([{ weight: 135, reps: 5 }]);
    expect(toDisplay(100, 'kg')).toBe(100);
  });
  it('shows kg logged weights in pounds to one decimal', () => {
    expect(displaySets([{ weight: 70, reps: 5 }], 'lb')).toEqual([{ weight: 154.3, reps: 5 }]);
    expect(displaySets([{ weight: 61.25, reps: 5 }], 'kg')).toEqual([{ weight: 61.25, reps: 5 }]);
  });
  it('parses typed numbers, including a decimal comma', () => {
    expect(parseNumber('62.5')).toBe(62.5);
    expect(parseNumber('62,5')).toBe(62.5);
    expect(parseNumber(' 60 ')).toBe(60);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-5')).toBeNull();
    expect(parseNumber('1e3')).toBeNull();
  });
});

describe('dates', () => {
  it('builds the local day', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
  it('validates dates', () => {
    expect(isISODate('2026-02-28')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('26-02-01')).toBe(false);
  });
  it('counts days across month and DST boundaries', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
  });
  it('writes the last-trained note for a day', () => {
    expect(lastTrainedLabel(undefined, '2026-12-01')).toBe('Not trained yet');
    expect(lastTrainedLabel('2026-12-01', '2026-12-01')).toBe('Last trained today');
    expect(lastTrainedLabel('2026-11-30', '2026-12-01')).toBe('Last trained yesterday');
    expect(lastTrainedLabel('2026-11-26', '2026-12-01')).toBe('Last trained Thu 26 Nov · 5 days ago');
    expect(lastTrainedLabel('2026-11-10', '2026-12-01')).toBe('Last trained Tue 10 Nov · 3 weeks ago');
    expect(lastTrainedLabel('2026-08-01', '2026-12-01').startsWith('Last trained ')).toBe(true);
  });

  it('describes recent days in words', () => {
    expect(relativeDay('2026-12-01', '2026-12-01')).toBe('Today');
    expect(relativeDay('2026-11-30', '2026-12-01')).toBe('Yesterday');
    expect(relativeDay('2026-11-26', '2026-12-01')).toBe('5 days ago');
    expect(relativeDay('2026-11-10', '2026-12-01')).toBe('3 weeks ago');
  });
});

describe('names', () => {
  it('tidies whitespace', () => {
    expect(cleanName('  Bench   Press ')).toBe('Bench Press');
  });
  it('treats case and spacing as the same exercise', () => {
    expect(nameKey('Bench Press')).toBe(nameKey(' bench  press'));
  });
  it('rejects empty and overly long names', () => {
    expect(validateName('   ')).not.toBeNull();
    expect(validateName('x'.repeat(61))).not.toBeNull();
    expect(validateName('Squat')).toBeNull();
  });
});
