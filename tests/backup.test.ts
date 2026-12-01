import { describe, expect, it } from 'vitest';
import { BackupFormatError, parseBackup } from '../src/backup';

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

  it.each([
    ['not JSON', null],
    ['another app', { ...valid(), app: 'other' }],
    ['a newer version', { ...valid(), version: 3 }],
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

  it('restores backups exported under the old app name', () => {
    expect(parse({ ...valid(), app: 'ratchet' }).exercises).toHaveLength(1);
  });

  it('restores a version 1 file (made before splits existed) with no days', () => {
    const backup = parse(valid());
    expect(backup.version).toBe(2);
    expect(backup.days).toEqual([]);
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
