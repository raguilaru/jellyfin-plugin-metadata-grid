import type { BaseItemDto } from '../jellyfin/types';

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
};

/** `2010-07-16T00:00:00.0000000Z` → `2010-07-16`. Takes the date as written, with no time-zone shift. */
export function isoDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? (match[1] ?? null) : null;
}

const text = (value: string | null | undefined): string | null => (value === undefined || value === '' ? null : value);
const num = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const list = (value: readonly string[] | null | undefined): readonly string[] => value ?? [];

function column(def: Omit<ColumnDef, 'inGrid' | 'editable'> & Partial<Pick<ColumnDef, 'inGrid' | 'editable'>>): ColumnDef {
  return { inGrid: true, editable: false, ...def };
}

export const COLUMNS: readonly ColumnDef[] = [
  column({ key: 'Id', title: 'Id', kind: 'text', inGrid: false, read: (i) => i.Id ?? null }),
  column({ key: 'Type', title: 'Type', kind: 'text', width: 90, read: (i) => i.Type ?? null }),
  column({ key: 'Name', title: 'Name', kind: 'text', editable: true, width: 260, read: (i) => text(i.Name) }),
  column({ key: 'SeriesName', title: 'Series', kind: 'text', width: 180, read: (i) => text(i.SeriesName) }),
  column({ key: 'ParentIndexNumber', title: 'Season', kind: 'integer', width: 80, read: (i) => num(i.ParentIndexNumber) }),
  column({ key: 'IndexNumber', title: 'No.', kind: 'integer', width: 70, read: (i) => num(i.IndexNumber) }),
  column({ key: 'OriginalTitle', title: 'Original title', kind: 'text', editable: true, width: 200, read: (i) => text(i.OriginalTitle) }),
  column({ key: 'ForcedSortName', title: 'Sort name', kind: 'text', editable: true, width: 160, read: (i) => text(i.ForcedSortName) }),
  column({ key: 'PremiereDate', title: 'Premiere date', kind: 'date', editable: true, width: 120, read: (i) => isoDateOnly(i.PremiereDate) }),
  column({ key: 'ProductionYear', title: 'Year', kind: 'integer', editable: true, width: 75, read: (i) => num(i.ProductionYear) }),
  column({ key: 'OfficialRating', title: 'Rating', kind: 'text', editable: true, width: 90, read: (i) => text(i.OfficialRating) }),
  column({ key: 'CustomRating', title: 'Custom rating', kind: 'text', editable: true, width: 110, read: (i) => text(i.CustomRating) }),
  column({ key: 'CommunityRating', title: 'Community', kind: 'decimal', editable: true, width: 100, read: (i) => num(i.CommunityRating) }),
  column({ key: 'CriticRating', title: 'Critic', kind: 'decimal', editable: true, width: 80, read: (i) => num(i.CriticRating) }),
  column({ key: 'Genres', title: 'Genres', kind: 'list', editable: true, width: 200, read: (i) => list(i.Genres) }),
  column({ key: 'Tags', title: 'Tags', kind: 'list', editable: true, width: 200, read: (i) => list(i.Tags) }),
  column({
    key: 'Studios',
    title: 'Studios',
    kind: 'list',
    editable: true,
    width: 200,
    read: (i) => (i.Studios ?? []).map((s) => s.Name ?? '').filter((name) => name !== ''),
  }),
  column({ key: 'Overview', title: 'Overview', kind: 'longText', editable: true, width: 320, read: (i) => text(i.Overview) }),
  column({ key: 'PreferredMetadataLanguage', title: 'Language', kind: 'text', editable: true, width: 90, read: (i) => text(i.PreferredMetadataLanguage) }),
  column({ key: 'PreferredMetadataCountryCode', title: 'Country', kind: 'text', editable: true, width: 85, read: (i) => text(i.PreferredMetadataCountryCode) }),
  column({ key: 'LockData', title: 'Locked', kind: 'boolean', width: 80, read: (i) => i.LockData ?? false }),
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
  if (typeof value === 'boolean') return value ? 'Yes' : '';
  return String(value);
}

/** Case-insensitive "contains" over the displayed text, for header filters. */
export function matchesFilter(value: CellValue, needle: string): boolean {
  const n = needle.trim().toLowerCase();
  if (n === '') return true;
  return displayValue(value).toLowerCase().includes(n);
}
