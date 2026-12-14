import { columnByKey, type CellValue, type ColumnDef, type LockableField } from '../grid/columns';
import { valuesEqual } from '../grid/values';
import type { BaseItemDto } from '../jellyfin/types';

/**
 * The safe-save rules (ADR 0005) as pure functions: given an item exactly as
 * the server returned it moments ago and the edits for it, decide what to send.
 *
 * `POST /Items/{id}` replaces the whole item. Most fields are overwritten with
 * whatever the request holds, even when it holds nothing, so the body starts
 * as the fresh item itself. The fields below are different: the server only
 * touches them when the request carries them, and for some of them a
 * round-trip is lossy (People are rebuilt from name/role/type alone; Genres,
 * Studios and Tags are de-duplicated). They are left out unless edited.
 */
export const SET_ONLY_WHEN_SENT = [
  'People',
  'Genres',
  'Tags',
  'Studios',
  'ProductionLocations',
  'Taglines',
  'LockedFields',
  'ProviderIds',
  'AlbumArtists',
  'ArtistItems',
  'AirDays',
  'DateCreated',
  'SeriesName',
  'Height',
] as const satisfies readonly (keyof BaseItemDto)[];

/**
 * Fields the server computes for display and never reads on a save, so they
 * are never sent. Leaving them in is not harmless: Jellyfin 12.4 cannot read
 * its own Trickplay field back and fails the whole request with HTTP 500, for
 * every item that has trickplay images. Media sources and streams are most
 * of an item's size and are never read either.
 */
export const NEVER_SENT = [
  'Trickplay',
  'MediaSources',
  'MediaStreams',
  'Chapters',
  'ImageBlurHashes',
  'UserData',
] as const satisfies readonly (keyof BaseItemDto)[];

/** Edits for one item, with the values they were made against. */
export type ItemEdits = {
  readonly id: string;
  /** Value of each edited field when the grid loaded it. */
  readonly original: Readonly<Record<string, CellValue>>;
  /** The new value of each edited field. */
  readonly values: Readonly<Record<string, CellValue>>;
};

export type FieldConflict = { key: string; loaded: CellValue; now: CellValue; wanted: CellValue };

export type SavePlan =
  | { kind: 'conflict'; conflicts: FieldConflict[] }
  | { kind: 'unchanged' }
  | { kind: 'update'; body: BaseItemDto; changed: string[]; locked: LockableField[] };

export type SaveOptions = {
  /** Add each changed, lockable field to the item's LockedFields. */
  lockEditedFields: boolean;
};

function editableColumn(key: string): ColumnDef {
  const column = columnByKey(key);
  if (!column?.editable || !column.write) throw new Error(`Field ${key} cannot be saved`);
  return column;
}

/**
 * The request body for a save that changes `changes` and nothing else: the
 * fresh item minus the set-only-when-sent and never-sent fields, plus the
 * changed values.
 * With no changes this is the body of a no-op save, which must leave the item
 * identical (the integration test checks that against a real server).
 */
export function buildUpdateBody(
  fresh: BaseItemDto,
  changes: Readonly<Record<string, CellValue>>,
  lock: readonly LockableField[] = [],
): BaseItemDto {
  const body: Record<string, unknown> = structuredClone(fresh) as Record<string, unknown>;
  for (const field of [...SET_ONLY_WHEN_SENT, ...NEVER_SENT]) delete body[field];
  const item = body as BaseItemDto;
  for (const [key, value] of Object.entries(changes)) editableColumn(key).write!(item, value);
  if (lock.length > 0) {
    const current = (fresh.LockedFields ?? []) as string[];
    item.LockedFields = [...current, ...lock.filter((f) => !current.includes(f))] as BaseItemDto['LockedFields'];
  }
  return item;
}

/**
 * Decides what saving `edits` onto `fresh` means:
 * - `conflict` when a field was changed on the server since the grid loaded
 *   it (to something other than the edit): nothing is sent, so a save never
 *   overwrites newer data;
 * - `unchanged` when the server already holds every edited value;
 * - `update` otherwise, with the body to POST.
 */
export function planSave(fresh: BaseItemDto, edits: ItemEdits, options: SaveOptions): SavePlan {
  const conflicts: FieldConflict[] = [];
  const changes: Record<string, CellValue> = {};
  for (const [key, wanted] of Object.entries(edits.values)) {
    const column = editableColumn(key);
    const now = column.read(fresh);
    const loaded = edits.original[key] ?? null;
    if (valuesEqual(now, wanted)) continue;
    if (!valuesEqual(now, loaded)) {
      conflicts.push({ key, loaded, now, wanted });
      continue;
    }
    changes[key] = wanted;
  }
  if (conflicts.length > 0) return { kind: 'conflict', conflicts };
  const changed = Object.keys(changes);
  if (changed.length === 0) return { kind: 'unchanged' };

  const current = (fresh.LockedFields ?? []) as string[];
  const locked = options.lockEditedFields
    ? changed
        .map((key) => columnByKey(key)?.lockField)
        .filter((f): f is LockableField => f !== undefined && !current.includes(f))
    : [];
  return { kind: 'update', body: buildUpdateBody(fresh, changes, locked), changed, locked };
}

/** Item types whose save makes the server copy rating and tag changes down to their children. */
const CASCADING_TYPES = new Set(['Series', 'Season', 'MusicAlbum']);
const CASCADING_FIELDS = new Set(['OfficialRating', 'CustomRating', 'Tags']);

export type CascadeWarning = { id: string; type: string; fields: string[] };

/**
 * Edits the server will also apply to other items (ADR 0005): rating and tag
 * changes on a Series, Season or MusicAlbum go down to children that do not
 * lock them, and renaming a Series renames it on its seasons and episodes.
 */
export function cascadeWarnings(items: readonly { id: string; type: string | null; keys: readonly string[] }[]): CascadeWarning[] {
  const warnings: CascadeWarning[] = [];
  for (const item of items) {
    if (!item.type || !CASCADING_TYPES.has(item.type)) continue;
    const fields = item.keys.filter((k) => CASCADING_FIELDS.has(k) || (item.type === 'Series' && k === 'Name'));
    if (fields.length > 0) warnings.push({ id: item.id, type: item.type, fields });
  }
  return warnings;
}

/**
 * Item types that contain other items. Changing LockData on one makes the
 * server set the same lock on everything inside it, at any depth, including
 * a collection's movies (ADR 0005).
 */
const FOLDER_TYPES = new Set([
  'AggregateFolder',
  'BoxSet',
  'CollectionFolder',
  'Folder',
  'ManualPlaylistsFolder',
  'MusicAlbum',
  'MusicArtist',
  'PhotoAlbum',
  'Playlist',
  'PlaylistsFolder',
  'Season',
  'Series',
  'UserView',
]);

export type LockCascade = { id: string; type: string; locked: boolean };

/**
 * Folders whose Locked edit the server copies to everything inside them. The
 * save dialog shows them together, in one warning, before anything is saved.
 */
export function lockCascades(
  items: readonly { id: string; type: string | null; values: Readonly<Record<string, CellValue>> }[],
): LockCascade[] {
  return items
    .filter((i) => i.type !== null && FOLDER_TYPES.has(i.type) && 'LockData' in i.values)
    .map((i) => ({ id: i.id, type: i.type!, locked: i.values.LockData === true }));
}
