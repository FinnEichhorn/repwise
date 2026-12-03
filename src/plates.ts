import type { Unit } from './types';

// Plate maths for a barbell: the total for the plates loaded on it.
// Pure: no storage or DOM.

/** Plates a typical gym has, heaviest first, in each unit. */
export const PLATES: Record<Unit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5],
  lb: [45, 35, 25, 10, 5, 2.5],
};

/** Bars to choose from: an Olympic bar, or none (0) for plate-loaded machines. */
export const BARS: Record<Unit, readonly number[]> = {
  kg: [20, 0],
  lb: [45, 0],
};

/** The most plates the tap-to-load row takes on one side. */
export const MAX_PLATES_PER_SIDE = 12;

export const DEFAULT_BAR: Record<Unit, number> = { kg: 20, lb: 45 };

// Work in hundredths so 1.25 + 1.25 doesn't drift.
const cents = (n: number) => Math.round(n * 100);

/** The total for `perSide` loaded on both sides of a `bar`. */
export function totalFor(perSide: readonly number[], bar: number): number {
  return (cents(bar) + 2 * perSide.reduce((n, p) => n + cents(p), 0)) / 100;
}
