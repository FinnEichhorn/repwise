import { describe, expect, it } from 'vitest';
import { EXERCISE_BANK } from '../src/catalog';
import { sketchFor } from '../src/sketches';

describe('sketchFor', () => {
  it('gives every bank exercise a real movement sketch', () => {
    const unmatched = EXERCISE_BANK.filter((b) => sketchFor(b.name) === 'weight').map((b) => b.name);
    expect(unmatched).toEqual([]);
  });

  it.each([
    ['Bench press', 'lyingPress'],
    ['Close-grip bench press', 'lyingPress'],
    ['Incline dumbbell press', 'inclinePress'],
    ['Incline dumbbell curl', 'curl'],
    ['Push press', 'overheadPress'],
    ['Push-up', 'pushUp'],
    ['Pallof press', 'crunch'],
    ['Leg press', 'legPress'],
    ['Lying leg curl', 'legMachine'],
    ['Nordic curl', 'legMachine'],
    ['Hammer curl', 'curl'],
    ['Seated calf raise', 'calfRaise'],
    ['Hanging leg raise', 'crunch'],
    ['Lateral raise', 'raise'],
    ['Upright row', 'raise'],
    ['Reverse pec deck', 'raise'],
    ['Pec deck', 'fly'],
    ['Pendlay row', 'row'],
    ['Lat pulldown', 'pullUp'],
    ['Triceps dip', 'dip'],
    ['Overhead triceps extension', 'triceps'],
    ['Back extension', 'hinge'],
    ['Leg extension', 'legMachine'],
    ['Bulgarian split squat', 'lunge'],
    ['Hack squat', 'legPress'],
    ['Stiff-leg deadlift', 'hinge'],
    ['Decline sit-up', 'crunch'],
    ['Side plank', 'plank'],
    ['Treadmill run', 'run'],
    ['Incline walk', 'run'],
    ['Walking lunge', 'lunge'],
    ['Stair climber', 'run'],
    ['Stationary bike', 'bike'],
    ['Rowing machine', 'rower'],
    ['Seated cable row', 'row'],
    ['Swimming', 'swim'],
  ])('%s → %s', (name, kind) => {
    expect(sketchFor(name)).toBe(kind);
  });

  it('matches names the user typed, ignoring case and spacing', () => {
    expect(sketchFor('  spider   CURL ')).toBe('curl');
    expect(sketchFor('DB bench')).toBe('lyingPress');
    expect(sketchFor('Chin ups')).toBe('pullUp');
  });

  it('falls back to a plain dumbbell for names it doesn’t know', () => {
    expect(sketchFor('Farmer carry')).toBe('weight');
    expect(sketchFor('Sled push')).toBe('weight');
    expect(sketchFor('Narrow stance thing')).toBe('weight');
    expect(sketchFor('Narrow stance thing', 'Glutes')).toBe('hipThrust');
    expect(sketchFor('Sled push', 'Quads')).toBe('squat');
    expect(sketchFor('Spider curl', 'Triceps')).toBe('curl'); // the name still wins
  });
});
