import type { BaseItemDto } from '../jellyfin/types';
import { parseValue } from './values';

/**
 * The column registry: one list that the grid, CSV export and (later) CSV
 * import and the safe-save diff all read, so a column means the same thing
 * everywhere. ADR 0006.
 *
 * `key` is the Jellyfin `BaseItemDto` property name. It is also the CSV header,
 * so CSV files speak the API's vocabulary and match by name, not position.
 */
export type ValueKind = 'text' | 'longText' | 'date' | 'integer' | 'decimal' | 'list' | 'boolean';

export type CellValue = string | number | boolean | readonly string[] | null;

export type GridRow = { readonly Id: string } & Readonly<Record<string, CellValue>>;

export type ColumnDef = {
  readonly key: string;
  readonly title: string;
  readonly kind: ValueKind;
  /**
   * Whether the column is metadata a user may change (milestone 2). Context
   * columns (Id, Type, Series, Path…) never are.
   */
  readonly editable: boolean;
  /** Shown in the grid; Id is CSV-only. */
  readonly inGrid: boolean;
  readonly width?: number;
  read(item: BaseItemDto): CellValue;
  /**
   * Puts a (parsed, valid) value into an item about to be saved. Only on
   * editable columns. It writes the same DTO properties `read` reads.
   */
  write?(item: BaseItemDto, value: CellValue): void;
  /** Extra rule on top of the kind's parsing; returns a message when the value is not allowed. */
  validate?(value: CellValue): string | null;
  /** The server's lock name, for the nine fields that can be locked against metadata refreshes. */
  readonly lockField?: LockableField;
};

/** Fields the server can lock (`MetadataField`); only these nine exist. */
export type LockableField =
  | 'Cast'
  | 'Genres'
  | 'ProductionLocations'
  | 'Studios'
  | 'Tags'
  | 'Name'
  | 'Overview'
  | 'Runtime'
  | 'OfficialRating';

/** `2010-07-16T00:00:00.0000000Z` → `2010-07-16`. Takes the date as written, with no time-zone shift. */
export function isoDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? (match[1] ?? null) : null;
}

const text = (value: string | null | undefined): string | null => (value === undefined || value === '' ? null : value);
const asText = (value: CellValue): string | null => (typeof value === 'string' && value !== '' ? value : null);
const asNumber = (value: CellValue): number | null => (typeof value === 'number' ? value : null);
const asList = (value: CellValue): string[] => (Array.isArray(value) ? [...value] : []);
const between = (min: number, max: number) => (value: CellValue) =>
  typeof value === 'number' && (value < min || value > max) ? `must be between ${min} and ${max}` : null;
const num = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const list = (value: readonly string[] | null | undefined): readonly string[] => value ?? [];

function column(def: Omit<ColumnDef, 'inGrid' | 'editable'> & Partial<Pick<ColumnDef, 'inGrid' | 'editable'>>): ColumnDef {
  return { inGrid: true, editable: false, ...def };
}

export const COLUMNS: readonly ColumnDef[] = [
  column({ key: 'Id', title: 'Id', kind: 'text', inGrid: false, read: (i) => i.Id ?? null }),
  column({ key: 'Type', title: 'Type', kind: 'text', width: 90, read: (i) => i.Type ?? null }),
  column({
    key: 'Name',
    title: 'Name',
    kind: 'text',
    editable: true,
    width: 260,
    lockField: 'Name',
    read: (i) => text(i.Name),
    write: (i, v) => void (i.Name = asText(v)),
    validate: (v) => (v === null ? 'a name is required' : null),
  }),
  column({ key: 'SeriesName', title: 'Series', kind: 'text', width: 180, read: (i) => text(i.SeriesName) }),
  column({ key: 'ParentIndexNumber', title: 'Season', kind: 'integer', width: 80, read: (i) => num(i.ParentIndexNumber) }),
  column({ key: 'IndexNumber', title: 'No.', kind: 'integer', width: 70, read: (i) => num(i.IndexNumber) }),
  column({
    key: 'OriginalTitle',
    title: 'Original title',
    kind: 'text',
    editable: true,
    width: 200,
    read: (i) => text(i.OriginalTitle),
    write: (i, v) => void (i.OriginalTitle = asText(v)),
  }),
  column({
    key: 'ForcedSortName',
    title: 'Sort name',
    kind: 'text',
    editable: true,
    width: 160,
    read: (i) => text(i.ForcedSortName),
    write: (i, v) => void (i.ForcedSortName = asText(v)),
  }),
  column({
    key: 'PremiereDate',
    title: 'Premiere date',
    kind: 'date',
    editable: true,
    width: 120,
    read: (i) => isoDateOnly(i.PremiereDate),
    // Midnight UTC, the way the server stores dates read from NFO files and providers.
    write: (i, v) => void (i.PremiereDate = asText(v) === null ? null : `${asText(v)}T00:00:00.0000000Z`),
  }),
  column({
    key: 'ProductionYear',
    title: 'Year',
    kind: 'integer',
    editable: true,
    width: 75,
    read: (i) => num(i.ProductionYear),
    write: (i, v) => void (i.ProductionYear = asNumber(v)),
    validate: between(1800, 2200),
  }),
  column({
    key: 'OfficialRating',
    title: 'Rating',
    kind: 'text',
    editable: true,
    width: 90,
    lockField: 'OfficialRating',
    read: (i) => text(i.OfficialRating),
    write: (i, v) => void (i.OfficialRating = asText(v)),
  }),
  column({
    key: 'CustomRating',
    title: 'Custom rating',
    kind: 'text',
    editable: true,
    width: 110,
    read: (i) => text(i.CustomRating),
    write: (i, v) => void (i.CustomRating = asText(v)),
  }),
  column({
    key: 'CommunityRating',
    title: 'Community',
    kind: 'decimal',
    editable: true,
    width: 100,
    read: (i) => num(i.CommunityRating),
    write: (i, v) => void (i.CommunityRating = asNumber(v)),
    validate: between(0, 10),
  }),
  column({
    key: 'CriticRating',
    title: 'Critic',
    kind: 'decimal',
    editable: true,
    width: 80,
    read: (i) => num(i.CriticRating),
    write: (i, v) => void (i.CriticRating = asNumber(v)),
    validate: between(0, 100),
  }),
  column({
    key: 'Genres',
    title: 'Genres',
    kind: 'list',
    editable: true,
    width: 200,
    lockField: 'Genres',
    read: (i) => list(i.Genres),
    write: (i, v) => void (i.Genres = asList(v)),
  }),
  column({
    key: 'Tags',
    title: 'Tags',
    kind: 'list',
    editable: true,
    width: 200,
    lockField: 'Tags',
    read: (i) => list(i.Tags),
    write: (i, v) => void (i.Tags = asList(v)),
  }),
  column({
    key: 'Studios',
    title: 'Studios',
    kind: 'list',
    editable: true,
    width: 200,
    lockField: 'Studios',
    read: (i) => (i.Studios ?? []).map((s) => s.Name ?? '').filter((name) => name !== ''),
    // The server keeps only the names and finds or creates each studio itself.
    write: (i, v) => void (i.Studios = asList(v).map((Name) => ({ Name }))),
  }),
  column({
    key: 'Overview',
    title: 'Overview',
    kind: 'longText',
    editable: true,
    width: 320,
    lockField: 'Overview',
    read: (i) => text(i.Overview),
    write: (i, v) => void (i.Overview = asText(v)),
  }),
  column({
    key: 'PreferredMetadataLanguage',
    title: 'Language',
    kind: 'text',
    editable: true,
    width: 90,
    read: (i) => text(i.PreferredMetadataLanguage),
    write: (i, v) => void (i.PreferredMetadataLanguage = asText(v)),
  }),
  column({
    key: 'PreferredMetadataCountryCode',
    title: 'Country',
    kind: 'text',
    editable: true,
    width: 85,
    read: (i) => text(i.PreferredMetadataCountryCode),
    write: (i, v) => void (i.PreferredMetadataCountryCode = asText(v)),
  }),
  column({
    key: 'LockData',
    title: 'Locked',
    kind: 'boolean',
    editable: true,
    width: 80,
    // The whole-item lock: a metadata refresh skips the item entirely. On a folder the
    // server sets it on everything inside (ADR 0005), which the save dialog warns about.
    read: (i) => i.LockData ?? false,
    write: (i, v) => void (i.LockData = v === true),
    validate: (v) => (v === null ? 'must be yes or no' : null),
  }),
  column({ key: 'Path', title: 'Path', kind: 'text', width: 320, read: (i) => text(i.Path) }),
];

export function columnByKey(key: string): ColumnDef | undefined {
  return COLUMNS.find((c) => c.key === key);
}

export function toGridRow(item: BaseItemDto, columns: readonly ColumnDef[] = COLUMNS): GridRow {
  const row: Record<string, CellValue> = {};
  for (const c of columns) row[c.key] = c.read(item);
  return { ...row, Id: item.Id ?? '' };
}

/** How a cell reads as plain text in the grid (CSV has its own rules). */
export function displayValue(value: CellValue): string {
  if (value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

/** Case-insensitive "contains" over the displayed text, for header filters. */
export function matchesFilter(value: CellValue, needle: string): boolean {
  const n = needle.trim().toLowerCase();
  if (n === '') return true;
  return displayValue(value).toLowerCase().includes(n);
}

/** Parses a raw value for a column and applies its own rule. */
export function parseForColumn(column: ColumnDef, raw: unknown): { ok: true; value: CellValue } | { ok: false; error: string } {
  const parsed = parseValue(column.kind, raw);
  if (!parsed.ok) return { ok: false, error: `${column.title}: ${parsed.error}` };
  const problem = column.validate?.(parsed.value) ?? null;
  return problem === null ? parsed : { ok: false, error: `${column.title}: ${problem}` };
}

export const EDITABLE_COLUMNS: readonly ColumnDef[] = COLUMNS.filter((c) => c.editable);
