import { BACKUP_APP, BACKUP_VERSION, type Backup } from './backup';
import { isBodyWeight } from './bodyweight';
import { isISODate } from './format';
import { APP_ID, APP_NAME } from './brand';
import { bankGroupOf, cardioLogForName, isStrengthGroup, kindForName, type MuscleGroup } from './catalog';
import { newId } from './id';
import { cleanName, nameKey, validateName } from './names';
import { sortDays, validateDayName, withMembership } from './split';
import {
  DEFAULT_SETTINGS,
  type BodyWeight,
  type CardioLog,
  type Exercise,
  type ExerciseKind,
  type Session,
  type Settings,
  type SplitDay,
} from './types';

// All data lives in the browser's IndexedDB on this device.

const DB_NAME = APP_ID;
// v1: exercises, sessions, meta. v2: adds days (the user's split). v3: adds weights (body weight).
const DB_VERSION = 3;
const SETTINGS_KEY = 'settings';

type StoreName = 'exercises' | 'sessions' | 'meta' | 'days' | 'weights';

export class DuplicateExerciseError extends Error {
  constructor(readonly existing: Exercise) {
    super(`You already have an exercise called "${existing.name}".`);
    this.name = 'DuplicateExerciseError';
  }
}

export class DuplicateDayError extends Error {
  constructor(readonly existing: SplitDay) {
    super(`You already have a day called "${existing.name}".`);
    this.name = 'DuplicateDayError';
  }
}

export class InvalidInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInputError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('exercises')) {
        const exercises = db.createObjectStore('exercises', { keyPath: 'id' });
        exercises.createIndex('nameKey', 'nameKey', { unique: true });
      }
      if (!db.objectStoreNames.contains('sessions')) {
        const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
        sessions.createIndex('exerciseId', 'exerciseId');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      // Upgrading from v1 only adds this store; exercises and sessions are untouched.
      if (!db.objectStoreNames.contains('days')) {
        const days = db.createObjectStore('days', { keyPath: 'id' });
        days.createIndex('nameKey', 'nameKey', { unique: true });
      }
      // v3 only adds this store, keyed by date so a day has one weigh-in.
      if (!db.objectStoreNames.contains('weights')) db.createObjectStore('weights', { keyPath: 'date' });
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgraded the database: let go so it isn't blocked.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Could not open the database.'));
    };
    request.onblocked = () => reject(new Error(`Close other ${APP_NAME} tabs and try again.`));
  });
  return dbPromise;
}

/** Closes the connection; the next call reopens it. Used by tests. */
export async function closeDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (pending) (await pending).close();
}

/**
 * Runs `body` inside one transaction and resolves with what its returned
 * getter reads once the transaction has committed. If any request fails the
 * whole transaction rolls back and the promise rejects.
 */
async function withTx<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  body: (tx: IDBTransaction) => (() => T) | void,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let read: (() => T) | void;
    tx.oncomplete = () => resolve(read ? read() : (undefined as T));
    tx.onerror = () => reject(tx.error ?? new Error('Database error.'));
    tx.onabort = () => reject(tx.error ?? new Error('Database transaction was cancelled.'));
    try {
      read = body(tx);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

/** Captures a request's result for reading after the transaction commits. */
function result<T>(request: IDBRequest<T>): () => T {
  return () => request.result;
}

/** Reads a record and writes back `change(record)`, inside the same transaction. */
function updateRecord<T>(store: IDBObjectStore, key: IDBValidKey, change: (value: T) => T): void {
  const request = store.get(key);
  request.onsuccess = () => {
    if (request.result !== undefined) store.put(change(request.result as T));
  };
}

/** Applies `change` to every day, writing back only the ones it alters. */
function updateEveryDay(tx: IDBTransaction, change: (day: SplitDay) => SplitDay | null): void {
  const request = tx.objectStore('days').openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    const next = change(cursor.value as SplitDay);
    if (next) cursor.update(next);
    cursor.continue();
  };
}

// ---- Exercises ----

export function listExercises(): Promise<Exercise[]> {
  return withTx(['exercises'], 'readonly', (tx) => result(tx.objectStore('exercises').getAll() as IDBRequest<Exercise[]>));
}

export function getExercise(id: string): Promise<Exercise | undefined> {
  return withTx(['exercises'], 'readonly', (tx) =>
    result(tx.objectStore('exercises').get(id) as IDBRequest<Exercise | undefined>),
  );
}

export function findExerciseByName(name: string): Promise<Exercise | undefined> {
  return withTx(['exercises'], 'readonly', (tx) =>
    result(tx.objectStore('exercises').index('nameKey').get(nameKey(name)) as IDBRequest<Exercise | undefined>),
  );
}

function checkName(name: string): void {
  const error = validateName(name);
  if (error) throw new InvalidInputError(error);
}

/** The kind and, for cardio, how it's logged. Strength is stored without a kind, as before cardio existed. */
function kindFields(name: string, kind: ExerciseKind): Pick<Exercise, 'kind' | 'cardioLog'> {
  if (kind !== 'cardio') return {};
  return cardioLogForName(name) === 'distance' ? { kind, cardioLog: 'distance' } : { kind };
}

/** A chosen group is stored only for strength, and only when it differs from the bank's. */
function groupField(name: string, kind: ExerciseKind | undefined, group: MuscleGroup | undefined): Pick<Exercise, 'group'> {
  if (kind === 'cardio' || !group || group === bankGroupOf(name)) return {};
  if (!isStrengthGroup(group)) throw new InvalidInputError('That isn’t a muscle group.');
  return { group };
}

function newExercise(name: string, kind: ExerciseKind, createdAt: string, group?: MuscleGroup): Exercise {
  return {
    id: newId(),
    name: cleanName(name),
    nameKey: nameKey(name),
    ...kindFields(name, kind),
    ...groupField(name, kind, group),
    createdAt,
  };
}

/**
 * Creates an exercise and appends it to the given days. Without a `kind`,
 * a cardio name from the bank ("Rowing machine") makes a cardio exercise.
 * `group`: the muscle group the user picked, for strength.
 */
export async function addExercise(
  name: string,
  dayIds: readonly string[] = [],
  kind: ExerciseKind = kindForName(name),
  group?: MuscleGroup,
): Promise<Exercise> {
  checkName(name);
  const existing = await findExerciseByName(name);
  if (existing) throw new DuplicateExerciseError(existing);
  const exercise = newExercise(name, kind, new Date().toISOString(), group);
  await withTx(['exercises', 'days'], 'readwrite', (tx) => {
    tx.objectStore('exercises').add(exercise);
    const days = tx.objectStore('days');
    for (const dayId of new Set(dayIds)) {
      updateRecord<SplitDay>(days, dayId, (d) => ({ ...d, exerciseIds: withMembership(d.exerciseIds, exercise.id, true) }));
    }
  });
  return exercise;
}

export async function renameExercise(id: string, name: string): Promise<Exercise> {
  checkName(name);
  const exercise = await getExercise(id);
  if (!exercise) throw new InvalidInputError('That exercise no longer exists.');
  const clash = await findExerciseByName(name);
  if (clash && clash.id !== id) throw new DuplicateExerciseError(clash);
  const renamed: Exercise = { ...exercise, name: cleanName(name), nameKey: nameKey(name) };
  await withTx(['exercises'], 'readwrite', (tx) => {
    tx.objectStore('exercises').put(renamed);
  });
  return renamed;
}

/**
 * Switches an exercise between strength and cardio. Only allowed before
 * anything is logged, so one exercise never mixes sets and cardio.
 */
export async function setExerciseKind(id: string, kind: ExerciseKind): Promise<Exercise> {
  const exercise = await getExercise(id);
  if (!exercise) throw new InvalidInputError('That exercise no longer exists.');
  if ((await listSessions(id)).length) {
    throw new InvalidInputError('This exercise already has sessions, so it can’t switch between strength and cardio.');
  }
  const { kind: _old, cardioLog: _log, group, ...rest } = exercise;
  const changed: Exercise = { ...rest, ...kindFields(exercise.name, kind), ...groupField(exercise.name, kind, group) };
  await withTx(['exercises'], 'readwrite', (tx) => {
    tx.objectStore('exercises').put(changed);
  });
  return changed;
}

/**
 * Whether a cardio exercise asks for speed or distance. Allowed at any time:
 * each logged part keeps what it was logged with.
 */
export async function setCardioLog(id: string, log: CardioLog): Promise<Exercise> {
  const exercise = await getExercise(id);
  if (!exercise) throw new InvalidInputError('That exercise no longer exists.');
  if (exercise.kind !== 'cardio') throw new InvalidInputError('Only cardio exercises are logged by speed or distance.');
  const { cardioLog: _old, ...rest } = exercise;
  const changed: Exercise = log === 'distance' ? { ...rest, cardioLog: log } : rest;
  await withTx(['exercises'], 'readwrite', (tx) => {
    tx.objectStore('exercises').put(changed);
  });
  return changed;
}

/**
 * Sets the muscle group a strength exercise counts toward. Undefined (or
 * the bank's own group) goes back to the bank's group for its name.
 */
export async function setExerciseGroup(id: string, group: MuscleGroup | undefined): Promise<Exercise> {
  const exercise = await getExercise(id);
  if (!exercise) throw new InvalidInputError('That exercise no longer exists.');
  if (exercise.kind === 'cardio') throw new InvalidInputError('Cardio exercises have no muscle group.');
  const { group: _old, ...rest } = exercise;
  const changed: Exercise = { ...rest, ...groupField(exercise.name, exercise.kind, group) };
  await withTx(['exercises'], 'readwrite', (tx) => {
    tx.objectStore('exercises').put(changed);
  });
  return changed;
}

/** Deletes the exercise, every session logged for it, and its place in any day. */
export function deleteExercise(id: string): Promise<void> {
  return withTx(['exercises', 'sessions', 'days'], 'readwrite', (tx) => {
    tx.objectStore('exercises').delete(id);
    updateEveryDay(tx, (d) =>
      d.exerciseIds.includes(id) ? { ...d, exerciseIds: withMembership(d.exerciseIds, id, false) } : null,
    );
    const cursorRequest = tx.objectStore('sessions').index('exerciseId').openKeyCursor(IDBKeyRange.only(id));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      tx.objectStore('sessions').delete(cursor.primaryKey);
      cursor.continue();
    };
  });
}

// ---- Split days ----

export function listDays(): Promise<SplitDay[]> {
  return withTx(['days'], 'readonly', (tx) => {
    const read = result(tx.objectStore('days').getAll() as IDBRequest<SplitDay[]>);
    return () => sortDays(read());
  });
}

export function getDay(id: string): Promise<SplitDay | undefined> {
  return withTx(['days'], 'readonly', (tx) => result(tx.objectStore('days').get(id) as IDBRequest<SplitDay | undefined>));
}

function findDayByName(name: string): Promise<SplitDay | undefined> {
  return withTx(['days'], 'readonly', (tx) =>
    result(tx.objectStore('days').index('nameKey').get(nameKey(name)) as IDBRequest<SplitDay | undefined>),
  );
}

function checkDayName(name: string): void {
  const error = validateDayName(name);
  if (error) throw new InvalidInputError(error);
}

/** Adds a day at the end of the user's list. */
export async function addDay(name: string): Promise<SplitDay> {
  checkDayName(name);
  const existing = await findDayByName(name);
  if (existing) throw new DuplicateDayError(existing);
  const days = await listDays();
  const day: SplitDay = {
    id: newId(),
    name: cleanName(name),
    nameKey: nameKey(name),
    order: days.reduce((max, d) => Math.max(max, d.order + 1), 0),
    exerciseIds: [],
    createdAt: new Date().toISOString(),
  };
  await withTx(['days'], 'readwrite', (tx) => {
    tx.objectStore('days').add(day);
  });
  return day;
}

export async function renameDay(id: string, name: string): Promise<SplitDay> {
  checkDayName(name);
  const day = await getDay(id);
  if (!day) throw new InvalidInputError('That day no longer exists.');
  const clash = await findDayByName(name);
  if (clash && clash.id !== id) throw new DuplicateDayError(clash);
  const renamed: SplitDay = { ...day, name: cleanName(name), nameKey: nameKey(name) };
  await withTx(['days'], 'readwrite', (tx) => {
    tx.objectStore('days').put(renamed);
  });
  return renamed;
}

/** Removes the day only; its exercises and their logs stay. */
export function deleteDay(id: string): Promise<void> {
  return withTx(['days'], 'readwrite', (tx) => {
    tx.objectStore('days').delete(id);
  });
}

/** Saves the user's order of days: `ids[0]` comes first. */
export function reorderDays(ids: readonly string[]): Promise<void> {
  return withTx(['days'], 'readwrite', (tx) => {
    const store = tx.objectStore('days');
    ids.forEach((id, order) => updateRecord<SplitDay>(store, id, (d) => ({ ...d, order })));
  });
}

/** Replaces a day's exercise list (used for reordering and removing). */
export function setDayExercises(dayId: string, exerciseIds: readonly string[]): Promise<void> {
  return withTx(['days'], 'readwrite', (tx) => {
    updateRecord<SplitDay>(tx.objectStore('days'), dayId, (d) => ({ ...d, exerciseIds: [...new Set(exerciseIds)] }));
  });
}

/** Appends exercises to the end of a day, skipping ones already in it. */
export function addExercisesToDay(dayId: string, exerciseIds: readonly string[]): Promise<void> {
  return withTx(['days'], 'readwrite', (tx) => {
    updateRecord<SplitDay>(tx.objectStore('days'), dayId, (d) => ({
      ...d,
      exerciseIds: exerciseIds.reduce((ids, id) => withMembership(ids, id, true), d.exerciseIds),
    }));
  });
}

/**
 * Appends exercises to a day by name, in the order given: a name the user
 * already has reuses that exercise (and its history), any other name creates
 * one. All in one transaction, so a failure adds nothing. Resolves with the
 * exercises, in the same order, without repeats. `groups`: by name key, the
 * muscle group for a newly created one; existing exercises keep theirs.
 */
export async function addExercisesToDayByName(
  dayId: string,
  names: readonly string[],
  groups: ReadonlyMap<string, MuscleGroup> = new Map(),
): Promise<Exercise[]> {
  for (const group of groups.values()) if (!isStrengthGroup(group)) throw new InvalidInputError('That isn’t a muscle group.');
  names.forEach(checkName);
  const unique = new Map<string, string>();
  for (const name of names) if (!unique.has(nameKey(name))) unique.set(nameKey(name), cleanName(name));
  const createdAt = new Date().toISOString();

  return withTx(['exercises', 'days'], 'readwrite', (tx) => {
    const store = tx.objectStore('exercises');
    const resolved: Exercise[] = [];
    let pending = unique.size;
    if (!pending) return () => resolved;
    [...unique].forEach(([key, name], i) => {
      const request = store.index('nameKey').get(key) as IDBRequest<Exercise | undefined>;
      request.onsuccess = () => {
        let exercise = request.result;
        if (!exercise) {
          exercise = newExercise(name, kindForName(name), createdAt, groups.get(key));
          store.add(exercise);
        }
        resolved[i] = exercise;
        if (--pending > 0) return;
        updateRecord<SplitDay>(tx.objectStore('days'), dayId, (d) => ({
          ...d,
          exerciseIds: resolved.reduce((ids, e) => withMembership(ids, e.id, true), d.exerciseIds),
        }));
      };
    });
    return () => resolved;
  });
}

/** Puts an exercise in exactly these days: new days get it at the end, others lose it. */
export function setExerciseDays(exerciseId: string, dayIds: readonly string[]): Promise<void> {
  const wanted = new Set(dayIds);
  return withTx(['days'], 'readwrite', (tx) => {
    updateEveryDay(tx, (d) => {
      const member = wanted.has(d.id);
      if (member === d.exerciseIds.includes(exerciseId)) return null;
      return { ...d, exerciseIds: withMembership(d.exerciseIds, exerciseId, member) };
    });
  });
}

// ---- Sessions ----

/** Sessions for one exercise, or every session when no id is given. */
export function listSessions(exerciseId?: string): Promise<Session[]> {
  return withTx(['sessions'], 'readonly', (tx) => {
    const store = tx.objectStore('sessions');
    const request = exerciseId === undefined ? store.getAll() : store.index('exerciseId').getAll(IDBKeyRange.only(exerciseId));
    return result(request as IDBRequest<Session[]>);
  });
}

/** Adds the session, or replaces it if one with the same id exists. */
export function saveSession(session: Session): Promise<void> {
  if (session.sets.length === 0 && !session.cardio?.length) {
    return Promise.reject(new InvalidInputError('A session needs at least one set.'));
  }
  return withTx(['sessions'], 'readwrite', (tx) => {
    tx.objectStore('sessions').put(session);
  });
}

export function deleteSession(id: string): Promise<void> {
  return withTx(['sessions'], 'readwrite', (tx) => {
    tx.objectStore('sessions').delete(id);
  });
}

// ---- Body weight ----

/** Every weigh-in, oldest first. */
export function listWeights(): Promise<BodyWeight[]> {
  return withTx(['weights'], 'readonly', (tx) => result(tx.objectStore('weights').getAll() as IDBRequest<BodyWeight[]>));
}

/** Saves a weigh-in in pounds, replacing any already on that day. */
export function saveWeight(date: string, lb: number): Promise<BodyWeight> {
  if (!isISODate(date)) return Promise.reject(new InvalidInputError('Choose a valid date.'));
  if (!isBodyWeight(lb)) return Promise.reject(new InvalidInputError('Enter a valid weight.'));
  const entry: BodyWeight = { date, lb, createdAt: new Date().toISOString() };
  return withTx(['weights'], 'readwrite', (tx) => {
    tx.objectStore('weights').put(entry);
    return () => entry;
  });
}

export function deleteWeight(date: string): Promise<void> {
  return withTx(['weights'], 'readwrite', (tx) => {
    tx.objectStore('weights').delete(date);
  });
}

// ---- Settings ----

export function getSettings(): Promise<Settings> {
  return withTx(['meta'], 'readonly', (tx) => {
    const read = result(tx.objectStore('meta').get(SETTINGS_KEY) as IDBRequest<Partial<Settings> | undefined>);
    return () => ({ ...DEFAULT_SETTINGS, ...read() });
  });
}

export function saveSettings(settings: Settings): Promise<void> {
  return withTx(['meta'], 'readwrite', (tx) => {
    tx.objectStore('meta').put(settings, SETTINGS_KEY);
  });
}

// ---- Backup ----

export async function exportBackup(): Promise<Backup> {
  const [settings, exercises, sessions, days, weights] = await Promise.all([
    getSettings(),
    listExercises(),
    listSessions(),
    listDays(),
    listWeights(),
  ]);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    exercises,
    sessions,
    days,
    weights,
  };
}

/** Replaces everything with the backup's contents, all or nothing. */
export function importBackup(backup: Backup): Promise<void> {
  return withTx(['exercises', 'sessions', 'meta', 'days', 'weights'], 'readwrite', (tx) => {
    const exercises = tx.objectStore('exercises');
    const sessions = tx.objectStore('sessions');
    const days = tx.objectStore('days');
    const weights = tx.objectStore('weights');
    exercises.clear();
    sessions.clear();
    days.clear();
    weights.clear();
    for (const exercise of backup.exercises) exercises.add(exercise);
    for (const session of backup.sessions) sessions.add(session);
    for (const day of backup.days) days.add(day);
    for (const weight of backup.weights) weights.add(weight);
    tx.objectStore('meta').put(backup.settings, SETTINGS_KEY);
  });
}
