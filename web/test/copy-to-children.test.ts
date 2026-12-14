import { describe, expect, it } from 'vitest';
import { ancestorIds, nearestSelected, planCopy } from '../src/edits/copy-to-children';
import type { GridRow } from '../src/grid/columns';

const series: GridRow = { Id: 's', Type: 'Series', Name: 'Show', Genres: ['Drama', 'Action'], OfficialRating: 'TV-14', Studios: [], Tags: ['hidden'] };
const season: GridRow = { Id: 'se1', Type: 'Season', Name: 'Season 1', Genres: ['Comedy'], OfficialRating: null, Studios: [], Tags: [] };
const ep1: GridRow = { Id: 'e1', Type: 'Episode', Name: 'Pilot', Genres: [], OfficialRating: null, Studios: ['HBO'], Tags: [] };
const ep2: GridRow = { Id: 'e2', Type: 'Episode', Name: 'Two', Genres: ['action', 'Crime'], OfficialRating: 'TV-14', Studios: [], Tags: [] };

describe('planCopy', () => {
  it('adds the folder’s list values to each item, case-insensitively, and copies other fields', () => {
    const plan = planCopy([ep1, ep2], () => series, ['Genres', 'OfficialRating'], 'add');
    // In column order, as the grid shows them.
    expect(plan.changes).toEqual([
      { id: 'e1', key: 'OfficialRating', value: 'TV-14' },
      { id: 'e1', key: 'Genres', value: ['Drama', 'Action'] },
      { id: 'e2', key: 'Genres', value: ['action', 'Crime', 'Drama'] },
    ]);
    expect(plan.items).toBe(2);
  });

  it('replaces list values when asked', () => {
    const plan = planCopy([ep2], () => series, ['Genres'], 'replace');
    expect(plan.changes).toEqual([{ id: 'e2', key: 'Genres', value: ['Drama', 'Action'] }]);
  });

  it('skips fields the folder has no value for instead of clearing them', () => {
    const plan = planCopy([ep1], () => series, ['Studios', 'Tags'], 'replace');
    expect(plan.changes).toEqual([{ id: 'e1', key: 'Tags', value: ['hidden'] }]);
    expect(plan.emptyFields).toEqual(['Studios']);
  });

  it('never copies a name, and leaves items without a source alone', () => {
    expect(planCopy([ep1], () => series, ['Name'], 'add').changes).toEqual([]);
    // The server copies a folder's lock down itself when it is saved.
    expect(planCopy([ep1], () => ({ ...series, LockData: true }), ['LockData'], 'add').changes).toEqual([]);
    expect(planCopy([ep1, series], (t) => (t.Id === 'e1' ? undefined : series), ['Genres'], 'add').changes).toEqual([]);
  });
});

describe('nearestSelected', () => {
  it('takes the nearest selected folder, so a season wins over its series', () => {
    const ancestors = new Map([
      ['e1', ancestorIds({ ParentId: 'se1', SeasonId: 'se1', SeriesId: 's' })],
      ['e2', ancestorIds({ ParentId: 'se2', SeasonId: 'se2', SeriesId: 's' })],
      ['se1', ancestorIds({ ParentId: 's', SeriesId: 's' })],
    ]);
    expect(ancestors.get('e1')).toEqual(['se1', 's']);
    const sourceOf = nearestSelected(new Map([series, season].map((r) => [r.Id, r])), ancestors);
    expect(sourceOf(ep1)?.Id).toBe('se1');
    expect(sourceOf(ep2)?.Id).toBe('s');
    expect(sourceOf(season)?.Id).toBe('s');
    expect(sourceOf(series)).toBeUndefined();
  });
});
