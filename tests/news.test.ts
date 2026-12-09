import { describe, expect, it } from 'vitest';
import { parseBackup } from '../src/backup';
import { HELP_TOPICS } from '../src/help';
import { NEWS, newsBannerText, unseenNews, type NewsItem } from '../src/news';

const item = (id: string, name: string): NewsItem => ({ id, name, title: `New: ${name}`, text: '', picture: 'timeoff', helpTopic: 'time-off' });
const a = item('a', 'Alpha');
const b = item('b', 'Beta');

describe('what’s new', () => {
  it('offers the cards not seen yet, oldest first', () => {
    expect(unseenNews(new Set(), [a, b])).toEqual([a, b]);
    expect(unseenNews(new Set(['a']), [a, b])).toEqual([b]);
    expect(unseenNews(new Set(['a', 'b']), [a, b])).toEqual([]);
  });

  it('names one new feature, or counts several', () => {
    expect(newsBannerText([a])).toBe('New: Alpha. Tap to see what it does.');
    expect(newsBannerText([a, b])).toBe('2 new features. Tap to see what’s new.');
  });

  it('has unique ids, and each card links to a Help topic that exists', () => {
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length);
    const topics = new Set(HELP_TOPICS.map((t) => t.id).filter(Boolean));
    for (const n of NEWS) expect(topics.has(n.helpTopic)).toBe(true);
  });

  it('keeps the seen cards in a backup, leaving out anything that isn’t an id', () => {
    const parse = (seenNews: unknown) =>
      parseBackup(JSON.stringify({ app: 'repwise', version: 3, exercises: [], sessions: [], settings: { unit: 'kg', step: 2.5, seenNews } })).settings
        .seenNews;
    expect(parse(['time-off', 7, null])).toEqual(['time-off']);
    expect(parse('time-off')).toBeUndefined();
    expect(parse([])).toBeUndefined();
  });
});
