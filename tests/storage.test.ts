import { beforeEach, describe, expect, it, vi } from 'vitest';
import { convertWeightText } from '../src/format';
import { clearTodayOrder, hasUnsavedDraft, loadBar, loadDraft, loadTodayOrder, saveBar, saveDraft, saveTodayOrder, type Draft } from '../src/storage';

// A stand-in for the browser's localStorage, fresh for each test.
beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  });
});

const strengthDraft: Omit<Draft, 'savedAt'> = {
  unit: 'lb',
  kind: 'strength',
  date: '2026-12-03',
  rows: [
    { values: ['100', '8'], done: true },
    { values: ['135', '6'], done: false, warmup: true },
    { values: ['', ''], done: false },
  ],
  note: 'seat 4',
};

describe('converting a typed weight', () => {
  it('rounds to 0.05 in kg and 0.1 in lb', () => {
    expect(convertWeightText('100', 'lb', 'kg')).toBe('45.35');
    expect(convertWeightText('135', 'lb', 'kg')).toBe('61.25');
    expect(convertWeightText('60', 'kg', 'lb')).toBe('132.3');
    expect(convertWeightText('60,5', 'kg', 'lb')).toBe('133.4');
  });

  it('brings a kg weight shown in lb back exactly', () => {
    for (let kg = 0; kg <= 300; kg += 1.25) {
      const lb = convertWeightText(String(kg), 'kg', 'lb');
      expect(Number(convertWeightText(lb, 'lb', 'kg'))).toBe(kg);
    }
  });

  it('leaves the text alone when it isn’t a number or the unit is the same', () => {
    expect(convertWeightText('', 'lb', 'kg')).toBe('');
    expect(convertWeightText('abc', 'lb', 'kg')).toBe('abc');
    expect(convertWeightText('100', 'kg', 'kg')).toBe('100');
  });
});

describe('unsaved sets after switching units', () => {
  it('converts the weights of a strength draft and keeps everything else', () => {
    saveDraft('e1', strengthDraft);
    const draft = loadDraft('e1', 'kg', 'strength');
    expect(draft?.unit).toBe('kg');
    expect(draft?.rows).toEqual([
      { values: ['45.35', '8'], done: true },
      { values: ['61.25', '6'], done: false, warmup: true },
      { values: ['', ''], done: false },
    ]);
    expect(draft?.note).toBe('seat 4');
    expect(draft?.date).toBe('2026-12-03');
  });

  it('keeps a draft in the same unit as it was typed', () => {
    saveDraft('e1', strengthDraft);
    expect(loadDraft('e1', 'lb', 'strength')?.rows[0]).toEqual({ values: ['100', '8'], done: true });
  });

  it('keeps a cardio draft as it is, since cardio is always km/h and km', () => {
    saveDraft('c1', { ...strengthDraft, kind: 'cardio', rows: [{ values: ['20', '10'], done: true }] });
    expect(loadDraft('c1', 'kg', 'cardio')?.rows).toEqual([{ values: ['20', '10'], done: true }]);
  });

  it('still drops a draft that is over 12 hours old', () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(Date.parse('2026-12-03T06:00:00Z'));
    saveDraft('e1', strengthDraft);
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-03T19:00:00Z'));
    expect(loadDraft('e1', 'kg', 'strength')).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('bar choice for the plate calculator', () => {
  const bars = [45, 0];

  it('remembers a listed bar per exercise and unit', () => {
    saveBar('squat', 'lb', { bar: 0, isCustom: false, custom: null });
    expect(loadBar('squat', 'lb', bars)).toEqual({ bar: 0, isCustom: false, custom: null });
    expect(loadBar('squat', 'kg', [20, 0])).toBeNull();
    expect(loadBar('bench', 'lb', bars)).toBeNull();
  });

  it('remembers a custom starting resistance that is not a listed bar', () => {
    saveBar('leg-press', 'lb', { bar: 135, isCustom: true, custom: 135 });
    expect(loadBar('leg-press', 'lb', bars)).toEqual({ bar: 135, isCustom: true, custom: 135 });
  });

  it('keeps the custom number after switching back to a listed bar', () => {
    saveBar('leg-press', 'lb', { bar: 45, isCustom: false, custom: 135 });
    expect(loadBar('leg-press', 'lb', bars)).toEqual({ bar: 45, isCustom: false, custom: 135 });
  });

  it('treats Custom with no number yet as 0', () => {
    saveBar('leg-press', 'lb', { bar: 0, isCustom: true, custom: null });
    expect(loadBar('leg-press', 'lb', bars)).toEqual({ bar: 0, isCustom: true, custom: null });
  });

  it('ignores a broken custom number', () => {
    localStorage.setItem('repwise:bar:leg-press', JSON.stringify({ unit: 'lb', bar: -5, isCustom: true, custom: -5 }));
    expect(loadBar('leg-press', 'lb', bars)).toEqual({ bar: 0, isCustom: true, custom: null });
  });

  it('still reads a choice saved before Custom existed', () => {
    localStorage.setItem('repwise:bar:squat', JSON.stringify({ unit: 'lb', bar: 45 }));
    expect(loadBar('squat', 'lb', bars)).toEqual({ bar: 45, isCustom: false, custom: null });
  });
});

describe('unsaved drafts', () => {
  it('counts typed or ticked sets, or a note', () => {
    saveDraft('bench', strengthDraft);
    expect(hasUnsavedDraft('bench')).toBe(true);
    saveDraft('fly', { ...strengthDraft, rows: [{ values: ['', ''], done: false }], note: 'felt good' });
    expect(hasUnsavedDraft('fly')).toBe(true);
  });

  it('ignores a missing, empty or stale draft', () => {
    expect(hasUnsavedDraft('squat')).toBe(false);
    saveDraft('row', { ...strengthDraft, rows: [{ values: ['', ' '], done: false }], note: '' });
    expect(hasUnsavedDraft('row')).toBe(false);
    saveDraft('dip', strengthDraft);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 13 * 60 * 60 * 1000);
    expect(hasUnsavedDraft('dip')).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("a day's order for today", () => {
  it('is kept for the same date only', () => {
    saveTodayOrder('push', '2026-12-09', ['fly', 'bench']);
    expect(loadTodayOrder('push', '2026-12-09')).toEqual(['fly', 'bench']);
    expect(loadTodayOrder('push', '2026-12-10')).toBeNull();
    expect(loadTodayOrder('push', '2026-12-09')).toBeNull();
  });

  it('can be put back to the plan', () => {
    saveTodayOrder('pull', '2026-12-09', ['row']);
    clearTodayOrder('pull');
    expect(loadTodayOrder('pull', '2026-12-09')).toBeNull();
  });
});
