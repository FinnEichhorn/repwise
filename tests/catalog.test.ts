import { describe, expect, it } from 'vitest';
import {
  EXERCISE_BANK,
  MUSCLE_GROUPS,
  asksForGroup,
  cardioLogForName,
  groupOf,
  kindForName,
  searchBank,
  similarExercises,
  type BankEntry,
} from '../src/catalog';
import { nameKey } from '../src/names';
import type { Exercise } from '../src/types';

const ex = (id: string, name: string): Exercise => ({ id, name, nameKey: nameKey(name), createdAt: '2026-11-01T00:00:00.000Z' });

const bank: BankEntry[] = [
  { name: 'Leg press', group: 'Quads' },
  { name: 'Bench press', group: 'Chest' },
  { name: 'Back squat', group: 'Quads' },
  { name: 'Lying leg curl', group: 'Hamstrings' },
  { name: 'Lat pulldown', group: 'Back' },
];

describe('EXERCISE_BANK', () => {
  it('has no duplicate names and only known groups', () => {
    const keys = EXERCISE_BANK.map((b) => nameKey(b.name));
    expect(new Set(keys).size).toBe(keys.length);
    expect(EXERCISE_BANK.every((b) => MUSCLE_GROUPS.includes(b.group))).toBe(true);
    expect(EXERCISE_BANK.length).toBeGreaterThan(80);
  });

  it('keeps every name within the length limit', () => {
    expect(EXERCISE_BANK.every((b) => b.name.length <= 60)).toBe(true);
  });
});

describe('searchBank', () => {
  it('lists everything with an empty query, bank in muscle-group order', () => {
    const result = searchBank('', [ex('a', 'Zercher squat')], { bank });
    expect(result.yours.map((e) => e.name)).toEqual(['Zercher squat']);
    expect(result.bank.map((b) => b.name)).toEqual(['Bench press', 'Lat pulldown', 'Back squat', 'Leg press', 'Lying leg curl']);
    expect(result.create).toBeUndefined();
  });

  it('matches every typed word in any order, ignoring case', () => {
    const result = searchBank('PRESS bench', [], { bank });
    expect(result.bank.map((b) => b.name)).toEqual(['Bench press']);
  });

  it('matches bank entries by muscle group, and by arms or legs', () => {
    expect(searchBank('quads', [], { bank }).bank.map((b) => b.name)).toEqual(['Back squat', 'Leg press']);
    expect(searchBank('legs', [], { bank }).bank.map((b) => b.name)).toEqual(['Back squat', 'Leg press', 'Lying leg curl']);
    expect(searchBank('arms', []).bank.map((b) => b.name)).toEqual(expect.arrayContaining(['Barbell curl', 'Skull crusher']));
  });

  it('hides a bank entry the user already has, even when that exercise is excluded', () => {
    const mine = ex('b', 'bench  press');
    const result = searchBank('Bench press', [mine], { bank, exclude: new Set(['b']) });
    expect(result.yours).toEqual([]);
    expect(result.bank).toEqual([]);
    expect(result.create).toBeUndefined();
  });

  it('puts the user’s exercises first, A–Z, and skips excluded ones', () => {
    const result = searchBank('curl', [ex('1', 'Spider curl'), ex('2', 'cable curl'), ex('3', 'Bayesian curl')], {
      bank,
      exclude: new Set(['3']),
    });
    expect(result.yours.map((e) => e.name)).toEqual(['cable curl', 'Spider curl']);
  });

  it('offers to create a new, tidied name only when nothing matches exactly', () => {
    expect(searchBank('  sissy   squat ', [], { bank }).create).toBe('sissy squat');
    expect(searchBank('leg press', [], { bank }).create).toBeUndefined();
    expect(searchBank('leg', [], { bank }).create).toBe('leg');
    expect(searchBank('x'.repeat(61), [], { bank }).create).toBeUndefined();
  });
});

describe('cardioLogForName', () => {
  it('logs outdoor cardio by distance and machines with a speed readout by speed', () => {
    expect(cardioLogForName('Outdoor run')).toBe('distance');
    expect(cardioLogForName('cycling')).toBe('distance');
    expect(cardioLogForName('Treadmill run')).toBe('speed');
    expect(cardioLogForName('Morning jog')).toBe('speed');
  });
});

describe('kindForName', () => {
  it('makes the bank’s cardio exercises cardio, ignoring case and spacing', () => {
    expect(kindForName('Rowing machine')).toBe('cardio');
    expect(kindForName('  treadmill   RUN ')).toBe('cardio');
    expect(EXERCISE_BANK.filter((b) => b.group === 'Cardio').every((b) => kindForName(b.name) === 'cardio')).toBe(true);
  });

  it('leaves everything else strength, including made-up names', () => {
    expect(kindForName('Walking lunge')).toBe('strength');
    expect(kindForName('Bench press')).toBe('strength');
    expect(kindForName('Morning jog')).toBe('strength');
  });

  it('finds cardio by searching for it', () => {
    expect(searchBank('cardio', []).bank.map((b) => b.name)).toContain('Stationary bike');
  });
});

describe('groupOf', () => {
  it('finds the bank group by name, and calls made-up cardio Cardio', () => {
    expect(groupOf(ex('1', 'bench PRESS'))).toBe('Chest');
    expect(groupOf({ ...ex('2', 'Hill sprints'), kind: 'cardio' })).toBe('Cardio');
    expect(groupOf(ex('3', 'My weird lift'))).toBeUndefined();
  });

  it('splits arms and legs into their muscles', () => {
    expect(groupOf(ex('1', 'Hammer curl'))).toBe('Biceps');
    expect(groupOf(ex('2', 'Skull crusher'))).toBe('Triceps');
    expect(groupOf(ex('3', 'Back squat'))).toBe('Quads');
    expect(groupOf(ex('4', 'Romanian deadlift'))).toBe('Hamstrings');
    expect(groupOf(ex('5', 'Hip thrust'))).toBe('Glutes');
    expect(groupOf(ex('6', 'Seated calf raise'))).toBe('Calves');
  });

  it('prefers the group the user chose, but never for cardio', () => {
    expect(groupOf({ ...ex('1', 'My weird lift'), group: 'Glutes' })).toBe('Glutes');
    expect(groupOf({ ...ex('2', 'Bench press'), group: 'Triceps' })).toBe('Triceps');
    expect(groupOf({ ...ex('3', 'Hill sprints'), kind: 'cardio', group: 'Quads' })).toBe('Cardio');
  });

  it('gives a bank cardio name switched to strength no group', () => {
    expect(groupOf(ex('1', 'Rowing machine'))).toBeUndefined();
  });
});

describe('similarExercises', () => {
  const bench = ex('b', 'Bench press');
  const mine = [bench, ex('f', 'Cable fly'), ex('p', 'Push-up'), ex('s', 'Squat'), ex('x', 'My weird lift')];

  it('lists the same muscle group: the user’s own first, then bank ones they don’t have', () => {
    const similar = similarExercises(bench, mine);
    expect(similar.group).toBe('Chest');
    expect(similar.yours.map((e) => e.id)).toEqual(['f', 'p']);
    expect(similar.bank.map((b) => b.name)).toContain('Dumbbell bench press');
    expect(similar.bank.map((b) => b.name)).not.toContain('Cable fly');
    expect(similar.bank.every((b) => b.group === 'Chest')).toBe(true);
  });

  it('leaves out excluded exercises and never offers the original', () => {
    expect(similarExercises(bench, mine, new Set(['f'])).yours.map((e) => e.id)).toEqual(['p']);
  });

  it('is empty when the bank doesn’t know the original', () => {
    expect(similarExercises(mine[4]!, mine)).toEqual({ yours: [], bank: [] });
  });
});

describe('asksForGroup', () => {
  it('asks for a made-up strength exercise with no group before its first session', () => {
    expect(asksForGroup(ex('1', 'Cable Y-raise'), 0)).toBe(true);
  });

  it('doesn’t ask once there’s a group, a session, or it’s cardio or in the bank', () => {
    expect(asksForGroup({ ...ex('1', 'Cable Y-raise'), group: 'Shoulders' }, 0)).toBe(false);
    expect(asksForGroup(ex('1', 'Cable Y-raise'), 1)).toBe(false);
    expect(asksForGroup({ ...ex('2', 'Hill sprints'), kind: 'cardio' }, 0)).toBe(false);
    expect(asksForGroup(ex('3', 'Bench press'), 0)).toBe(false);
  });
});
