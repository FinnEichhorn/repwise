import { detectPRs, workingSets } from './stats';
import type { Session, SplitDay } from './types';

// The rules behind the "day done" celebration: which phrase comes next,
// whether a day was already celebrated, and what the day added up to.
// No DOM or storage here; storage.ts keeps the state between visits.

export const PHRASES = [
  'That’s how it’s done.',
  'Stronger than yesterday.',
  'Every rep counted today.',
  'You showed up. You finished.',
  'Day done. Go rest those muscles.',
] as const;

/** Phrases still to come this round, as indexes into PHRASES; `last` is the one shown most recently. */
export interface PhraseDeck {
  queue: number[];
  last?: number;
}

function shuffled(count: number, random: () => number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * The next phrase, like dealing from a shuffled deck: every phrase once,
 * in random order, before any repeats. A new round never starts with the
 * phrase that ended the last one.
 */
export function drawPhrase(deck: PhraseDeck | null, random: () => number = Math.random): { phrase: string; deck: PhraseDeck } {
  const valid = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < PHRASES.length;
  let queue = Array.isArray(deck?.queue) ? deck.queue.filter(valid) : [];
  const last = valid(deck?.last) ? deck.last : undefined;
  if (!queue.length) {
    queue = shuffled(PHRASES.length, random);
    if (queue.length > 1 && queue[0] === last) queue.push(queue.shift()!);
  }
  const [index, ...rest] = queue as [number, ...number[]];
  return { phrase: PHRASES[index]!, deck: { queue: rest, last: index } };
}

/** Days celebrated on `date`; older dates are dropped when a new one comes. */
export interface Celebrated {
  date: string;
  dayIds: string[];
}

export function wasCelebrated(record: Celebrated | null, dayId: string, date: string): boolean {
  return record?.date === date && Array.isArray(record.dayIds) && record.dayIds.includes(dayId);
}

export function markCelebrated(record: Celebrated | null, dayId: string, date: string): Celebrated {
  const dayIds = record?.date === date && Array.isArray(record.dayIds) ? record.dayIds : [];
  return { date, dayIds: dayIds.includes(dayId) ? dayIds : [...dayIds, dayId] };
}

export interface DaySummary {
  exercises: number;
  /** Working sets; warm-ups and cardio don't count. */
  sets: number;
  /** Sessions today that set a personal record. */
  prs: number;
}

/** What was logged for `day` on `date`, stand-ins included. */
export function daySummary(day: SplitDay, sessions: readonly Session[], date: string): DaySummary {
  const today = sessions.filter((s) => s.date === date && (s.dayId === day.id || day.exerciseIds.includes(s.exerciseId)));
  const exerciseIds = new Set(today.map((s) => s.exerciseId));
  let prs = 0;
  for (const id of exerciseIds) {
    const records = detectPRs(sessions.filter((s) => s.exerciseId === id));
    prs += today.filter((s) => records.has(s.id)).length;
  }
  const sets = today.reduce((n, s) => n + workingSets(s.sets).length, 0);
  return { exercises: exerciseIds.size, sets, prs };
}

/** "5 exercises · 18 sets · 2 new PRs"; parts that are zero are left out. */
export function summaryLine({ exercises, sets, prs }: DaySummary): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    count(exercises, 'exercise', 'exercises'),
    sets ? count(sets, 'set', 'sets') : null,
    prs ? count(prs, 'new PR', 'new PRs') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
