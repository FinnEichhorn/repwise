import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Exercise, type Session, type SplitDay } from '../src/types';
import { shouldWelcome, WELCOME_SLIDES } from '../src/welcome';

const empty = { settings: { ...DEFAULT_SETTINGS }, exercises: [] as Exercise[], days: [] as SplitDay[], sessions: [] as Session[] };

describe('welcome', () => {
  it('shows on a truly fresh start', () => {
    expect(shouldWelcome(empty)).toBe(true);
  });

  it('doesn’t show again once seen or skipped', () => {
    expect(shouldWelcome({ ...empty, settings: { ...DEFAULT_SETTINGS, seenWelcome: true } })).toBe(false);
  });

  it('never shows to someone who already uses the app', () => {
    expect(shouldWelcome({ ...empty, exercises: [{ id: 'e' } as Exercise] })).toBe(false);
    expect(shouldWelcome({ ...empty, days: [{ id: 'd' } as SplitDay] })).toBe(false);
    expect(shouldWelcome({ ...empty, sessions: [{ id: 's' } as Session] })).toBe(false);
  });

  it('has four cards, each with a title and text', () => {
    expect(WELCOME_SLIDES).toHaveLength(4);
    for (const s of WELCOME_SLIDES) expect(s.title && s.text).toBeTruthy();
  });
});
