import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseBackup } from '../src/backup';
import {
  DuplicateDayError,
  DuplicateExerciseError,
  InvalidInputError,
  addDay,
  addExercise,
  addExercisesToDay,
  addExercisesToDayByName,
  closeDb,
  deleteWeight,
  deleteDay,
  deleteExercise,
  deleteSession,
  exportBackup,
  getDay,
  getSettings,
  importBackup,
  listDays,
  listExercises,
  listSessions,
  listWeights,
  renameDay,
  renameExercise,
  reorderDays,
  saveSession,
  saveSettings,
  saveWeight,
  setDayExercises,
  setExerciseDays,
  setCardioLog,
  setExerciseGroup,
  setExerciseKind,
} from '../src/db';
import type { Session } from '../src/types';
import type { MuscleGroup } from '../src/catalog';
import { nameKey } from '../src/names';

beforeEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

function sessionFor(exerciseId: string, id: string, date = '2026-11-01'): Session {
  return {
    id,
    exerciseId,
    date,
    sets: [
      { weight: 60, reps: 8 },
      { weight: 65, reps: 6 },
    ],
    createdAt: `${date}T10:00:00.000Z`,
  };
}

describe('exercises', () => {
  it('adds and lists exercises with tidied names', async () => {
    const bench = await addExercise('  Bench   Press ');
    expect(bench.name).toBe('Bench Press');
    expect(await listExercises()).toEqual([bench]);
  });

  it('refuses a duplicate name regardless of case and spacing', async () => {
    const bench = await addExercise('Bench Press');
    const error = await addExercise('bench  press').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DuplicateExerciseError);
    expect((error as DuplicateExerciseError).existing.id).toBe(bench.id);
  });

  it('refuses an empty name', async () => {
    await expect(addExercise('   ')).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('renames, but not onto another exercise', async () => {
    const bench = await addExercise('Bench');
    await addExercise('Squat');
    expect((await renameExercise(bench.id, 'Bench Press')).name).toBe('Bench Press');
    await expect(renameExercise(bench.id, 'squat')).rejects.toBeInstanceOf(DuplicateExerciseError);
    // Changing only the capitalisation of its own name is fine.
    expect((await renameExercise(bench.id, 'bench press')).name).toBe('bench press');
  });

  it('deletes an exercise together with its sessions only', async () => {
    const bench = await addExercise('Bench');
    const squat = await addExercise('Squat');
    await saveSession(sessionFor(bench.id, 'a'));
    await saveSession(sessionFor(bench.id, 'b', '2026-11-03'));
    await saveSession(sessionFor(squat.id, 'c'));
    await deleteExercise(bench.id);
    expect((await listExercises()).map((e) => e.id)).toEqual([squat.id]);
    expect((await listSessions()).map((s) => s.id)).toEqual(['c']);
  });
});

describe('sessions', () => {
  it('stores different weights per set and lists them per exercise', async () => {
    const bench = await addExercise('Bench');
    const squat = await addExercise('Squat');
    await saveSession(sessionFor(bench.id, 'a'));
    await saveSession(sessionFor(squat.id, 'b'));
    const benchSessions = await listSessions(bench.id);
    expect(benchSessions).toHaveLength(1);
    expect(benchSessions[0]?.sets).toEqual([
      { weight: 60, reps: 8 },
      { weight: 65, reps: 6 },
    ]);
    expect(await listSessions()).toHaveLength(2);
  });

  it('updates a session in place and deletes it', async () => {
    const bench = await addExercise('Bench');
    const session = sessionFor(bench.id, 'a');
    await saveSession(session);
    await saveSession({ ...session, sets: [{ weight: 70, reps: 5 }] });
    expect((await listSessions(bench.id))[0]?.sets).toEqual([{ weight: 70, reps: 5 }]);
    await deleteSession('a');
    expect(await listSessions(bench.id)).toEqual([]);
  });

  it('refuses a session with no sets', async () => {
    await expect(saveSession({ ...sessionFor('x', 'a'), sets: [] })).rejects.toBeInstanceOf(InvalidInputError);
  });
});

describe('settings', () => {
  it('returns defaults, then what was saved', async () => {
    expect(await getSettings()).toEqual({ unit: 'kg', step: 2.5 });
    await saveSettings({ unit: 'lb', step: 5 });
    expect(await getSettings()).toEqual({ unit: 'lb', step: 5 });
  });
});

describe('backup', () => {
  it('exports and re-imports everything, replacing what was there', async () => {
    const bench = await addExercise('Bench');
    await saveSession(sessionFor(bench.id, 'a'));
    await saveSettings({ unit: 'lb', step: 5 });
    const backup = parseBackup(JSON.stringify(await exportBackup()));

    await addExercise('Squat');
    await importBackup(backup);

    expect((await listExercises()).map((e) => e.name)).toEqual(['Bench']);
    expect(await listSessions()).toHaveLength(1);
    expect((await getSettings()).unit).toBe('lb');
  });
});

describe('body weight', () => {
  it('keeps one weigh-in per day, replacing it when saved again', async () => {
    await saveWeight('2026-12-01', 182.4);
    await saveWeight('2026-12-02', 181);
    await saveWeight('2026-12-01', 183);
    expect((await listWeights()).map((w) => [w.date, w.lb])).toEqual([
      ['2026-12-01', 183],
      ['2026-12-02', 181],
    ]);
  });

  it('deletes a weigh-in', async () => {
    await saveWeight('2026-12-01', 182.4);
    await deleteWeight('2026-12-01');
    expect(await listWeights()).toEqual([]);
  });

  it('refuses a bad date or weight', async () => {
    await expect(saveWeight('2026-13-01', 180)).rejects.toBeInstanceOf(InvalidInputError);
    await expect(saveWeight('2026-12-01', 0)).rejects.toBeInstanceOf(InvalidInputError);
    await expect(saveWeight('2026-12-01', Number.NaN)).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('goes into backups and comes back, replacing what was there', async () => {
    await saveWeight('2026-12-01', 182.4);
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    await saveWeight('2026-12-02', 181);
    await importBackup(backup);
    expect((await listWeights()).map((w) => [w.date, w.lb])).toEqual([['2026-12-01', 182.4]]);
  });
});

describe('split days', () => {
  it('adds days in order and refuses duplicate names', async () => {
    const a = await addDay('Chest & Back');
    const b = await addDay('Legs');
    expect((await listDays()).map((d) => d.name)).toEqual(['Chest & Back', 'Legs']);
    expect(b.order).toBeGreaterThan(a.order);
    await expect(addDay('  legs ')).rejects.toBeInstanceOf(DuplicateDayError);
    await expect(addDay('')).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('renames and reorders days', async () => {
    const a = await addDay('Day A');
    const b = await addDay('Day B');
    await renameDay(a.id, 'Upper');
    await expect(renameDay(b.id, 'upper')).rejects.toBeInstanceOf(DuplicateDayError);
    await reorderDays([b.id, a.id]);
    expect((await listDays()).map((d) => d.name)).toEqual(['Day B', 'Upper']);
  });

  it('puts one exercise in several days, each keeping its own order', async () => {
    const upper = await addDay('Upper');
    const full = await addDay('Full body');
    const row = await addExercise('Row', [upper.id]);
    const bench = await addExercise('Bench', [upper.id, full.id]);
    const squat = await addExercise('Squat', [full.id]);
    expect((await getDay(upper.id))?.exerciseIds).toEqual([row.id, bench.id]);
    expect((await getDay(full.id))?.exerciseIds).toEqual([bench.id, squat.id]);

    await setDayExercises(full.id, [squat.id, bench.id]);
    expect((await getDay(full.id))?.exerciseIds).toEqual([squat.id, bench.id]);
    expect((await getDay(upper.id))?.exerciseIds).toEqual([row.id, bench.id]);
  });

  it('sets which days an exercise is in', async () => {
    const a = await addDay('A');
    const b = await addDay('B');
    const c = await addDay('C');
    const other = await addExercise('Other', [a.id, b.id]);
    const curl = await addExercise('Curl', [a.id]);
    await setExerciseDays(curl.id, [b.id, c.id]);
    expect((await getDay(a.id))?.exerciseIds).toEqual([other.id]);
    expect((await getDay(b.id))?.exerciseIds).toEqual([other.id, curl.id]);
    expect((await getDay(c.id))?.exerciseIds).toEqual([curl.id]);
  });

  it('adds several exercises to a day without duplicates', async () => {
    const day = await addDay('Arms');
    const curl = await addExercise('Curl', [day.id]);
    const dips = await addExercise('Dips');
    await addExercisesToDay(day.id, [dips.id, curl.id]);
    expect((await getDay(day.id))?.exerciseIds).toEqual([curl.id, dips.id]);
  });

  it('adds by name: reuses existing exercises, creates new ones, keeps the order given', async () => {
    const day = await addDay('Push');
    const bench = await addExercise('Bench press');
    await saveSession(sessionFor(bench.id, 's1'));
    const added = await addExercisesToDayByName(day.id, ['Dip', 'bench  PRESS', 'Lateral raise', 'dip']);
    expect(added.map((e) => e.name)).toEqual(['Dip', 'Bench press', 'Lateral raise']);
    expect(added[1]?.id).toBe(bench.id);
    expect((await getDay(day.id))?.exerciseIds).toEqual(added.map((e) => e.id));
    expect((await listExercises()).map((e) => e.name).sort()).toEqual(['Bench press', 'Dip', 'Lateral raise']);
    expect(await listSessions(bench.id)).toHaveLength(1);
  });

  it('adds by name after what the day already has, skipping ones already in it', async () => {
    const day = await addDay('Pull');
    const row = await addExercise('Row', [day.id]);
    const added = await addExercisesToDayByName(day.id, ['Pull-up', 'Row']);
    expect((await getDay(day.id))?.exerciseIds).toEqual([row.id, added[0]?.id]);
  });

  it('gives a newly created exercise the muscle group picked for it, and leaves existing ones alone', async () => {
    const day = await addDay('Push');
    const dip = await addExercise('Dip', [], 'strength', 'Triceps');
    const added = await addExercisesToDayByName(
      day.id,
      ['Cable Y-raise', 'Dip'],
      new Map<string, MuscleGroup>([
        [nameKey('cable y-raise'), 'Shoulders'],
        [nameKey('dip'), 'Chest'],
      ]),
    );
    expect(added.map((e) => e.group)).toEqual(['Shoulders', dip.group]);
  });

  it('removing from a day and adding back by name keeps the same exercise and history', async () => {
    const day = await addDay('Legs');
    const squat = await addExercise('Squat', [day.id]);
    await saveSession({ ...sessionFor(squat.id, 's1'), dayId: day.id });
    await setDayExercises(day.id, []);
    await addExercisesToDayByName(day.id, ['squat']);
    expect((await getDay(day.id))?.exerciseIds).toEqual([squat.id]);
    expect(await listSessions(squat.id)).toHaveLength(1);
  });

  it('adds nothing by name when any name is invalid', async () => {
    const day = await addDay('Arms');
    await expect(addExercisesToDayByName(day.id, ['Curl', '   '])).rejects.toBeInstanceOf(InvalidInputError);
    expect(await listExercises()).toEqual([]);
    expect(await addExercisesToDayByName(day.id, [])).toEqual([]);
  });

  it('removes a deleted exercise from every day', async () => {
    const a = await addDay('A');
    const b = await addDay('B');
    const bench = await addExercise('Bench', [a.id, b.id]);
    const row = await addExercise('Row', [a.id]);
    await deleteExercise(bench.id);
    expect((await getDay(a.id))?.exerciseIds).toEqual([row.id]);
    expect((await getDay(b.id))?.exerciseIds).toEqual([]);
  });

  it('deleting a day keeps its exercises and their logs', async () => {
    const day = await addDay('Legs');
    const squat = await addExercise('Squat', [day.id]);
    await saveSession({ ...sessionFor(squat.id, 's1'), dayId: day.id });
    await deleteDay(day.id);
    expect(await listDays()).toEqual([]);
    expect(await listWeights()).toEqual([]);
    expect((await listExercises()).map((e) => e.name)).toEqual(['Squat']);
    expect(await listSessions(squat.id)).toHaveLength(1);
  });

  it('includes days in backups', async () => {
    const day = await addDay('Push');
    await addExercise('Press', [day.id]);
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    await deleteDay(day.id);
    await importBackup(backup);
    expect((await listDays()).map((d) => d.name)).toEqual(['Push']);
    expect((await listDays())[0]?.exerciseIds).toHaveLength(1);
  });
});

describe('upgrading from database v1', () => {
  it('keeps every exercise, session and setting, and adds an empty split', async () => {
    // Build a database exactly as version 1 of the app left it.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('repwise', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('exercises', { keyPath: 'id' }).createIndex('nameKey', 'nameKey', { unique: true });
        db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('exerciseId', 'exerciseId');
        db.createObjectStore('meta');
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['exercises', 'sessions', 'meta'], 'readwrite');
        tx.objectStore('exercises').add({ id: 'e1', name: 'Bench', nameKey: 'bench', createdAt: '2026-11-01T00:00:00.000Z' });
        tx.objectStore('sessions').add(sessionFor('e1', 'old-session'));
        tx.objectStore('meta').put({ unit: 'lb', step: 5 }, 'settings');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });

    // Now the current app opens it.
    expect((await listExercises()).map((e) => e.name)).toEqual(['Bench']);
    expect((await listSessions('e1'))[0]?.sets).toEqual(sessionFor('e1', 'x').sets);
    expect((await getSettings()).unit).toBe('lb');
    expect(await listDays()).toEqual([]);

    // And the new features work on the upgraded data.
    const day = await addDay('Chest');
    await setExerciseDays('e1', [day.id]);
    expect((await getDay(day.id))?.exerciseIds).toEqual(['e1']);
  });
});

describe('cardio', () => {
  const cardioSession = (exerciseId: string, id: string): Session => ({
    id,
    exerciseId,
    date: '2026-11-01',
    sets: [],
    cardio: [{ seconds: 1800, speed: 10 }],
    createdAt: '2026-11-01T10:00:00.000Z',
  });

  it('makes bank cardio names cardio, and stores strength without a kind', async () => {
    expect((await addExercise('Rowing machine')).kind).toBe('cardio');
    expect((await addExercise('Bench')).kind).toBeUndefined();
    expect((await addExercise('Morning jog', [], 'cardio')).kind).toBe('cardio');
    const [created] = await addExercisesToDayByName((await addDay('Legs')).id, ['Treadmill run']);
    expect(created?.kind).toBe('cardio');
  });

  it('saves a cardio session with no sets', async () => {
    const run = await addExercise('Treadmill run');
    await saveSession(cardioSession(run.id, 'a'));
    expect((await listSessions(run.id))[0]?.cardio).toEqual([{ seconds: 1800, speed: 10 }]);
    await expect(saveSession({ ...cardioSession(run.id, 'b'), cardio: [] })).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('switches kind only before anything is logged', async () => {
    const jog = await addExercise('Jog');
    expect((await setExerciseKind(jog.id, 'cardio')).kind).toBe('cardio');
    expect((await setExerciseKind(jog.id, 'strength')).kind).toBeUndefined();
    await setExerciseKind(jog.id, 'cardio');
    await saveSession(cardioSession(jog.id, 'a'));
    await expect(setExerciseKind(jog.id, 'strength')).rejects.toBeInstanceOf(InvalidInputError);
    expect((await listExercises())[0]?.kind).toBe('cardio');
  });

  it('logs outdoor cardio from the bank by distance', async () => {
    expect((await addExercise('Outdoor run')).cardioLog).toBe('distance');
    expect((await addExercise('Treadmill run')).cardioLog).toBeUndefined();
    const [ride] = await addExercisesToDayByName((await addDay('Cardio')).id, ['Cycling']);
    expect(ride?.cardioLog).toBe('distance');
  });

  it('switches between speed and distance at any time, for cardio only', async () => {
    const run = await addExercise('Treadmill run');
    await saveSession(cardioSession(run.id, 'a'));
    expect((await setCardioLog(run.id, 'distance')).cardioLog).toBe('distance');
    expect((await setCardioLog(run.id, 'speed')).cardioLog).toBeUndefined();
    const bench = await addExercise('Bench');
    await expect(setCardioLog(bench.id, 'distance')).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('drops the distance choice when an exercise becomes strength', async () => {
    const jog = await addExercise('Outdoor run');
    expect((await setExerciseKind(jog.id, 'strength')).cardioLog).toBeUndefined();
  });

  it('keeps logged distances through a backup round trip', async () => {
    const run = await addExercise('Outdoor run');
    await saveSession({ ...cardioSession(run.id, 'a'), cardio: [{ seconds: 1500, speed: 12, distance: 5 }] });
    await importBackup(parseBackup(JSON.stringify(await exportBackup())));
    expect((await listExercises())[0]?.cardioLog).toBe('distance');
    expect((await listSessions())[0]?.cardio).toEqual([{ seconds: 1500, speed: 12, distance: 5 }]);
  });

  it('survives a backup round trip', async () => {
    const run = await addExercise('Treadmill run');
    await saveSession(cardioSession(run.id, 'a'));
    await importBackup(parseBackup(JSON.stringify(await exportBackup())));
    expect((await listExercises())[0]?.kind).toBe('cardio');
    expect((await listSessions())[0]?.cardio).toEqual([{ seconds: 1800, speed: 10 }]);
  });
});

describe('muscle groups', () => {
  it('stores a chosen group only when it differs from the bank’s', async () => {
    expect(await addExercise('Weird lift', [], 'strength', 'Glutes')).toMatchObject({ group: 'Glutes' });
    expect(await addExercise('Hip thrust', [], 'strength', 'Glutes')).not.toHaveProperty('group');
    expect(await addExercise('Hill sprints', [], 'cardio', 'Quads')).not.toHaveProperty('group');
  });

  it('changes and clears the group, and survives a backup', async () => {
    const lift = await addExercise('Weird lift');
    expect(await setExerciseGroup(lift.id, 'Calves')).toMatchObject({ group: 'Calves' });
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    expect(backup.exercises.find((e) => e.id === lift.id)!.group).toBe('Calves');
    expect(await setExerciseGroup(lift.id, undefined)).not.toHaveProperty('group');
  });

  it('refuses a group for cardio, and drops it when an exercise becomes cardio', async () => {
    const run = await addExercise('Treadmill run');
    await expect(setExerciseGroup(run.id, 'Quads')).rejects.toBeInstanceOf(InvalidInputError);
    const lift = await addExercise('Weird lift', [], 'strength', 'Quads');
    expect(await setExerciseKind(lift.id, 'cardio')).not.toHaveProperty('group');
  });
});
