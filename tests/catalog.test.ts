import { describe, expect, it } from 'vitest';
import { EXERCISE_BANK, MUSCLE_GROUPS, cardioLogForName, kindForName, searchBank, type BankEntry } from '../src/catalog';
import { nameKey } from '../src/names';
import type { Exercise } from '../src/types';

const ex = (id: string, name: string): Exercise => ({ id, name, nameKey: nameKey(name), createdAt: '2026-11-01T00:00:00.000Z' });

const bank: BankEntry[] = [
  { name: 'Leg press', group: 'Legs' },
  { name: 'Bench press', group: 'Chest' },
  { name: 'Back squat', group: 'Legs' },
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
    expect(result.bank.map((b) => b.name)).toEqual(['Bench press', 'Lat pulldown', 'Back squat', 'Leg press']);
    expect(result.create).toBeUndefined();
  });

  it('matches every typed word in any order, ignoring case', () => {
    const result = searchBank('PRESS bench', [], { bank });
    expect(result.bank.map((b) => b.name)).toEqual(['Bench press']);
  });

  it('matches bank entries by muscle group', () => {
    expect(searchBank('legs', [], { bank }).bank.map((b) => b.name)).toEqual(['Back squat', 'Leg press']);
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
