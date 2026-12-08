import { describe, expect, it, vi } from 'vitest';
import type { GridRow } from '../src/grid/columns';
import type { JellyfinClient } from '../src/jellyfin/client';
import { fieldReport, loadPeople, peopleReport } from '../src/reports/reports';

const rows: GridRow[] = [
  { Id: '1', Genres: ['Drama', 'Sci-Fi'], ProductionYear: 2001 },
  { Id: '2', Genres: ['drama', 'Science Fiction'], ProductionYear: 2001 },
  { Id: '3', Genres: ['Drama '], ProductionYear: null },
  { Id: '4', Genres: [], ProductionYear: 1999 },
];

describe('fieldReport', () => {
  it('counts items per value, grouping spellings that differ only in case or spaces', () => {
    const report = fieldReport(rows, 'Genres');
    expect(report.total).toBe(4);
    expect(report.missing).toBe(1);
    expect(report.values).toEqual([
      { value: 'Drama', count: 3, otherSpellings: ['drama', 'Drama '] },
      { value: 'Sci-Fi', count: 1, otherSpellings: [] },
      { value: 'Science Fiction', count: 1, otherSpellings: [] },
    ]);
  });

  it('reports single values such as the year', () => {
    const report = fieldReport(rows, 'ProductionYear');
    expect(report.values.map((v) => [v.value, v.count])).toEqual([
      ['2001', 2],
      ['1999', 1],
    ]);
    expect(report.missing).toBe(1);
  });
});

describe('peopleReport', () => {
  it('counts each person once per item and lists their roles', () => {
    const report = peopleReport([
      { People: [{ Name: 'Jane Doe', Type: 'Actor' }, { Name: 'Jane Doe', Type: 'Director' }, { Name: 'Bob', Type: 'Writer' }] },
      { People: [{ Name: 'jane doe', Type: 'Actor' }] },
      { People: [] },
    ]);
    expect(report.values).toEqual([
      { value: 'Jane Doe', count: 2, otherSpellings: ['jane doe'], roles: ['Actor', 'Director'] },
      { value: 'Bob', count: 1, otherSpellings: [], roles: ['Writer'] },
    ]);
    expect(report.missing).toBe(1);
  });
});

describe('loadPeople', () => {
  it('asks for people in batches of 100 ids', async () => {
    const getItems = vi.fn(async (q: Record<string, unknown>) => ({ items: (q.ids as string[]).map((Id) => ({ Id })), totalRecordCount: 0 }));
    const ids = Array.from({ length: 250 }, (_, i) => String(i));
    const progress: number[] = [];
    const items = await loadPeople({ getItems } as unknown as JellyfinClient, 'u', ids, (n) => progress.push(n));
    expect(items).toHaveLength(250);
    expect(getItems).toHaveBeenCalledTimes(3);
    expect(getItems.mock.calls[0]![0]).toMatchObject({ userId: 'u', fields: ['People'] });
    expect(progress).toEqual([100, 200, 250]);
  });
});
