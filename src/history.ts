import type { Session } from './types';

// Pure grouping for the History screen: every session, by training day.

export interface HistoryDate {
  /** YYYY-MM-DD. */
  date: string;
  /** In the order they were logged. */
  sessions: Session[];
  /** The split days trained that date, in the order first logged. */
  dayIds: string[];
}

/** Sessions grouped by date, newest date first. */
export function sessionsByDate(sessions: readonly Session[]): HistoryDate[] {
  const groups = new Map<string, Session[]>();
  for (const s of sessions) {
    const list = groups.get(s.date);
    if (list) list.push(s);
    else groups.set(s.date, [s]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => {
      const ordered = [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
      const dayIds = [...new Set(ordered.flatMap((s) => (s.dayId ? [s.dayId] : [])))];
      return { date, sessions: ordered, dayIds };
    });
}
