import { describe, expect, it } from 'vitest';
import { guardFormula, rowsToCsv, unguardFormula } from '../src/csv/csv-format';
import { normalizeId, planImport, readCsv, type ImportPlan } from '../src/csv/csv-import';
import { COLUMNS, type GridRow } from '../src/grid/columns';

const movie: GridRow = {
  Id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1',
  Type: 'Movie',
  Name: '=HYPERLINK("http://example.org")',
  OriginalTitle: '-Minus',
  ForcedSortName: null,
  PremiereDate: '2001-05-04',
  ProductionYear: 2001,
  OfficialRating: 'PG-13',
  CustomRating: null,
  CommunityRating: 7.8,
  CriticRating: null,
  Genres: ['Drama', 'Comedy'],
  Tags: ['@home'],
  Studios: ['Nordisk Film'],
  Overview: 'Line one\nLine "two"; with, separators',
  PreferredMetadataLanguage: 'da',
  PreferredMetadataCountryCode: 'DK',
  LockData: false,
  Path: '/media/movies/Test Movie (2001)/movie.mkv',
};
const episode: GridRow = { ...movie, Id: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2', Type: 'Episode', Name: 'Pilot', OriginalTitle: null, Tags: [], CommunityRating: null };
const loaded = new Map([movie, episode].map((r) => [r.Id, r]));

function plan(csv: string, rows: ReadonlyMap<string, GridRow> = loaded, emptyMeansClear = false): ImportPlan {
  const result = planImport(readCsv(csv), rows, { emptyMeansClear });
  if (!result.ok) throw new Error(result.error);
  return result.plan;
}

describe('formula guard', () => {
  it('prefixes text a spreadsheet would run, and import takes it off again', () => {
    for (const text of ['=1+1', '+45', '-x', '@SUM(A1)', 'Plain', "'quoted"]) expect(unguardFormula(guardFormula(text))).toBe(text);
    expect(guardFormula('=1+1')).toBe("'=1+1");
    expect(guardFormula('Plain')).toBe('Plain');
    expect(unguardFormula("'quoted")).toBe("'quoted");
  });
});

describe('importing a file exported from the same items', () => {
  it.each([',', ';'] as const)('changes nothing and finds no problems (delimiter %s)', (delimiter) => {
    const p = plan(rowsToCsv([movie, episode], COLUMNS, delimiter));
    expect(p.problems).toEqual([]);
    expect(p.changes).toEqual([]);
    expect(p.matched).toBe(2);
    expect(p.readOnlyColumns).toEqual(['Type', 'SeriesName', 'ParentIndexNumber', 'IndexNumber', 'Path']);
    expect(p.unknownColumns).toEqual([]);
  });
});

describe('planImport', () => {
  it('reports the changed cells against what the grid shows, by Id and header', () => {
    const csv = `Name;Id;Genres;Community\r\nNew name;${movie.Id};Drama|Thriller;8,1\r\n;${episode.Id};;\r\n`;
    const p = plan(csv);
    expect(p.changes).toEqual([
      { id: movie.Id, key: 'Name', before: movie.Name, after: 'New name' },
      { id: movie.Id, key: 'Genres', before: ['Drama', 'Comedy'], after: ['Drama', 'Thriller'] },
      { id: movie.Id, key: 'CommunityRating', before: 7.8, after: 8.1 },
    ]);
    expect(p.columns).toEqual([
      { key: 'Name', title: 'Name', changes: 1 },
      { key: 'Genres', title: 'Genres', changes: 1 },
      { key: 'CommunityRating', title: 'Community', changes: 1 },
    ]);
  });

  it('leaves empty cells unchanged and empties a field on <clear>', () => {
    const csv = `Id,Tags,Overview,CommunityRating\r\n${movie.Id},<clear>,,<CLEAR>\r\n`;
    expect(plan(csv).changes).toEqual([
      { id: movie.Id, key: 'Tags', before: ['@home'], after: [] },
      { id: movie.Id, key: 'CommunityRating', before: 7.8, after: null },
    ]);
  });

  it('counts the empty cells it left unchanged', () => {
    const csv = `Id,Tags,Overview,CommunityRating\r\n${movie.Id},,,\r\n${episode.Id},x,,\r\n`;
    expect(plan(csv).emptyCells).toBe(5);
  });

  it('empties fields from empty cells when asked, except fields that cannot be empty', () => {
    const csv = `Id,Name,Tags,Overview,CommunityRating,LockData\r\n${movie.Id},,,,,\r\n`;
    const p = plan(csv, loaded, true);
    expect(p.changes).toEqual([
      { id: movie.Id, key: 'Tags', before: ['@home'], after: [] },
      { id: movie.Id, key: 'Overview', before: movie.Overview, after: null },
      { id: movie.Id, key: 'CommunityRating', before: 7.8, after: null },
    ]);
    expect(p.problems).toEqual([]);
    expect(p.emptyCells).toBe(2);
  });

  it('reads the Locked column, in any of the spellings a spreadsheet writes', () => {
    const csv = `Id,Locked\r\n${movie.Id},TRUE\r\n${episode.Id},false\r\n`;
    expect(plan(csv).changes).toEqual([{ id: movie.Id, key: 'LockData', before: false, after: true }]);
    expect(plan(`Id,LockData\r\n${movie.Id},Yes\r\n`).changes).toEqual([{ id: movie.Id, key: 'LockData', before: false, after: true }]);
    expect(plan(`Id,LockData\r\n${movie.Id},<clear>\r\n`).problems).toEqual([
      { row: 2, id: movie.Id, key: 'LockData', message: 'Locked: must be yes or no' },
    ]);
  });

  it('reports values that do not fit, and skips only those cells', () => {
    const csv = `Id,Name,PremiereDate,ProductionYear,OfficialRating\r\n${movie.Id},<clear>,04-05-2001,1700,R\r\n`;
    const p = plan(csv);
    expect(p.changes).toEqual([{ id: movie.Id, key: 'OfficialRating', before: 'PG-13', after: 'R' }]);
    expect(p.problems.map((x) => [x.row, x.key])).toEqual([
      [2, 'Name'],
      [2, 'PremiereDate'],
      [2, 'ProductionYear'],
    ]);
    expect(p.problems[1]?.message).toContain('YYYY-MM-DD');
  });

  it('reports rows of items that are not loaded, repeated Ids and rows without an Id', () => {
    const other = 'cccccccccccccccccccccccccccccccc';
    const csv = `Id,Name\r\n${other},X\r\n${movie.Id},First\r\n${movie.Id.toUpperCase()},Second\r\n,Orphan\r\n`;
    const p = plan(csv);
    expect(p.notLoaded).toEqual([{ row: 2, id: other }]);
    expect(p.changes).toEqual([{ id: movie.Id, key: 'Name', before: movie.Name, after: 'First' }]);
    expect(p.problems.map((x) => x.row)).toEqual([4, 5]);
    expect(p.rowsRead).toBe(4);
  });

  it('ignores unknown and read-only columns, and needs an Id column', () => {
    const p = plan(`Id,Type,Series,Rating,Foo\r\n${movie.Id},Series,X,R,y\r\n`);
    expect(p.readOnlyColumns).toEqual(['Type', 'Series']);
    expect(p.unknownColumns).toEqual(['Foo']);
    expect(p.changes).toEqual([{ id: movie.Id, key: 'OfficialRating', before: 'PG-13', after: 'R' }]);
    expect(planImport(readCsv('Name\r\nX\r\n'), loaded)).toMatchObject({ ok: false });
    expect(planImport(readCsv(''), loaded)).toMatchObject({ ok: false });
  });

  it('reads tab-delimited files and never takes the list separator for the delimiter', () => {
    expect(plan(`Id\tGenres\r\n${movie.Id}\tA|B|C\r\n`).changes[0]?.after).toEqual(['A', 'B', 'C']);
    expect(plan(`Id,Genres\r\n${movie.Id},A|B|C\r\n${episode.Id},D|E\r\n`).changes.map((c) => c.after)).toEqual([
      ['A', 'B', 'C'],
      ['D', 'E'],
    ]);
  });

  it('accepts dashed, upper-case ids', () => {
    expect(normalizeId(' 5E7923FF-3F91-4B92-97D4-A1BF6C782290 ')).toBe('5e7923ff3f914b9297d4a1bf6c782290');
  });
});
