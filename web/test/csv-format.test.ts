import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { BOM, csvFilename, formatCell, rowsToCsv } from '../src/csv/csv-format';
import { COLUMNS, columnByKey, type GridRow } from '../src/grid/columns';

const pick = (...keys: string[]) => keys.map((k) => columnByKey(k)!);

const row: GridRow = {
  Id: 'abc',
  Name: 'Borgen; "The" Return',
  CommunityRating: 7.8,
  Genres: ['Drama', 'Politics'],
  Overview: 'Line one\nLine two',
  PremiereDate: '2022-02-13',
  LockData: false,
  OriginalTitle: null,
};

describe('formatCell', () => {
  it('writes decimals with the separator for the delimiter', () => {
    expect(formatCell(7.8, 'decimal', '.')).toBe('7.8');
    expect(formatCell(7.8, 'decimal', ',')).toBe('7,8');
    expect(formatCell(2010, 'integer', ',')).toBe('2010');
  });
  it('joins lists with a pipe and writes empty values as empty cells', () => {
    expect(formatCell(['a', 'b'], 'list', '.')).toBe('a|b');
    expect(formatCell([], 'list', '.')).toBe('');
    expect(formatCell(null, 'text', '.')).toBe('');
  });
});

describe('rowsToCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF line ends', () => {
    const csv = rowsToCsv([row], pick('Id', 'Name'), ',');
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toContain('\r\n');
  });

  it('round-trips through a CSV parser with either delimiter', () => {
    const columns = pick('Id', 'Name', 'CommunityRating', 'Genres', 'Overview', 'PremiereDate', 'LockData', 'OriginalTitle');
    for (const [delimiter, rating] of [[',', '7.8'], [';', '7,8']] as const) {
      const csv = rowsToCsv([row], columns, delimiter);
      const parsed = Papa.parse<Record<string, string>>(csv.slice(BOM.length), { header: true, skipEmptyLines: true });
      expect(parsed.errors).toEqual([]);
      expect(parsed.meta.delimiter).toBe(delimiter);
      expect(parsed.data).toEqual([
        {
          Id: 'abc',
          Name: 'Borgen; "The" Return',
          CommunityRating: rating,
          Genres: 'Drama|Politics',
          Overview: 'Line one\nLine two',
          PremiereDate: '2022-02-13',
          LockData: 'false',
          OriginalTitle: '',
        },
      ]);
    }
  });

  it('writes every registry column as a header, Id first', () => {
    const header = rowsToCsv([], COLUMNS, ',').slice(BOM.length).split('\r\n')[0];
    expect(header?.split(',')).toEqual(COLUMNS.map((c) => c.key));
    expect(header?.startsWith('Id,')).toBe(true);
  });
});

describe('csvFilename', () => {
  it('slugs the label and stamps local time', () => {
    expect(csvFilename('Shows › Æbleg Rød Café', new Date(2026, 11, 8, 14, 5))).toBe(
      'metadata-grid_shows-aebleg-roed-cafe_2026-12-08_1405.csv',
    );
    expect(csvFilename('', new Date(2026, 0, 1, 0, 0))).toBe('metadata-grid_items_2026-01-01_0000.csv');
  });
});
