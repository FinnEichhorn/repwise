import { averageSpeed, cardioDistance, cardioSeconds, isUniform, round2, workingSets } from './stats';
import type { CardioEntry, Session, SetEntry, Unit } from './types';

export const LB_PER_KG = 2.2046226218;

/** Stored kilograms -> the unit the user reads and types in. */
export function toDisplay(kg: number, unit: Unit): number {
  return unit === 'kg' ? kg : kg * LB_PER_KG;
}

/** Stored kilograms -> the number shown: 2 decimals in kg (1.25 kg plates), 0.1 in lb. */
export function displayWeight(kg: number, unit: Unit): number {
  return unit === 'kg' ? round2(kg) : Math.round(toDisplay(kg, unit) * 10) / 10;
}

/**
 * A typed weight carried from one unit to the other. Pounds round to 0.1 as
 * shown. Kilograms round to 0.05: every loadable kg weight is a multiple of
 * it, and a pound figure is never off by more than half of it, so a kg weight
 * shown in lb comes back exactly (60 kg -> 132.3 lb -> 60 kg, not 60.01).
 * Text that isn't a number (blank, half-typed) is kept as it is.
 */
export function convertWeightText(text: string, from: Unit, to: Unit): string {
  const n = from === to ? null : parseNumber(text);
  if (n === null) return text;
  const kg = fromDisplay(n, from);
  return String(to === 'kg' ? round2(Math.round(kg * 20) / 20) : displayWeight(kg, to));
}

/** What the user typed -> stored kilograms. */
export function fromDisplay(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value / LB_PER_KG;
}

/**
 * Sets converted for display. Kilograms keep 2 decimals (1.25 kg plates);
 * pounds round to 0.1 so converted weights read 154.3, not 154.32.
 */
export function displaySets(sets: readonly SetEntry[], unit: Unit): SetEntry[] {
  return sets.map((s) => {
    const shown: SetEntry = {
      weight: displayWeight(s.weight, unit),
      reps: s.reps,
    };
    if (s.warmup) shown.warmup = true;
    return shown;
  });
}

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** 62.5 -> "62.5", 60 -> "60", 12000 -> "12,000". */
export function fmtNum(n: number): string {
  return numberFormat.format(round2(n));
}

export function formatWeight(weight: number, unit: Unit): string {
  return weight === 0 ? 'bodyweight' : `${fmtNum(weight)} ${unit}`;
}

/**
 * Identical sets are shortened ("3 × 8 @ 60 kg"); varied ones are listed
 * ("60×8 · 65×6 · 70×5 kg"). Warm-ups are only counted:
 * "3 × 8 @ 60 kg (+2 warm-up)". Expects sets already in the display unit.
 */
export function formatSets(all: readonly SetEntry[], unit: Unit): string {
  const sets = workingSets(all);
  const warmups = all.length - sets.length;
  if (!sets.length) return warmups ? `${warmups} warm-up set${warmups === 1 ? '' : 's'}` : 'No sets';
  const working = workingSetsText(sets, unit);
  return warmups ? `${working} (+${warmups} warm-up)` : working;
}

function workingSetsText(sets: readonly SetEntry[], unit: Unit): string {
  const first = sets[0]!;
  if (isUniform(sets)) {
    return first.weight === 0
      ? `${sets.length} × ${first.reps} · bodyweight`
      : `${sets.length} × ${first.reps} @ ${fmtNum(first.weight)} ${unit}`;
  }
  const list = sets.map((s) => `${s.weight === 0 ? 'BW' : fmtNum(s.weight)}×${s.reps}`).join(' · ');
  return sets.some((s) => s.weight > 0) ? `${list} ${unit}` : list;
}

// ---- Cardio. Always km/h and km, whichever unit weights are in. ----

export const SPEED_UNIT = 'km/h';
export const DISTANCE_UNIT = 'km';

/** Cardio entries rounded for display, the same way as weights. */
export function displayCardio(entries: readonly CardioEntry[]): CardioEntry[] {
  return entries.map((e) => {
    const shown: CardioEntry = { seconds: e.seconds, speed: round2(e.speed) };
    if (e.distance !== undefined) shown.distance = round2(e.distance);
    return shown;
  });
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 1800 -> "30 min", 1530 -> "25:30 min", 3900 -> "1 h 5 min", 3930 -> "1:05:30 h". */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (s === 0) return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  return h ? `${h}:${pad2(m)}:${pad2(s)} h` : `${m}:${pad2(s)} min`;
}

/** Seconds as typed in the time box: whole minutes as "30", otherwise "25:30" (minutes:seconds). */
export function plainDuration(seconds: number): string {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const s = total % 60;
  return s === 0 ? String(minutes) : `${minutes}:${pad2(s)}`;
}

/**
 * Reads a time box in seconds: minutes ("30", "25.5"), minutes:seconds
 * ("25:30"), or hours:minutes:seconds ("1:05:30"). Null when unreadable.
 */
export function parseDuration(text: string): number | null {
  const cleaned = text.trim();
  const parts = cleaned.split(':');
  if (parts.length === 1) {
    const minutes = parseNumber(cleaned);
    return minutes === null ? null : Math.round(minutes * 60);
  }
  if (parts.length > 3 || !parts.every((p) => /^\d+$/.test(p))) return null;
  const [a, b, c] = parts.map(Number) as [number, number, number?];
  if (c === undefined) return b < 60 ? a * 60 + b : null;
  return b < 60 && c < 60 ? a * 3600 + b * 60 + c : null;
}

/**
 * "30 min @ 10 km/h · 5 km". Several parts are listed with the total:
 * "5 min @ 6, 20 min @ 10 km/h · 25 min · 3.83 km". Parts without a speed
 * show only their time. Parts logged by distance read "5 km in 25 min", and
 * end with the average speed: "5 km in 25 min · 12 km/h".
 */
export function formatCardio(entries: readonly CardioEntry[]): string {
  if (!entries.length) return 'Nothing logged';
  const su = SPEED_UNIT;
  const du = DISTANCE_UNIT;
  const anyDistance = entries.some((e) => e.distance !== undefined);
  const anySpeed = entries.some((e) => e.distance === undefined && e.speed > 0);
  // Logged by distance (a time-only warm-up aside): the average speed is shown at the end.
  const byDistance = anyDistance && !anySpeed;
  const part = (e: CardioEntry) =>
    e.distance !== undefined
      ? `${fmtNum(e.distance)} ${du} in ${formatDuration(e.seconds)}`
      : e.speed > 0
        ? `${formatDuration(e.seconds)} @ ${fmtNum(e.speed)}${anyDistance ? ` ${su}` : ''}`
        : formatDuration(e.seconds);
  const pieces = [entries.map(part).join(', ') + (anySpeed && !anyDistance ? ` ${su}` : '')];
  if (entries.length > 1) pieces.push(formatDuration(cardioSeconds(entries)));
  const distance = cardioDistance(entries);
  if (distance > 0 && (entries.length > 1 || !byDistance)) pieces.push(`${fmtNum(distance)} ${du}`);
  const speed = averageSpeed(entries);
  if (byDistance && speed > 0) pieces.push(`${fmtNum(Math.round(speed * 10) / 10)} ${su}`);
  return pieces.join(' · ');
}

/** One line for any session: its sets, or its cardio. */
export function formatSession(session: Session, unit: Unit): string {
  return session.cardio?.length
    ? formatCardio(displayCardio(session.cardio))
    : formatSets(displaySets(session.sets, unit), unit);
}

// ---- Dates. Sessions store a local calendar day as YYYY-MM-DD. ----

export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function utcDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

/** The date `days` after `iso` (before, when negative). */
export function addDays(iso: string, days: number): string {
  const d = new Date(utcDay(iso) + days * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** The Monday of the week `iso` falls in. */
export function mondayOf(iso: string): string {
  const weekday = new Date(utcDay(iso)).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((weekday + 6) % 7));
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / 86_400_000);
}

export function formatDate(iso: string, today: string = todayISO()): string {
  const date = new Date(utcDay(iso));
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
    timeZone: 'UTC',
  });
}

/** "Tue 1 Dec", with the year when it isn't this year: "Fri, 13 Dec 2024". */
export function weekdayDate(iso: string, today: string = todayISO()): string {
  return new Date(utcDay(iso)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  });
}

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", else the date. */
export function relativeDay(iso: string, today: string = todayISO()): string {
  const days = daysBetween(iso, today);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 14) return `${days} days ago`;
  if (days >= 14 && days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return formatDate(iso, today);
}

/**
 * The note shown under a day of the split: "Last trained today",
 * "Last trained yesterday", "Last trained Thu 28 Nov · 3 days ago",
 * "Last trained 12 Sept" (long ago), or "Not trained yet".
 */
export function lastTrainedLabel(date: string | undefined, today: string = todayISO()): string {
  if (!date) return 'Not trained yet';
  const days = daysBetween(date, today);
  if (days <= 0) return 'Last trained today';
  if (days === 1) return 'Last trained yesterday';
  if (days >= 60) return `Last trained ${formatDate(date, today)}`;
  const when = new Date(utcDay(date)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `Last trained ${when} · ${relativeDay(date, today).toLowerCase()}`;
}

/** Parses what the user typed in a number box; accepts "62,5" as well as "62.5". */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '' || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}
