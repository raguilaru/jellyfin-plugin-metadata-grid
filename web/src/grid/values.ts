import type { CellValue, ValueKind } from './columns';

/**
 * Turning what a person typed, pasted or put in a CSV cell into a field value,
 * and comparing values. One set of rules for the grid editors, range paste,
 * fill and (milestone 3) CSV import.
 */
export type ParseResult = { ok: true; value: CellValue } | { ok: false; error: string };

/** Separators accepted inside a multi-value cell. CSV and the clipboard write `|`. */
export const LIST_INPUT_SEPARATOR = /\s*\|\s*/;

function ok(value: CellValue): ParseResult {
  return { ok: true, value };
}
function fail(error: string): ParseResult {
  return { ok: false, error };
}

/** Trims, drops empties and removes case-insensitive duplicates, keeping the first spelling. */
export function normalizeList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    const folded = value.toLocaleLowerCase();
    if (value === '' || seen.has(folded)) continue;
    seen.add(folded);
    out.push(value);
  }
  return out;
}

function isValidDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Parses a raw value for a column kind. Accepts what the grid's own editors
 * produce (numbers, arrays, booleans) as well as text from paste or CSV.
 */
export function parseValue(kind: ValueKind, raw: unknown): ParseResult {
  if (raw === undefined || raw === null) return ok(kind === 'list' ? [] : null);

  switch (kind) {
    case 'list': {
      if (Array.isArray(raw)) return ok(normalizeList(raw.map(String)));
      const text = String(raw);
      return ok(normalizeList(text.split(LIST_INPUT_SEPARATOR)));
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return ok(raw);
      const text = String(raw).trim().toLowerCase();
      if (text === '') return ok(null);
      if (['true', 'yes', '1'].includes(text)) return ok(true);
      if (['false', 'no', '0'].includes(text)) return ok(false);
      return fail(`"${String(raw)}" is not yes or no`);
    }
    case 'integer': {
      if (typeof raw === 'number') return Number.isInteger(raw) ? ok(raw) : fail(`${raw} is not a whole number`);
      const text = String(raw).trim();
      if (text === '') return ok(null);
      if (!/^-?\d+$/.test(text)) return fail(`"${text}" is not a whole number`);
      return ok(Number(text));
    }
    case 'decimal': {
      if (typeof raw === 'number') return Number.isFinite(raw) ? ok(raw) : fail('not a number');
      const text = String(raw).trim();
      if (text === '') return ok(null);
      // Both 7.8 and 7,8 (ADR 0007); no thousands separators in ratings.
      if (!/^-?\d+([.,]\d+)?$/.test(text)) return fail(`"${text}" is not a number`);
      return ok(Number(text.replace(',', '.')));
    }
    case 'date': {
      const text = String(raw).trim();
      if (text === '') return ok(null);
      const dateOnly = text.length > 10 && /^\d{4}-\d{2}-\d{2}T/.test(text) ? text.slice(0, 10) : text;
      return isValidDate(dateOnly) ? ok(dateOnly) : fail(`"${text}" is not a date (YYYY-MM-DD)`);
    }
    case 'text':
    case 'longText': {
      const text = String(raw).trim();
      return ok(text === '' ? null : text);
    }
  }
}

/** Equality of two field values; lists compare element by element, in order. */
export function valuesEqual(a: CellValue | undefined, b: CellValue | undefined): boolean {
  const x = a === undefined ? null : a;
  const y = b === undefined ? null : b;
  if (Array.isArray(x) || Array.isArray(y)) {
    const xs = Array.isArray(x) ? x : [];
    const ys = Array.isArray(y) ? y : [];
    return xs.length === ys.length && xs.every((v, i) => v === ys[i]);
  }
  return x === y;
}
