import { describe, expect, it } from 'vitest';
import { niceTicks } from '../src/chart';
import { href, parseRoute, type Route } from '../src/router';

describe('router', () => {
  it.each<[string, Route]>([
    ['', { name: 'home' }],
    ['#/', { name: 'home' }],
    ['#/all', { name: 'all' }],
    ['#/history', { name: 'history' }],
    ['#/history/summary', { name: 'summary' }],
    ['#/history/summary/2026-11-01/2026-11-30', { name: 'summary', from: '2026-11-01', to: '2026-11-30' }],
    ['#/history/summary/2026-11-30/2026-11-01', { name: 'home' }],
    ['#/history/summary/nope/2026-11-01', { name: 'home' }],
    ['#/volume', { name: 'volume' }],
    ['#/weight', { name: 'weight' }],
    ['#/help', { name: 'help' }],
    ['#/help/time-off', { name: 'help', topic: 'time-off' }],
    ['#/news', { name: 'news' }],
    ['#/privacy', { name: 'privacy' }],
    ['#/day/d1', { name: 'day', dayId: 'd1' }],
    ['#/day/d1/exercise/e1', { name: 'exercise', id: 'e1', dayId: 'd1' }],
    ['#/exercise/abc-123', { name: 'exercise', id: 'abc-123' }],
    ['#/new', { name: 'new' }],
    ['#/new/d1', { name: 'new', dayId: 'd1' }],
    ['#/split', { name: 'split' }],
    ['#/split/d1', { name: 'splitDay', dayId: 'd1' }],
    ['#/settings', { name: 'settings' }],
    ['#/exercise/', { name: 'home' }],
    ['#/day/d1/oops/e1', { name: 'home' }],
    ['#/day/d1/exercise/e2/for/e1', { name: 'exercise', id: 'e2', dayId: 'd1', swapFor: 'e1' }],
    ['#/day/d1/exercise/e2/oops/e1', { name: 'home' }],
    ['#/nonsense/x/y', { name: 'home' }],
  ])('parses %j', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });

  it.each<Route>([
    { name: 'exercise', id: 'a b/c' },
    { name: 'exercise', id: 'e/1', dayId: 'd 2' },
    { name: 'exercise', id: 'e 2', dayId: 'd/1', swapFor: 'e/1' },
    { name: 'day', dayId: 'x/y' },
    { name: 'new', dayId: 'd1' },
    { name: 'splitDay', dayId: 'd1' },
    { name: 'history' },
    { name: 'summary' },
    { name: 'summary', from: '2026-07-01', to: '2026-12-31' },
    { name: 'volume' },
    { name: 'weight' },
    { name: 'help' },
    { name: 'help', topic: 'time-off' },
    { name: 'news' },
    { name: 'privacy' },
  ])('round-trips %j through href', (route) => {
    expect(parseRoute(href(route))).toEqual(route);
  });
});

describe('niceTicks', () => {
  it('covers the range with round steps', () => {
    expect(niceTicks(64.5, 70)).toEqual([64, 66, 68, 70]);
    expect(niceTicks(1215, 1560)).toEqual([1200, 1300, 1400, 1500, 1600]);
  });
  it('pads a flat series so it has a range', () => {
    const ticks = niceTicks(60, 60);
    expect(ticks[0]).toBeLessThan(60);
    expect(ticks[ticks.length - 1]).toBeGreaterThan(60);
  });
  it('handles small decimal ranges without float noise', () => {
    expect(niceTicks(0.1, 0.3)).toEqual([0.1, 0.15, 0.2, 0.25, 0.3]);
  });
});
