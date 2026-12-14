import { EDITABLE_COLUMNS, type CellValue, type ColumnDef, type GridRow } from '../grid/columns';
import type { BaseItemDto } from '../jellyfin/types';
import { normalizeList, valuesEqual } from '../grid/values';
import type { CellChange } from './edit-store';

/**
 * Copying a folder's metadata to the items inside it (a series' genres to its
 * episodes, an album's studio to its tracks), as edits.
 */

/**
 * Fields worth copying: every editable one except the item's own names, and
 * Locked, which the server already copies down when a folder's lock changes.
 */
export const COPYABLE_COLUMNS: readonly ColumnDef[] = EDITABLE_COLUMNS.filter(
  (c) => !['Name', 'OriginalTitle', 'ForcedSortName', 'LockData'].includes(c.key),
);

/** For list fields: add the folder's values to each item's own, or make them the same. */
export type ListCopyMode = 'add' | 'replace';

/** Item types whose children the grid can find among loaded rows. */
export const CONTAINER_TYPES: ReadonlySet<string> = new Set(['Series', 'Season', 'MusicAlbum']);

/** The folders an item sits in, nearest first: its season, album or parent, then its series. */
export function ancestorIds(item: BaseItemDto): string[] {
  return [item.ParentId, item.SeasonId, item.AlbumId, item.SeriesId].filter(
    (id, i, all): id is string => typeof id === 'string' && id !== '' && all.indexOf(id) === i,
  );
}

const isEmpty = (value: CellValue | undefined): boolean => value === null || value === undefined || (Array.isArray(value) && value.length === 0);

export type CopyPlan = {
  changes: CellChange[];
  /** Fields left alone because a source folder has no value for them. */
  emptyFields: string[];
  /** Items that would change. */
  items: number;
};

/**
 * The edits that copy `keys` from each target's source folder. A field the
 * source has no value for is skipped rather than cleared on every child.
 * Targets without a source are left alone.
 */
export function planCopy(
  targets: readonly GridRow[],
  sourceOf: (target: GridRow) => GridRow | undefined,
  keys: readonly string[],
  listMode: ListCopyMode,
): CopyPlan {
  const columns = COPYABLE_COLUMNS.filter((c) => keys.includes(c.key));
  const changes: CellChange[] = [];
  const emptyFields = new Set<string>();
  const items = new Set<string>();
  for (const target of targets) {
    const source = sourceOf(target);
    if (!source || source.Id === target.Id) continue;
    for (const column of columns) {
      const value = source[column.key] ?? null;
      if (isEmpty(value)) {
        emptyFields.add(column.title);
        continue;
      }
      const current = target[column.key] ?? null;
      const next =
        column.kind === 'list' && listMode === 'add'
          ? normalizeList([...(Array.isArray(current) ? current : []), ...(value as readonly string[])])
          : value;
      if (valuesEqual(current, next)) continue;
      changes.push({ id: target.Id, key: column.key, value: next });
      items.add(target.Id);
    }
  }
  return { changes, emptyFields: [...emptyFields], items: items.size };
}

/**
 * The source of each target when copying from selected container rows: the
 * nearest selected folder the target sits in.
 */
export function nearestSelected(
  selected: ReadonlyMap<string, GridRow>,
  ancestors: ReadonlyMap<string, readonly string[]>,
): (target: GridRow) => GridRow | undefined {
  return (target) => {
    for (const id of ancestors.get(target.Id) ?? []) {
      const source = selected.get(id);
      if (source) return source;
    }
    return undefined;
  };
}
