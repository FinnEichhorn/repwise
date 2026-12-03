import { parseNumber } from './format';
import type { BodyWeight } from './types';

/** Body weight is always entered, stored and shown in pounds. */
export const BODY_WEIGHT_UNIT = 'lb';
export const MIN_BODY_WEIGHT = 20;
export const MAX_BODY_WEIGHT = 1000;

export type WeightRange = '1m' | '6m' | '1y' | 'all';

/** "Today" minus whole calendar months, clamped to the month's last day (Mar 31 − 1 month = Feb 28). */
function monthsBefore(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** The first day a range includes, or null for all time. */
export function rangeStart(range: WeightRange, today: string): string | null {
  switch (range) {
    case '1m':
      return monthsBefore(today, 1);
    case '6m':
      return monthsBefore(today, 6);
    case '1y':
      return monthsBefore(today, 12);
    case 'all':
      return null;
  }
}

/** Weigh-ins in the range, oldest first. */
export function inRange(entries: readonly BodyWeight[], range: WeightRange, today: string): BodyWeight[] {
  const from = rangeStart(range, today);
  return entries.filter((e) => (from === null || e.date >= from) && e.date <= today).sort((a, b) => a.date.localeCompare(b.date));
}

export function isBodyWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_BODY_WEIGHT && value <= MAX_BODY_WEIGHT;
}

/** What the user typed, in pounds, or an error to show. */
export function parseBodyWeight(text: string): { lb: number } | { error: string } {
  const n = parseNumber(text);
  if (n === null) return { error: 'Enter your weight as a number.' };
  if (!isBodyWeight(n)) return { error: `Enter a weight between ${MIN_BODY_WEIGHT} and ${MAX_BODY_WEIGHT} ${BODY_WEIGHT_UNIT}.` };
  return { lb: Math.round(n * 10) / 10 };
}

/** Change from the first to the last weigh-in, e.g. "−3.2 lb"; null with fewer than two. */
export function changeLabel(entries: readonly BodyWeight[]): string | null {
  if (entries.length < 2) return null;
  const diff = Math.round((entries[entries.length - 1]!.lb - entries[0]!.lb) * 10) / 10;
  if (diff === 0) return `±0 ${BODY_WEIGHT_UNIT}`;
  return `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${BODY_WEIGHT_UNIT}`;
}
