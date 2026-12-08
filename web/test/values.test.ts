import { describe, expect, it } from 'vitest';
import { columnByKey, parseForColumn } from '../src/grid/columns';
import { normalizeList, parseValue, valuesEqual } from '../src/grid/values';

describe('parseValue', () => {
  it('reads decimals with a point or a comma', () => {
    expect(parseValue('decimal', '7.8')).toEqual({ ok: true, value: 7.8 });
    expect(parseValue('decimal', '7,8')).toEqual({ ok: true, value: 7.8 });
    expect(parseValue('decimal', ' ')).toEqual({ ok: true, value: null });
    expect(parseValue('decimal', '1.234,5').ok).toBe(false);
  });

  it('accepts only whole numbers for integers', () => {
    expect(parseValue('integer', '2010')).toEqual({ ok: true, value: 2010 });
    expect(parseValue('integer', '2010.5').ok).toBe(false);
    expect(parseValue('integer', 7.5).ok).toBe(false);
  });

  it('accepts real calendar dates only, and trims a time part', () => {
    expect(parseValue('date', '2024-02-29')).toEqual({ ok: true, value: '2024-02-29' });
    expect(parseValue('date', '2023-02-29').ok).toBe(false);
    expect(parseValue('date', '13/05/2020').ok).toBe(false);
    expect(parseValue('date', '2010-07-16T00:00:00.0000000Z')).toEqual({ ok: true, value: '2010-07-16' });
  });

  it('splits lists on pipes, trims and de-duplicates case-insensitively', () => {
    expect(parseValue('list', 'Drama | comedy|drama||  ')).toEqual({ ok: true, value: ['Drama', 'comedy'] });
    expect(parseValue('list', ['A', 'a', ' B '])).toEqual({ ok: true, value: ['A', 'B'] });
    expect(parseValue('list', '')).toEqual({ ok: true, value: [] });
  });

  it('trims text and treats blank as no value', () => {
    expect(parseValue('text', '  Pilot ')).toEqual({ ok: true, value: 'Pilot' });
    expect(parseValue('longText', '   ')).toEqual({ ok: true, value: null });
  });
});

describe('parseForColumn', () => {
  it('applies column rules', () => {
    expect(parseForColumn(columnByKey('CommunityRating')!, '11').ok).toBe(false);
    expect(parseForColumn(columnByKey('CriticRating')!, '88')).toEqual({ ok: true, value: 88 });
    expect(parseForColumn(columnByKey('Name')!, '  ')).toEqual({ ok: false, error: 'Name: a name is required' });
  });
});

describe('valuesEqual and normalizeList', () => {
  it('compares lists in order and treats undefined as null', () => {
    expect(valuesEqual(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(valuesEqual(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(valuesEqual([], null)).toBe(true);
    expect(valuesEqual(undefined, null)).toBe(true);
    expect(valuesEqual(7.8, 7.8)).toBe(true);
  });
  it('keeps the first spelling of a duplicate', () => {
    expect(normalizeList(['Sci-Fi', 'sci-fi'])).toEqual(['Sci-Fi']);
  });
});
