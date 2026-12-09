import { isBodyWeight } from './bodyweight';
import { isStrengthGroup } from './catalog';
import { isISODate } from './format';
import { APP_ID, APP_NAME, LEGACY_APP_IDS } from './brand';
import { cleanName, nameKey, validateName } from './names';
import { validateDayName } from './split';
import { isRestLength } from './rest';
import { isTheme } from './theme';
import { parseTimeOff } from './timeoff';
import { isWeeklySetGoal } from './volume';
import {
  DEFAULT_SETTINGS,
  type BodyWeight,
  type CardioEntry,
  type Exercise,
  type Session,
  type SetEntry,
  type Settings,
  type SplitDay,
} from './types';

export const BACKUP_APP = APP_ID;
/**
 * v1: exercises and sessions. v2: adds the user's split days. v3: adds cardio
 * exercises; cardio logged by distance came later as optional fields, which
 * older copies of the app ignore (each part still has its speed). v4: adds
 * body-weight weigh-ins, in pounds.
 */
export const BACKUP_VERSION = 4;
const READABLE_VERSIONS = [1, 2, 3, 4];

export interface Backup {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  settings: Settings;
  exercises: Exercise[];
  sessions: Session[];
  days: SplitDay[];
  weights: BodyWeight[];
}

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

function fail(message: string): never {
  throw new BackupFormatError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') fail(`${what} is missing.`);
  return value;
}

function parseSet(value: unknown, where: string): SetEntry {
  if (!isRecord(value)) fail(`${where} is not a set.`);
  const { weight, reps } = value;
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) fail(`${where} has an invalid weight.`);
  if (typeof reps !== 'number' || !Number.isInteger(reps) || reps < 0) fail(`${where} has an invalid rep count.`);
  if (value.warmup !== undefined && value.warmup !== true) fail(`${where} has an invalid warm-up mark.`);
  return value.warmup ? { weight, reps, warmup: true } : { weight, reps };
}

function parseCardio(value: unknown, where: string): CardioEntry {
  if (!isRecord(value)) fail(`${where} is not valid.`);
  const { seconds, speed, distance } = value;
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds <= 0) fail(`${where} has an invalid time.`);
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0) fail(`${where} has an invalid speed.`);
  if (distance === undefined) return { seconds, speed };
  if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) fail(`${where} has an invalid distance.`);
  return { seconds, speed, distance };
}

function parseSettings(value: unknown): Settings {
  if (!isRecord(value)) return { ...DEFAULT_SETTINGS };
  const unit = value.unit === 'lb' ? 'lb' : 'kg';
  const step = typeof value.step === 'number' && value.step > 0 && value.step <= 100 ? value.step : DEFAULT_SETTINGS.step;
  const settings: Settings = { unit, step };
  if (typeof value.lastBackupAt === 'string') settings.lastBackupAt = value.lastBackupAt;
  if (value.skipSplitSetup === true) settings.skipSplitSetup = true;
  if (value.seenWelcome === true) settings.seenWelcome = true;
  if (isTheme(value.theme)) settings.theme = value.theme;
  if (isRestLength(value.restSeconds)) settings.restSeconds = value.restSeconds;
  if (value.summaryReminders === 'half' || value.summaryReminders === 'off') settings.summaryReminders = value.summaryReminders;
  if (isRecord(value.setGoals)) {
    const goals = Object.entries(value.setGoals).filter(([group, goal]) => isStrengthGroup(group) && isWeeklySetGoal(goal));
    if (goals.length) settings.setGoals = Object.fromEntries(goals);
  }
  if (Array.isArray(value.seenNews)) {
    const ids = value.seenNews.filter((id): id is string => typeof id === 'string');
    if (ids.length) settings.seenNews = ids;
  }
  const timeOff = parseTimeOff(value.timeOff);
  if (timeOff.length) settings.timeOff = timeOff;
  return settings;
}

/**
 * Checks a backup file thoroughly before anything is replaced, so a bad file
 * can never half-overwrite the user's data. Throws BackupFormatError with a
 * message that can be shown to the user.
 */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail('This file is not valid JSON.');
  }
  const fromApp = isRecord(data) ? data.app : undefined;
  if (!isRecord(data) || (fromApp !== BACKUP_APP && !LEGACY_APP_IDS.includes(fromApp as string))) {
    fail(`This is not a ${APP_NAME} backup file.`);
  }
  if (typeof data.version === 'number' && data.version > BACKUP_VERSION) {
    // Exported by a newer copy, e.g. the website when the App Store app hasn't caught up yet.
    fail(`This backup was made by a newer version of ${APP_NAME}. Update the app, then try again.`);
  }
  if (!READABLE_VERSIONS.includes(data.version as number)) fail(`Unsupported backup version: ${String(data.version)}.`);
  if (!Array.isArray(data.exercises) || !Array.isArray(data.sessions)) fail('The backup has no exercise or session list.');

  const ids = new Set<string>();
  const keys = new Set<string>();
  const exercises: Exercise[] = data.exercises.map((raw, i) => {
    const where = `Exercise ${i + 1}`;
    if (!isRecord(raw)) fail(`${where} is not valid.`);
    const id = str(raw.id, `${where} id`);
    const rawName = str(raw.name, `${where} name`);
    const nameError = validateName(rawName);
    if (nameError) fail(`${where}: ${nameError}`);
    const key = nameKey(rawName);
    if (ids.has(id)) fail(`${where} repeats an id.`);
    if (keys.has(key)) fail(`The exercise "${cleanName(rawName)}" appears twice.`);
    ids.add(id);
    keys.add(key);
    const exercise: Exercise = { id, name: cleanName(rawName), nameKey: key, createdAt: str(raw.createdAt, `${where} createdAt`) };
    if (raw.kind === 'cardio') exercise.kind = 'cardio';
    else if (raw.kind !== undefined && raw.kind !== 'strength') fail(`${where} has an unknown kind.`);
    if (exercise.kind === 'cardio' && raw.cardioLog === 'distance') exercise.cardioLog = 'distance';
    // A group this version doesn't know is dropped: the exercise falls back to the bank's group.
    if (exercise.kind !== 'cardio' && isStrengthGroup(raw.group)) exercise.group = raw.group;
    return exercise;
  });
  const cardioIds = new Set(exercises.filter((e) => e.kind === 'cardio').map((e) => e.id));

  // Days (v2+). A v1 file simply has none.
  const rawDays = data.days === undefined ? [] : data.days;
  if (!Array.isArray(rawDays)) fail('The backup has an invalid list of days.');
  const dayIds = new Set<string>();
  const dayKeys = new Set<string>();
  const days: SplitDay[] = rawDays.map((raw, i) => {
    const where = `Day ${i + 1}`;
    if (!isRecord(raw)) fail(`${where} is not valid.`);
    const id = str(raw.id, `${where} id`);
    const rawName = str(raw.name, `${where} name`);
    const nameError = validateDayName(rawName);
    if (nameError) fail(`${where}: ${nameError}`);
    const key = nameKey(rawName);
    if (dayIds.has(id)) fail(`${where} repeats an id.`);
    if (dayKeys.has(key)) fail(`The day "${cleanName(rawName)}" appears twice.`);
    dayIds.add(id);
    dayKeys.add(key);
    if (!Array.isArray(raw.exerciseIds)) fail(`${where} has no exercise list.`);
    const exerciseIds = [...new Set(raw.exerciseIds.map((e) => str(e, `${where} exercise`)))];
    if (exerciseIds.some((e) => !ids.has(e))) fail(`${where} lists an exercise that is not in the file.`);
    return {
      id,
      name: cleanName(rawName),
      nameKey: key,
      order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : i,
      exerciseIds,
      createdAt: str(raw.createdAt, `${where} createdAt`),
    };
  });

  const sessionIds = new Set<string>();
  const sessions: Session[] = data.sessions.map((raw, i) => {
    const where = `Session ${i + 1}`;
    if (!isRecord(raw)) fail(`${where} is not valid.`);
    const id = str(raw.id, `${where} id`);
    if (sessionIds.has(id)) fail(`${where} repeats an id.`);
    sessionIds.add(id);
    const exerciseId = str(raw.exerciseId, `${where} exercise`);
    if (!ids.has(exerciseId)) fail(`${where} belongs to an exercise that is not in the file.`);
    const date = str(raw.date, `${where} date`);
    if (!isISODate(date)) fail(`${where} has an invalid date.`);
    const session: Session = { id, exerciseId, date, sets: [], createdAt: str(raw.createdAt, `${where} createdAt`) };
    if (cardioIds.has(exerciseId)) {
      if (!Array.isArray(raw.cardio) || raw.cardio.length === 0) fail(`${where} has no cardio logged.`);
      session.cardio = raw.cardio.map((c, j) => parseCardio(c, `${where}, part ${j + 1},`));
    } else {
      if (!Array.isArray(raw.sets) || raw.sets.length === 0) fail(`${where} has no sets.`);
      session.sets = raw.sets.map((s, j) => parseSet(s, `${where}, set ${j + 1},`));
    }
    if (typeof raw.note === 'string' && raw.note.trim()) session.note = raw.note.trim();
    if (typeof raw.updatedAt === 'string') session.updatedAt = raw.updatedAt;
    // Keep the day it was logged under only if that day is in the file.
    if (typeof raw.dayId === 'string' && dayIds.has(raw.dayId)) session.dayId = raw.dayId;
    // And what it stood in for, only alongside that day and if that exercise is in the file.
    if (session.dayId && typeof raw.swappedFrom === 'string' && ids.has(raw.swappedFrom) && raw.swappedFrom !== exerciseId) {
      session.swappedFrom = raw.swappedFrom;
    }
    return session;
  });

  // Weigh-ins (v4+). Older files have none.
  const rawWeights = data.weights === undefined ? [] : data.weights;
  if (!Array.isArray(rawWeights)) fail('The backup has an invalid list of weigh-ins.');
  const weightDates = new Set<string>();
  const weights: BodyWeight[] = rawWeights.map((raw, i) => {
    const where = `Weigh-in ${i + 1}`;
    if (!isRecord(raw)) fail(`${where} is not valid.`);
    const date = str(raw.date, `${where} date`);
    if (!isISODate(date)) fail(`${where} has an invalid date.`);
    if (weightDates.has(date)) fail(`${where} repeats a date.`);
    weightDates.add(date);
    if (!isBodyWeight(raw.lb)) fail(`${where} has an invalid weight.`);
    return { date, lb: raw.lb, createdAt: str(raw.createdAt, `${where} createdAt`) };
  });

  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    settings: parseSettings(data.settings),
    exercises,
    sessions,
    days,
    weights,
  };
}
