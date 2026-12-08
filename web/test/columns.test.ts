import { describe, expect, it } from 'vitest';
import { COLUMNS, displayValue, isoDateOnly, matchesFilter, toGridRow } from '../src/grid/columns';
import type { BaseItemDto } from '../src/jellyfin/types';

const episode: BaseItemDto = {
  Id: 'ep1',
  Type: 'Episode',
  Name: 'Pilot',
  SeriesName: 'Some Show',
  ParentIndexNumber: 1,
  IndexNumber: 1,
  PremiereDate: '2010-07-16T00:00:00.0000000Z',
  ProductionYear: 2010,
  CommunityRating: 7.8,
  Genres: ['Drama', 'Sci-Fi'],
  Tags: [],
  Studios: [{ Name: 'HBO', Id: 's1' }, { Name: '', Id: 's2' }],
  Overview: '',
  LockData: true,
};

describe('isoDateOnly', () => {
  it('keeps the calendar date as written, without shifting time zones', () => {
    expect(isoDateOnly('2010-07-16T23:30:00.0000000Z')).toBe('2010-07-16');
    expect(isoDateOnly(null)).toBeNull();
    expect(isoDateOnly('not a date')).toBeNull();
  });
});

describe('toGridRow', () => {
  it('maps every registry column, using API property names as keys', () => {
    const row = toGridRow(episode);
    expect(Object.keys(row).sort()).toEqual(COLUMNS.map((c) => c.key).sort());
    expect(row).toMatchObject({
      Id: 'ep1',
      Name: 'Pilot',
      PremiereDate: '2010-07-16',
      CommunityRating: 7.8,
      Genres: ['Drama', 'Sci-Fi'],
      Studios: ['HBO'],
      Overview: null,
      OriginalTitle: null,
      LockData: true,
    });
  });
});

describe('display and filtering', () => {
  it('joins lists for display and matches case-insensitively', () => {
    expect(displayValue(['Drama', 'Sci-Fi'])).toBe('Drama, Sci-Fi');
    expect(matchesFilter(['Drama', 'Sci-Fi'], 'sci')).toBe(true);
    expect(matchesFilter('Pilot', 'xyz')).toBe(false);
    expect(matchesFilter(null, '  ')).toBe(true);
  });
});

describe('the registry', () => {
  it('has unique keys and keeps Id out of the grid but in exports', () => {
    const keys = COLUMNS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(COLUMNS.find((c) => c.key === 'Id')).toMatchObject({ inGrid: false, editable: false });
  });
});
