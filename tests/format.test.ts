import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  displayCardio,
  displaySets,
  distanceUnit,
  fmtNum,
  formatCardio,
  formatDuration,
  formatSession,
  formatSets,
  formatWeight,
  fromDisplay,
  isISODate,
  lastTrainedLabel,
  parseDuration,
  parseNumber,
  plainDuration,
  relativeDay,
  speedFromDisplay,
  speedUnit,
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

describe('cardio formatting', () => {
  it('converts speed between km/h and mph, following the weight unit', () => {
    expect(speedUnit('kg')).toBe('km/h');
    expect(speedUnit('lb')).toBe('mph');
    expect(distanceUnit('lb')).toBe('mi');
    expect(speedFromDisplay(10, 'kg')).toBe(10);
    expect(speedFromDisplay(6, 'lb')).toBeCloseTo(9.656, 3);
    expect(displayCardio([{ seconds: 600, speed: 9.656064 }], 'lb')).toEqual([{ seconds: 600, speed: 6 }]);
  });

  it.each([
    [1800, '30 min'],
    [1530, '25:30 min'],
    [3600, '1 h'],
    [3900, '1 h 5 min'],
    [3930, '1:05:30 h'],
    [45, '0:45 min'],
  ])('formatDuration(%i) is %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it.each([
    ['30', 1800],
    ['25.5', 1530],
    ['25,5', 1530],
    ['25:30', 1530],
    ['1:05:30', 3930],
    [' 90 ', 5400],
  ])('parseDuration(%s) is %i seconds', (text, seconds) => {
    expect(parseDuration(text)).toBe(seconds);
  });

  it.each(['', 'abc', '25:60', '1:60:00', '1:2:3:4', '-5', '25:'])('parseDuration rejects %j', (text) => {
    expect(parseDuration(text)).toBeNull();
  });

  it('writes a time back the way it is typed', () => {
    expect(plainDuration(1800)).toBe('30');
    expect(plainDuration(1530)).toBe('25:30');
    expect(plainDuration(5405)).toBe('90:05');
    expect(parseDuration(plainDuration(5405))).toBe(5405);
  });

  it('summarises one part, several parts, and parts without a speed', () => {
    expect(formatCardio([{ seconds: 1800, speed: 10 }], 'kg')).toBe('30 min @ 10 km/h · 5 km');
    expect(
      formatCardio(
        [
          { seconds: 300, speed: 6 },
          { seconds: 1200, speed: 10 },
        ],
        'kg',
      ),
    ).toBe('5 min @ 6, 20 min @ 10 km/h · 25 min · 3.83 km');
    expect(formatCardio([{ seconds: 1200, speed: 0 }], 'kg')).toBe('20 min');
    expect(formatCardio([{ seconds: 1800, speed: 6 }], 'lb')).toBe('30 min @ 6 mph · 3 mi');
  });

  it('formats any session by what it holds', () => {
    const base = { id: 's', exerciseId: 'e', date: '2026-11-01', createdAt: 'x' };
    expect(formatSession({ ...base, sets: [{ weight: 60, reps: 8 }] }, 'kg')).toBe('1 × 8 @ 60 kg');
    expect(formatSession({ ...base, sets: [], cardio: [{ seconds: 1800, speed: 10 }] }, 'kg')).toBe('30 min @ 10 km/h · 5 km');
  });
});
