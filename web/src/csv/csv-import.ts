import Papa from 'papaparse';
import { COLUMNS, parseForColumn, type CellValue, type ColumnDef, type GridRow } from '../grid/columns';
import { valuesEqual } from '../grid/values';
import { BOM, unguardFormula } from './csv-format';

/**
 * CSV import (ADR 0007): turns a file into edits on loaded items. Nothing here
 * touches the server; the plan is shown as a dry run, and applying it makes
 * pending edits that are saved like any other.
 *
 * - Rows are matched by `Id`, columns by header (the field's key, or the title
 *   the grid shows). Unknown and read-only columns are ignored.
 * - An empty cell leaves the field unchanged; `<clear>` empties it. With
 *   `emptyMeansClear` (opt-in in the dialog) an empty cell empties the field
 *   too, except in fields that cannot be empty (Name, Locked).
 * - Values follow the grid's rules: `|` between list values, `YYYY-MM-DD`
 *   dates, `7.8` or `7,8` decimals.
 */
export const CLEAR_TOKEN = '<clear>';

export type CsvTable = { headers: string[]; rows: string[][]; problems: ImportProblem[] };

export type ImportChange = { id: string; key: string; before: CellValue; after: CellValue };

/** `row` is the spreadsheet row number: the header is row 1. */
export type ImportProblem = { row: number; id: string | null; key: string | null; message: string };

export type ImportColumn = { key: string; title: string; changes: number };

export type ImportPlan = {
  rowsRead: number;
  /** Rows whose item is loaded in the grid. */
  matched: number;
  /** Rows whose Id is not among the loaded items. */
  notLoaded: { row: number; id: string }[];
  problems: ImportProblem[];
  /** Editable columns found in the file, in file order. */
  columns: ImportColumn[];
  /** Columns of the grid that cannot be edited (Type, Series, Path…). */
  readOnlyColumns: string[];
  /** Headers that match no field. */
  unknownColumns: string[];
  changes: ImportChange[];
  /** Empty cells of matched rows in imported columns that were left unchanged. */
  emptyCells: number;
};

export type ImportOptions = {
  /** Treat an empty cell like `<clear>`. Off by default: an exported file then re-imports as a no-op (ADR 0007). */
  emptyMeansClear?: boolean;
};

export type ImportResult = { ok: true; plan: ImportPlan } | { ok: false; error: string };

/** Reads CSV text: comma, semicolon or tab delimited, with or without a BOM. */
export function readCsv(text: string): CsvTable {
  const clean = text.startsWith(BOM) ? text.slice(1) : text;
  // `|` separates list values, so it must never be taken for the delimiter.
  const result = Papa.parse<string[]>(clean, { delimitersToGuess: [',', ';', '\t'], skipEmptyLines: 'greedy' });
  const problems = result.errors
    .filter((e) => e.code !== 'UndetectableDelimiter')
    .map((e) => ({ row: (e.row ?? 0) + 1, id: null, key: null, message: `The file could not be read cleanly here: ${e.message}` }));
  const [headers = [], ...rows] = result.data;
  return { headers: headers.map((h) => h.trim()), rows, problems };
}

const BY_HEADER = new Map<string, ColumnDef>();
for (const c of COLUMNS) {
  BY_HEADER.set(c.title.toLowerCase(), c);
  BY_HEADER.set(c.key.toLowerCase(), c);
}

/** Ids as the server writes them: 32 lower-case hex digits; a dashed GUID is accepted too. */
export function normalizeId(text: string): string {
  return text.trim().toLowerCase().replace(/-/g, '');
}

/**
 * Compares a file with the loaded items. `rows` are the rows as the grid
 * shows them (pending edits included), so a change is a difference from what
 * the person sees.
 */
export function planImport(table: CsvTable, rows: ReadonlyMap<string, GridRow>, options: ImportOptions = {}): ImportResult {
  if (table.headers.length === 0) return { ok: false, error: 'The file is empty.' };
  const idIndex = table.headers.findIndex((h) => BY_HEADER.get(h.toLowerCase())?.key === 'Id');
  if (idIndex < 0) {
    return { ok: false, error: 'The file has no Id column. Export from Metadata Grid to get one; it tells the app which item each row is.' };
  }

  const fields: { index: number; column: ColumnDef }[] = [];
  const readOnlyColumns: string[] = [];
  const unknownColumns: string[] = [];
  table.headers.forEach((header, index) => {
    if (index === idIndex || header === '') return;
    const column = BY_HEADER.get(header.toLowerCase());
    if (!column) unknownColumns.push(header);
    else if (!column.editable || !column.write) readOnlyColumns.push(header);
    else if (fields.some((f) => f.column.key === column.key)) unknownColumns.push(`${header} (repeated)`);
    else fields.push({ index, column });
  });

  const problems = [...table.problems];
  const notLoaded: ImportPlan['notLoaded'] = [];
  const changes: ImportChange[] = [];
  const firstRowOf = new Map<string, number>();
  let matched = 0;
  let emptyCells = 0;
  // Fields that refuse an empty value (Name, Locked): an empty cell leaves them unchanged even when it means clear.
  const canBeEmpty = new Map(fields.map(({ column }) => [column.key, parseForColumn(column, null).ok]));

  table.rows.forEach((cells, i) => {
    const row = i + 2;
    const id = normalizeId(cells[idIndex] ?? '');
    if (id === '') {
      if (cells.some((c) => c.trim() !== '')) problems.push({ row, id: null, key: null, message: 'No Id, so the row is skipped.' });
      return;
    }
    const first = firstRowOf.get(id);
    if (first !== undefined) {
      problems.push({ row, id, key: null, message: `Same Id as row ${first}; only row ${first} is used.` });
      return;
    }
    firstRowOf.set(id, row);
    const loaded = rows.get(id);
    if (!loaded) {
      notLoaded.push({ row, id });
      return;
    }
    matched++;
    for (const { index, column } of fields) {
      const raw = cells[index] ?? '';
      if (raw.trim() === '' && !(options.emptyMeansClear && canBeEmpty.get(column.key))) {
        emptyCells++;
        continue;
      }
      const input = raw.trim() === '' || raw.trim().toLowerCase() === CLEAR_TOKEN ? null : unguardFormula(raw);
      const parsed = parseForColumn(column, input);
      if (!parsed.ok) {
        problems.push({ row, id, key: column.key, message: parsed.error });
        continue;
      }
      const before = loaded[column.key] ?? null;
      if (!valuesEqual(before, parsed.value)) changes.push({ id, key: column.key, before, after: parsed.value });
    }
  });

  const columns = fields.map(({ column }) => ({
    key: column.key,
    title: column.title,
    changes: changes.filter((c) => c.key === column.key).length,
  }));
  return {
    ok: true,
    plan: { rowsRead: table.rows.length, matched, notLoaded, problems, columns, readOnlyColumns, unknownColumns, changes, emptyCells },
  };
}
