import { describe, expect, it } from 'vitest';
import { adjustEnd, isRestLength, restClock, restLength, secondsLeft } from '../src/rest';

describe('rest timer', () => {
  it('counts whole seconds left, never below zero', () => {
    expect(secondsLeft(10_000, 0)).toBe(10);
    expect(secondsLeft(10_000, 9_001)).toBe(1); // a part-second left still shows 0:01
    expect(secondsLeft(10_000, 10_000)).toBe(0);
    expect(secondsLeft(10_000, 99_000)).toBe(0); // the phone was locked past the end
  });

  it('shows the countdown as a clock', () => {
    expect(restClock(120)).toBe('2:00');
    expect(restClock(65)).toBe('1:05');
    expect(restClock(9)).toBe('0:09');
    expect(restClock(0)).toBe('0:00');
  });

  it('names rest lengths for Settings', () => {
    expect(restLength(45)).toBe('45 s');
    expect(restLength(120)).toBe('2 min');
    expect(restLength(90)).toBe('1 min 30 s');
  });

  it('moves the end with −/+ but never into the past', () => {
    expect(adjustEnd(60_000, 0, 15)).toBe(75_000);
    expect(adjustEnd(60_000, 0, -15)).toBe(45_000);
    expect(adjustEnd(10_000, 0, -15)).toBe(0);
  });

  it('accepts only sensible rest lengths', () => {
    expect(isRestLength(90)).toBe(true);
    expect(isRestLength(0)).toBe(false);
    expect(isRestLength(1.5)).toBe(false);
    expect(isRestLength('90')).toBe(false);
    expect(isRestLength(24 * 3600)).toBe(false);
  });
});
