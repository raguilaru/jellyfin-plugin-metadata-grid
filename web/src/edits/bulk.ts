import type { GridRow } from '../grid/columns';
import { normalizeList } from '../grid/values';
import type { CellChange } from './edit-store';

export type BulkListField = 'Genres' | 'Tags' | 'Studios';
export type BulkMode = 'add' | 'remove';

/**
 * Adding or removing values of a multi-value field on many rows at once.
 * Matching is case-insensitive, as on the server; an added value that a row
 * already has (in any case) is not added again. Rows that would not change
 * produce no change.
 */
export function bulkListChanges(rows: readonly GridRow[], key: BulkListField, mode: BulkMode, values: readonly string[]): CellChange[] {
  const wanted = normalizeList(values);
  if (wanted.length === 0) return [];
  const folded = new Set(wanted.map((v) => v.toLocaleLowerCase()));
  const changes: CellChange[] = [];
  for (const row of rows) {
    const current = Array.isArray(row[key]) ? (row[key] as string[]) : [];
    let next: string[];
    if (mode === 'add') {
      const have = new Set(current.map((v) => v.toLocaleLowerCase()));
      next = [...current, ...wanted.filter((v) => !have.has(v.toLocaleLowerCase()))];
    } else {
      next = current.filter((v) => !folded.has(v.toLocaleLowerCase()));
    }
    if (next.length !== current.length) changes.push({ id: row.Id, key, value: next });
  }
  return changes;
}

/** Splits what a person typed in the bulk dialog: commas or pipes separate values. */
export function splitBulkInput(text: string): string[] {
  return normalizeList(text.split(/[,|]/));
}

/**
 * Uses the spelling a value already has in the library ("danish" rather than
 * a newly typed "Danish"), so one tag does not end up in two spellings.
 */
export function preferKnownSpelling(values: readonly string[], known: readonly string[]): string[] {
  const byFolded = new Map<string, string>();
  for (const k of known) if (!byFolded.has(k.toLocaleLowerCase())) byFolded.set(k.toLocaleLowerCase(), k);
  return values.map((v) => byFolded.get(v.toLocaleLowerCase()) ?? v);
}
