import Papa from 'papaparse';
import type { CellValue, ColumnDef, GridRow, ValueKind } from '../grid/columns';

/**
 * CSV as written by this app. ADR 0007.
 *
 * - UTF-8 with a BOM, CRLF line ends: what Excel opens without a wizard.
 * - The header row is the column keys (the API's property names).
 * - Comma-delimited files write decimals with a point (`7.8`); semicolon-
 *   delimited files, the Danish/European Excel convention, with a comma (`7,8`).
 * - Multi-value cells are joined with `|`. Dates are `YYYY-MM-DD`.
 * - An empty cell is an empty value here; on import it means "leave
 *   unchanged" (ADR 0007).
 * - Text that a spreadsheet would run as a formula gets a leading `'`, which
 *   import takes off again.
 */
export type CsvDelimiter = ',' | ';';

export const LIST_SEPARATOR = '|';
export const BOM = '﻿';

/** What makes Excel, Numbers or LibreOffice read a cell as a formula ("CSV injection"). */
const FORMULA_START = /^[=+\-@\t\r]/;
const FORMULA_GUARD = "'";

/** Metadata comes from the internet: text that would start a formula is written with a leading `'`. */
export function guardFormula(text: string): string {
  return FORMULA_START.test(text) ? `${FORMULA_GUARD}${text}` : text;
}

/** Undoes `guardFormula`, so an exported file imports back exactly. */
export function unguardFormula(text: string): string {
  return text.startsWith(FORMULA_GUARD) && FORMULA_START.test(text.slice(1)) ? text.slice(1) : text;
}

export function decimalSeparatorFor(delimiter: CsvDelimiter): '.' | ',' {
  return delimiter === ';' ? ',' : '.';
}

export function formatCell(value: CellValue, kind: ValueKind, decimalSeparator: '.' | ','): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return guardFormula(value.join(LIST_SEPARATOR));
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    const textValue = String(value);
    return kind === 'decimal' && decimalSeparator === ',' ? textValue.replace('.', ',') : textValue;
  }
  return guardFormula(String(value));
}

export function rowsToCsv(rows: readonly GridRow[], columns: readonly ColumnDef[], delimiter: CsvDelimiter): string {
  const separator = decimalSeparatorFor(delimiter);
  const data = rows.map((row) => columns.map((c) => formatCell(row[c.key] ?? null, c.kind, separator)));
  const body = Papa.unparse(
    { fields: columns.map((c) => c.key), data },
    { delimiter, newline: '\r\n', quotes: false, header: true },
  );
  return `${BOM}${body}\r\n`;
}

/** `metadata-grid_movies_2026-12-08_1430.csv` */
export function csvFilename(label: string, now: Date): string {
  const slug =
    label
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'oe')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'items';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `metadata-grid_${slug}_${stamp}.csv`;
}
