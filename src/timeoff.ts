import { addDays, isISODate } from './format';

// Time off: breaks (a holiday, being ill) that are left out of the weekly
// numbers, so a week away doesn't look like slacking. Workouts logged on a
// break still count. Pure: no storage or DOM.

/** A break, both days inclusive. No `to` means it's still going. */
export interface TimeOff {
  from: string;
  to?: string;
}

/** The break still going, if any. */
export function currentBreak(breaks: readonly TimeOff[] | undefined): TimeOff | undefined {
  return breaks?.find((b) => !b.to);
}

/** Start a break today. Does nothing if one is already going. */
export function startBreak(breaks: readonly TimeOff[] | undefined, today: string): TimeOff[] {
  const list = [...(breaks ?? [])];
  return currentBreak(list) ? list : [...list, { from: today }];
}

/** End the break that's going: back today, so it ended yesterday. One started today is dropped. */
export function endBreak(breaks: readonly TimeOff[] | undefined, today: string): TimeOff[] {
  const to = addDays(today, -1);
  return (breaks ?? []).flatMap((b) => (b.to ? [b] : b.from <= to ? [{ from: b.from, to }] : []));
}

/** True when `day` falls in a break. One still going covers every day from its start. */
export function isOff(breaks: readonly TimeOff[] | undefined, day: string): boolean {
  return !!breaks?.some((b) => day >= b.from && (!b.to || day <= b.to));
}

/** How many days from `from` to `to` (inclusive) fall in a break. */
export function daysOff(breaks: readonly TimeOff[] | undefined, from: string, to: string): number {
  if (!breaks?.length) return 0;
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isOff(breaks, d)) n++;
  return n;
}

/** A list of breaks read from a backup: invalid entries are left out. */
export function parseTimeOff(value: unknown): TimeOff[] {
  if (!Array.isArray(value)) return [];
  const out: TimeOff[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const { from, to } = raw as Record<string, unknown>;
    if (typeof from !== 'string' || !isISODate(from)) continue;
    if (to === undefined) out.push({ from });
    else if (typeof to === 'string' && isISODate(to) && to >= from) out.push({ from, to });
  }
  // At most one break going: keep the latest.
  const open = out.filter((b) => !b.to);
  return open.length > 1 ? out.filter((b) => b.to || b === open[open.length - 1]) : out;
}
