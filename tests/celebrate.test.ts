import { describe, expect, it } from 'vitest';
import { PHRASES, daySummary, drawPhrase, markCelebrated, summaryLine, wasCelebrated, type PhraseDeck } from '../src/celebrate';
import type { Session, SplitDay } from '../src/types';

describe('drawPhrase', () => {
  function draws(count: number, start: PhraseDeck | null = null, random = Math.random): string[] {
    const out: string[] = [];
    let deck = start;
    for (let i = 0; i < count; i++) {
      const next = drawPhrase(deck, random);
      out.push(next.phrase);
      deck = next.deck;
    }
    return out;
  }

  it('shows every phrase once before any repeats', () => {
    for (let round = 0; round < 20; round++) {
      const ten = draws(PHRASES.length * 2);
      expect(new Set(ten.slice(0, PHRASES.length)).size).toBe(PHRASES.length);
      expect(new Set(ten.slice(PHRASES.length)).size).toBe(PHRASES.length);
    }
  });

  it('never shows the same phrase twice in a row, even across rounds', () => {
    const many = draws(200);
    many.slice(1).forEach((phrase, i) => expect(phrase).not.toBe(many[i]));
  });

  it('shuffles: the order is not fixed', () => {
    const orders = new Set(Array.from({ length: 30 }, () => draws(PHRASES.length).join('|')));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('starts over from a missing or damaged deck', () => {
    expect(PHRASES).toContain(drawPhrase(null).phrase);
    expect(PHRASES).toContain(drawPhrase({ queue: [99, -1, 1.5] as number[], last: 42 }).phrase);
    expect(drawPhrase({ queue: [3, 1] }).phrase).toBe(PHRASES[3]);
  });
});

describe('celebrated days', () => {
  it('celebrates each day once per date', () => {
    let record = markCelebrated(null, 'push', '2026-12-02');
    expect(wasCelebrated(record, 'push', '2026-12-02')).toBe(true);
    expect(wasCelebrated(record, 'pull', '2026-12-02')).toBe(false);
    record = markCelebrated(record, 'pull', '2026-12-02');
    expect(record.dayIds).toEqual(['push', 'pull']);
    expect(wasCelebrated(record, 'push', '2026-12-03')).toBe(false);
  });

  it('forgets earlier dates', () => {
    const record = markCelebrated({ date: '2026-12-01', dayIds: ['push'] }, 'legs', '2026-12-02');
    expect(record).toEqual({ date: '2026-12-02', dayIds: ['legs'] });
  });
});

describe('daySummary', () => {
  const day: SplitDay = { id: 'push', name: 'Push', exerciseIds: ['bench', 'ohp'], order: 0 } as SplitDay;
  const set = (weight: number, reps: number, warmup = false) => ({ weight, reps, ...(warmup ? { warmup: true as const } : {}) });
  const session = (id: string, exerciseId: string, date: string, sets: ReturnType<typeof set>[], extra: Partial<Session> = {}): Session =>
    ({ id, exerciseId, date, sets, createdAt: `${date}T10:00:00Z`, ...extra }) as Session;

  it('counts exercises, working sets and PRs, stand-ins included', () => {
    const sessions = [
      session('a', 'bench', '2026-11-28', [set(60, 5)]),
      session('b', 'bench', '2026-12-02', [set(20, 10, true), set(65, 5), set(65, 5)]),
      session('c', 'dips', '2026-12-02', [set(0, 12), set(0, 10)], { dayId: 'push', swappedFrom: 'ohp' } as Partial<Session>),
      session('d', 'squat', '2026-12-02', [set(100, 5)]),
    ];
    expect(daySummary(day, sessions, '2026-12-02')).toEqual({ exercises: 2, sets: 4, prs: 1 });
  });
});

describe('summaryLine', () => {
  it('pluralises and leaves out zeros', () => {
    expect(summaryLine({ exercises: 5, sets: 18, prs: 2 })).toBe('5 exercises · 18 sets · 2 new PRs');
    expect(summaryLine({ exercises: 1, sets: 1, prs: 1 })).toBe('1 exercise · 1 set · 1 new PR');
    expect(summaryLine({ exercises: 2, sets: 0, prs: 0 })).toBe('2 exercises');
  });
});
