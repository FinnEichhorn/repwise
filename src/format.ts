import { isUniform, round2 } from './stats';
import type { SetEntry, Unit } from './types';

export const LB_PER_KG = 2.2046226218;

/** Stored kilograms -> the unit the user reads and types in. */
export function toDisplay(kg: number, unit: Unit): number {
  return unit === 'kg' ? kg : kg * LB_PER_KG;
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
  return sets.map((s) => ({
    weight: unit === 'kg' ? round2(s.weight) : Math.round(toDisplay(s.weight, unit) * 10) / 10,
    reps: s.reps,
  }));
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
 * ("60×8 · 65×6 · 70×5 kg"). Expects sets already in the display unit.
 */
export function formatSets(sets: readonly SetEntry[], unit: Unit): string {
  const first = sets[0];
  if (!first) return 'No sets';
  if (isUniform(sets)) {
    return first.weight === 0
      ? `${sets.length} × ${first.reps} · bodyweight`
      : `${sets.length} × ${first.reps} @ ${fmtNum(first.weight)} ${unit}`;
  }
  const list = sets.map((s) => `${s.weight === 0 ? 'BW' : fmtNum(s.weight)}×${s.reps}`).join(' · ');
  return sets.some((s) => s.weight > 0) ? `${list} ${unit}` : list;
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
