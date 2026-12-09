import type { WelcomeSlide } from './welcome';

// What's new: a card for each feature worth noticing, offered once on the
// home screen to people who were already using the app. When a feature ships
// that people should know about, add a card at the end, with its Help topic.

export interface NewsItem extends WelcomeSlide {
  /** Remembered once seen, so it's offered once. Never change it after release. */
  id: string;
  /** The feature's name, for the banner: "New: {name}." */
  name: string;
  /** The Help topic (its `id`) that explains it in full. */
  helpTopic: string;
}

/** Oldest first. */
export const NEWS: NewsItem[] = [
  {
    id: 'time-off',
    name: 'Time off',
    title: 'New: Time off',
    text: 'Going on holiday, or ill? Start a break in Settings, and the days away won’t count against your workouts a week, streaks or set goals. Anything you log on a break still counts. Tap I’m back when you return.',
    picture: 'timeoff',
    helpTopic: 'time-off',
  },
  {
    id: 'moving-around',
    name: 'Move between exercises',
    title: 'New: Move between exercises',
    text: 'Use the arrows at the top of an exercise to go to the previous or next one without saving; what you typed is kept. Change today’s order on the day screen, and Not saved yet at the bottom shows anything you forgot to save.',
    picture: 'moving',
    helpTopic: 'moving-around',
  },
];

/** The cards not seen yet, oldest first. */
export function unseenNews(seen: ReadonlySet<string>, news: readonly NewsItem[] = NEWS): NewsItem[] {
  return news.filter((n) => !seen.has(n.id));
}

/** The home-screen banner's text for the cards not seen yet. */
export function newsBannerText(items: readonly NewsItem[]): string {
  return items.length === 1 ? `New: ${items[0]!.name}. Tap to see what it does.` : `${items.length} new features. Tap to see what’s new.`;
}
