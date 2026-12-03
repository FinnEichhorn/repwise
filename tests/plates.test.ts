import { describe, expect, it } from 'vitest';
import { totalFor } from '../src/plates';

describe('total for loaded plates', () => {
  it('adds the bar to both sides’ plates', () => {
    expect(totalFor([45, 35], 45)).toBe(205);
    expect(totalFor([], 45)).toBe(45);
    expect(totalFor([20, 1.25, 1.25], 20)).toBe(65);
  });

  it('counts plates only when there’s no bar, as on a plate-loaded machine', () => {
    expect(totalFor([45, 35], 0)).toBe(160);
  });
});
