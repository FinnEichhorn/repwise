import type { Exercise, Session, Settings, SplitDay } from './types';

// The welcome cards shown once, on a first open, before split setup. Keep
// them to what Repwise is for; the details of each feature live in Help.

export type WelcomePicture = 'overload' | 'split' | 'logging' | 'progress' | 'timeoff' | 'moving';

export interface WelcomeSlide {
  title: string;
  text: string;
  picture: WelcomePicture;
}

export const WELCOME_SLIDES: WelcomeSlide[] = [
  {
    title: 'Progressive overload, made simple',
    text: 'Getting stronger means doing a little more than last time: one more rep, or a bit more weight. Repwise keeps last time’s numbers in front of you, so every session can beat the one before.',
    picture: 'overload',
  },
  {
    title: 'Your split, your exercises',
    text: 'Set up the days you train, like Push, Pull and Legs or Upper and Lower, in your own order. Fill each day from the exercise bank or add your own exercises, and change it any time.',
    picture: 'split',
  },
  {
    title: 'Beat last time, set by set',
    text: 'Sets start filled in from your last session, and each one shows how it compares: more weight, more reps, or the same. Tap ✓ as you finish each set.',
    picture: 'logging',
  },
  {
    title: 'See your progress',
    text: 'Every exercise gets a progress chart and PRs, Volume counts your weekly sets per muscle against a goal, and the weight tracker follows your body weight. It all stays on your phone, with no account needed.',
    picture: 'progress',
  },
];

/** The welcome shows on a truly fresh start: nothing set up or logged, and not seen before. */
export function shouldWelcome(data: {
  settings: Settings;
  exercises: readonly Exercise[];
  days: readonly SplitDay[];
  sessions: readonly Session[];
}): boolean {
  return !data.settings.seenWelcome && !data.exercises.length && !data.days.length && !data.sessions.length;
}
