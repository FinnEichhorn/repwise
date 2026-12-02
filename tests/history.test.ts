import { describe, expect, it } from 'vitest';
import { sessionsByDate } from '../src/history';
import type { Session } from '../src/types';

const s = (id: string, date: string, time: string, dayId?: string): Session => ({
  id,
  exerciseId: `e-${id}`,
  date,
  sets: [{ weight: 60, reps: 8 }],
  createdAt: `${date}T${time}:00.000Z`,
  ...(dayId ? { dayId } : {}),
});

describe('sessionsByDate', () => {
  it('groups by date, newest first, sessions in the order logged', () => {
    const groups = sessionsByDate([
      s('a', '2026-11-28', '10:20', 'push'),
      s('b', '2026-12-01', '18:40', 'pull'),
      s('c', '2026-12-01', '18:05', 'pull'),
      s('d', '2026-11-28', '10:00', 'push'),
    ]);
    expect(groups.map((g) => g.date)).toEqual(['2026-12-01', '2026-11-28']);
    expect(groups[0]!.sessions.map((x) => x.id)).toEqual(['c', 'b']);
    expect(groups[1]!.sessions.map((x) => x.id)).toEqual(['d', 'a']);
  });

  it('lists each split day once, in the order first trained', () => {
    const [group] = sessionsByDate([
      s('a', '2026-12-01', '18:00', 'legs'),
      s('b', '2026-12-01', '18:30'),
      s('c', '2026-12-01', '18:10', 'core'),
      s('d', '2026-12-01', '18:20', 'legs'),
    ]);
    expect(group!.dayIds).toEqual(['legs', 'core']);
  });

  it('is empty with no sessions', () => {
    expect(sessionsByDate([])).toEqual([]);
  });
});
