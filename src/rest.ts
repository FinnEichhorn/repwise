import { APP_ID } from './brand';

// The optional rest timer. It's off unless Settings has a rest length; then
// ticking a strength set done starts a countdown. The countdown is kept as the
// moment it ends, not as a running count, so locking the phone or the app
// being paused doesn't throw it off.

/** Rest lengths offered in Settings, in seconds. */
export const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
export const DEFAULT_REST = 120;
/** How much −/+ on the timer bar changes the rest by, in seconds. */
export const REST_STEP = 15;

/** True for a rest length Settings could have saved. */
export function isRestLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 5 && value <= 30 * 60;
}

/** Whole seconds left until `endsAt`, counting up so 0 means it's over. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** A countdown as a clock: "2:00", "0:45". */
export function restClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A rest length for Settings: "45 s", "2 min", "1 min 30 s". */
export function restLength(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (!m) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}

/** The new end after −/+; never earlier than now. */
export function adjustEnd(endsAt: number, now: number, deltaSeconds: number): number {
  return Math.max(now, endsAt + deltaSeconds * 1000);
}

// The running countdown's end is mirrored in localStorage, so it survives the
// app being closed and reopened between sets.
const REST_KEY = `${APP_ID}:rest-ends`;

export function loadRestEnd(): number | null {
  try {
    const value = Number(localStorage.getItem(REST_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveRestEnd(endsAt: number | null): void {
  try {
    if (endsAt === null) localStorage.removeItem(REST_KEY);
    else localStorage.setItem(REST_KEY, String(endsAt));
  } catch {
    // Storage blocked: the timer still runs; it just won't survive a reload.
  }
}
