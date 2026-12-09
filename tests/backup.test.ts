import { describe, expect, it } from 'vitest';
import { BACKUP_VERSION, BackupFormatError, parseBackup } from '../src/backup';

function valid() {
  return {
    app: 'repwise',
    version: 1,
    exportedAt: '2026-12-01T10:00:00.000Z',
    settings: { unit: 'kg', step: 2.5 },
    exercises: [{ id: 'e1', name: ' Bench  Press', nameKey: 'ignored', createdAt: '2026-11-01T10:00:00.000Z' }],
    sessions: [
      {
        id: 's1',
        exerciseId: 'e1',
        date: '2026-11-01',
        sets: [
          { weight: 60, reps: 8 },
          { weight: 65, reps: 6 },
        ],
        note: '  seat 4 ',
        createdAt: '2026-11-01T10:00:00.000Z',
      },
    ],
  };
}

const parse = (data: unknown) => parseBackup(JSON.stringify(data));

describe('parseBackup', () => {
  it('accepts a valid backup and tidies names and notes', () => {
    const backup = parse(valid());
    expect(backup.exercises[0]).toMatchObject({ name: 'Bench Press', nameKey: 'bench press' });
    expect(backup.sessions[0]?.note).toBe('seat 4');
    expect(backup.sessions[0]?.sets).toHaveLength(2);
  });

  it('falls back to default settings when they are missing or invalid', () => {
    const data = { ...valid(), settings: { unit: 'stone', step: -1 } };
    expect(parse(data).settings).toEqual({ unit: 'kg', step: 2.5 });
  });

  it('keeps summary reminders set to every 6 months or off, and drops anything else', () => {
    const withReminders = (summaryReminders: unknown) =>
      parse({ ...valid(), settings: { unit: 'kg', step: 2.5, summaryReminders } }).settings.summaryReminders;
    expect(withReminders('half')).toBe('half');
    expect(withReminders('off')).toBe('off');
    expect(withReminders('weekly')).toBeUndefined();
  });

  it('keeps a chosen light or dark theme and drops anything else', () => {
    const withTheme = (theme: unknown) => parse({ ...valid(), settings: { unit: 'kg', step: 2.5, theme } }).settings.theme;
    expect(withTheme('dark')).toBe('dark');
    expect(withTheme('light')).toBe('light');
    expect(withTheme('auto')).toBeUndefined();
    expect(withTheme('purple')).toBeUndefined();
    expect(parse(valid()).settings.theme).toBeUndefined();
  });

  it('keeps whether the welcome was seen', () => {
    expect(parse({ ...valid(), settings: { unit: 'kg', step: 2.5, seenWelcome: true } }).settings.seenWelcome).toBe(true);
    expect(parse({ ...valid(), settings: { unit: 'kg', step: 2.5, seenWelcome: 'yes' } }).settings.seenWelcome).toBeUndefined();
  });

  it('keeps the rest timer length and drops a bad one', () => {
    const withRest = (restSeconds: unknown) => parse({ ...valid(), settings: { unit: 'kg', step: 2.5, restSeconds } }).settings.restSeconds;
    expect(withRest(90)).toBe(90);
    expect(withRest(-5)).toBeUndefined();
    expect(withRest('90')).toBeUndefined();
    expect(parse(valid()).settings.restSeconds).toBeUndefined();
  });

  it('keeps valid weekly set goals and drops the rest', () => {
    const goals = { Chest: 12, Calves: 0, Back: 41, Quads: 2.5, Cardio: 10, Wings: 5 };
    const data = { ...valid(), settings: { unit: 'kg', step: 2.5, setGoals: goals } };
    expect(parse(data).settings.setGoals).toEqual({ Chest: 12, Calves: 0 });
    expect(parse(valid()).settings.setGoals).toBeUndefined();
    const junk = { ...valid(), settings: { unit: 'kg', step: 2.5, setGoals: { Chest: 'lots' } } };
    expect(parse(junk).settings.setGoals).toBeUndefined();
  });

  it.each([
    ['not JSON', null],
    ['another app', { ...valid(), app: 'other' }],
    ['a newer version', { ...valid(), version: 5 }],
    ['duplicate names', { ...valid(), exercises: [...valid().exercises, { ...valid().exercises[0], id: 'e2', name: 'bench press' }] }],
    ['an orphan session', { ...valid(), sessions: [{ ...valid().sessions[0], exerciseId: 'nope' }] }],
    ['a bad date', { ...valid(), sessions: [{ ...valid().sessions[0], date: '2026-13-01' }] }],
    ['a session without sets', { ...valid(), sessions: [{ ...valid().sessions[0], sets: [] }] }],
    ['a negative weight', { ...valid(), sessions: [{ ...valid().sessions[0], sets: [{ weight: -5, reps: 5 }] }] }],
    ['fractional reps', { ...valid(), sessions: [{ ...valid().sessions[0], sets: [{ weight: 50, reps: 5.5 }] }] }],
  ])('rejects %s', (_label, data) => {
    const text = data === null ? '{not json' : JSON.stringify(data);
    expect(() => parseBackup(text)).toThrow(BackupFormatError);
  });

  it('asks for an app update when the backup comes from a newer version', () => {
    const text = JSON.stringify({ ...valid(), version: BACKUP_VERSION + 1 });
    expect(() => parseBackup(text)).toThrow(/newer version of Repwise\. Update the app/);
  });

  it('restores backups exported under the old app name', () => {
    expect(parse({ ...valid(), app: 'ratchet' }).exercises).toHaveLength(1);
  });

  it('restores a version 1 file (made before splits existed) with no days', () => {
    const backup = parse(valid());
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.days).toEqual([]);
    expect(backup.weights).toEqual([]);
  });

  it('reads weigh-ins from a version 4 file', () => {
    const weights = [{ date: '2026-12-01', lb: 182.4, createdAt: '2026-12-01T07:00:00.000Z' }];
    expect(parse({ ...valid(), version: 4, weights }).weights).toEqual(weights);
  });

  it.each([
    ['a non-list', 'nope'],
    ['a bad date', [{ date: '2026-02-30', lb: 180, createdAt: 'x' }]],
    ['a bad weight', [{ date: '2026-12-01', lb: -1, createdAt: 'x' }]],
    ['a missing weight', [{ date: '2026-12-01', createdAt: 'x' }]],
    [
      'a repeated date',
      [
        { date: '2026-12-01', lb: 180, createdAt: 'x' },
        { date: '2026-12-01', lb: 181, createdAt: 'x' },
      ],
    ],
  ])('rejects weigh-ins with %s', (_label, weights) => {
    expect(() => parse({ ...valid(), version: 4, weights })).toThrow(BackupFormatError);
  });

  it('reads days from a version 2 file, keeping session day links', () => {
    const data = {
      ...valid(),
      version: 2,
      days: [{ id: 'd1', name: ' Chest  & Back ', order: 0, exerciseIds: ['e1', 'e1'], createdAt: '2026-11-01T00:00:00.000Z' }],
      sessions: [{ ...valid().sessions[0], dayId: 'd1' }],
    };
    const backup = parse(data);
    expect(backup.days[0]).toMatchObject({ name: 'Chest & Back', nameKey: 'chest & back', exerciseIds: ['e1'] });
    expect(backup.sessions[0]?.dayId).toBe('d1');
  });

  it('keeps what a session stood in for only alongside its day and a known exercise', () => {
    const e2 = { id: 'e2', name: 'Dumbbell press', createdAt: '2026-11-01T10:00:00.000Z' };
    const day = { id: 'd1', name: 'Push', order: 0, exerciseIds: ['e2'], createdAt: '2026-11-01T00:00:00.000Z' };
    const base = { ...valid(), version: 2, exercises: [...valid().exercises, e2], days: [day] };
    const sessionWith = (extra: object) => parse({ ...base, sessions: [{ ...valid().sessions[0], ...extra }] }).sessions[0];
    expect(sessionWith({ dayId: 'd1', swappedFrom: 'e2' })?.swappedFrom).toBe('e2');
    expect(sessionWith({ swappedFrom: 'e2' })?.swappedFrom).toBeUndefined();
    expect(sessionWith({ dayId: 'd1', swappedFrom: 'gone' })?.swappedFrom).toBeUndefined();
    expect(sessionWith({ dayId: 'd1', swappedFrom: 'e1' })?.swappedFrom).toBeUndefined();
  });

  it('drops a session day link to a day that is not in the file', () => {
    const data = { ...valid(), version: 2, days: [], sessions: [{ ...valid().sessions[0], dayId: 'gone' }] };
    expect(parse(data).sessions[0]?.dayId).toBeUndefined();
  });

  it.each([
    ['a day listing an unknown exercise', [{ id: 'd1', name: 'A', order: 0, exerciseIds: ['nope'], createdAt: 'x' }]],
    [
      'duplicate day names',
      [
        { id: 'd1', name: 'Legs', order: 0, exerciseIds: [], createdAt: 'x' },
        { id: 'd2', name: 'legs', order: 1, exerciseIds: [], createdAt: 'x' },
      ],
    ],
    ['a day without a name', [{ id: 'd1', name: '', order: 0, exerciseIds: [], createdAt: 'x' }]],
  ])('rejects %s', (_label, days) => {
    expect(() => parse({ ...valid(), version: 2, days })).toThrow(BackupFormatError);
  });
});

describe('parseBackup with cardio (v3)', () => {
  const withCardio = (session: Record<string, unknown>, kind: unknown = 'cardio') => ({
    ...valid(),
    version: 3,
    exercises: [{ id: 'e1', name: 'Treadmill run', kind, createdAt: '2026-11-01T10:00:00.000Z' }],
    sessions: [{ id: 's1', exerciseId: 'e1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00.000Z', ...session }],
  });

  it('reads cardio exercises and their time and speed', () => {
    const backup = parse(withCardio({ sets: [], cardio: [{ seconds: 1800, speed: 10 }] }));
    expect(backup.exercises[0]?.kind).toBe('cardio');
    expect(backup.sessions[0]).toMatchObject({ sets: [], cardio: [{ seconds: 1800, speed: 10 }] });
  });

  it('reads parts logged by distance, and exercises logged by distance', () => {
    const data = withCardio({ sets: [], cardio: [{ seconds: 1500, speed: 12, distance: 5 }] });
    data.exercises[0] = { ...data.exercises[0]!, cardioLog: 'distance' } as (typeof data.exercises)[number];
    const backup = parse(data);
    expect(backup.exercises[0]?.cardioLog).toBe('distance');
    expect(backup.sessions[0]?.cardio).toEqual([{ seconds: 1500, speed: 12, distance: 5 }]);
  });

  it('keeps strength exercises without a kind', () => {
    expect(parse(valid()).exercises[0]?.kind).toBeUndefined();
    expect(parse({ ...valid(), exercises: [{ ...valid().exercises[0], kind: 'strength' }] }).exercises[0]?.kind).toBeUndefined();
  });

  it.each([
    ['an unknown kind', withCardio({ cardio: [{ seconds: 60, speed: 1 }] }, 'yoga')],
    ['a cardio session with nothing logged', withCardio({ sets: [], cardio: [] })],
    ['a cardio session with only sets', withCardio({ sets: [{ weight: 60, reps: 8 }] })],
    ['a zero time', withCardio({ cardio: [{ seconds: 0, speed: 10 }] })],
    ['a negative speed', withCardio({ cardio: [{ seconds: 60, speed: -1 }] })],
    ['a zero distance', withCardio({ cardio: [{ seconds: 60, speed: 0, distance: 0 }] })],
    ['a distance that is not a number', withCardio({ cardio: [{ seconds: 60, speed: 1, distance: '5' }] })],
  ])('rejects %s', (_label, data) => {
    expect(() => parse(data)).toThrow(BackupFormatError);
  });
});

describe('parseBackup with muscle groups', () => {
  it('keeps a known group and drops an unknown one', () => {
    const data = valid();
    data.exercises.push({ id: 'e2', name: 'Weird lift', nameKey: 'x', createdAt: '2026-11-01T10:00:00.000Z' });
    Object.assign(data.exercises[0]!, { group: 'Triceps' });
    Object.assign(data.exercises[1]!, { group: 'Legs' });
    const [bench, weird] = parse(data).exercises;
    expect(bench!.group).toBe('Triceps');
    expect(weird).not.toHaveProperty('group');
  });
});

describe('parseBackup with warm-up sets', () => {
  it('keeps warm-up marks', () => {
    const data = valid();
    data.sessions[0]!.sets = [{ weight: 40, reps: 8, warmup: true } as never, { weight: 60, reps: 8 }];
    expect(parse(data).sessions[0]!.sets).toEqual([{ weight: 40, reps: 8, warmup: true }, { weight: 60, reps: 8 }]);
  });
  it('rejects a malformed warm-up mark', () => {
    const data = valid();
    data.sessions[0]!.sets = [{ weight: 40, reps: 8, warmup: 'yes' } as never];
    expect(() => parse(data)).toThrow(BackupFormatError);
  });
});
