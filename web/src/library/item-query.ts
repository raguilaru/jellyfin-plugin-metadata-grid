import type { JellyfinClient, Query } from '../jellyfin/client';
import type { BaseItemDto, BaseItemKind, CollectionType } from '../jellyfin/types';

/**
 * Where in the library tree the grid is looking: a library (a user view) or a
 * folder inside it, such as a Series or a BoxSet.
 */
export type BrowseNode = {
  id: string;
  name: string;
  /** Set on a library (user view). */
  collectionType?: CollectionType | null;
  /** Set on a folder inside a library. */
  itemType?: BaseItemKind | null;
};

export type TypeChoice = {
  available: readonly BaseItemKind[];
  defaults: readonly BaseItemKind[];
};

const BY_COLLECTION: Partial<Record<CollectionType, TypeChoice>> = {
  movies: { available: ['Movie', 'BoxSet'], defaults: ['Movie'] },
  tvshows: { available: ['Series', 'Season', 'Episode'], defaults: ['Series'] },
  boxsets: { available: ['BoxSet'], defaults: ['BoxSet'] },
  music: { available: ['MusicArtist', 'MusicAlbum', 'Audio'], defaults: ['MusicAlbum'] },
  musicvideos: { available: ['MusicVideo'], defaults: ['MusicVideo'] },
  homevideos: { available: ['Video', 'Photo', 'PhotoAlbum'], defaults: ['Video'] },
  books: { available: ['Book', 'AudioBook'], defaults: ['Book'] },
  photos: { available: ['Photo', 'PhotoAlbum'], defaults: ['Photo'] },
};

const BY_FOLDER_TYPE: Partial<Record<BaseItemKind, TypeChoice>> = {
  Series: { available: ['Season', 'Episode'], defaults: ['Episode'] },
  Season: { available: ['Episode'], defaults: ['Episode'] },
  BoxSet: { available: ['Movie', 'Series'], defaults: ['Movie', 'Series'] },
  MusicArtist: { available: ['MusicAlbum', 'Audio'], defaults: ['MusicAlbum'] },
  MusicAlbum: { available: ['Audio'], defaults: ['Audio'] },
};

const FALLBACK: TypeChoice = {
  available: ['Movie', 'Series', 'Season', 'Episode', 'BoxSet', 'Video'],
  defaults: ['Movie', 'Series'],
};

/** Which item types make sense to list below a node, and which to tick first. */
export function itemTypesFor(node: BrowseNode): TypeChoice {
  if (node.itemType) return BY_FOLDER_TYPE[node.itemType] ?? FALLBACK;
  if (node.collectionType) return BY_COLLECTION[node.collectionType] ?? FALLBACK;
  return FALLBACK;
}

/**
 * `fields` the grid needs on top of what `/Items` returns by default. Several
 * DTO properties are only filled in when their field is asked for, and the
 * mapping is not one-to-one: `Settings` gates ForcedSortName, LockData,
 * LockedFields and the preferred metadata language/country.
 */
export const GRID_FIELDS = [
  'Settings',
  'OriginalTitle',
  'SortName',
  'Overview',
  'Genres',
  'Tags',
  'Studios',
  'CustomRating',
  'ProviderIds',
  'Path',
  'DateCreated',
] as const;

export function sortFor(types: readonly BaseItemKind[]): string[] {
  if (types.includes('Episode') || types.includes('Season')) {
    return ['SeriesSortName', 'ParentIndexNumber', 'IndexNumber', 'SortName'];
  }
  if (types.includes('Audio')) return ['AlbumArtist', 'Album', 'ParentIndexNumber', 'IndexNumber', 'SortName'];
  return ['SortName'];
}

export const PAGE_SIZE = 500;

export function buildItemsQuery(
  userId: string,
  parentId: string,
  types: readonly BaseItemKind[],
  startIndex: number,
  limit: number = PAGE_SIZE,
): Query {
  return {
    userId,
    parentId,
    recursive: true,
    includeItemTypes: types,
    fields: GRID_FIELDS,
    sortBy: sortFor(types),
    sortOrder: ['Ascending'],
    startIndex,
    limit,
    enableImages: false,
    enableUserData: false,
    enableTotalRecordCount: true,
  };
}

export type LoadProgress = { loaded: number; total: number };

/**
 * Loads every matching item, a page at a time. Stops early when `signal`
 * aborts, returning what it has.
 */
export async function loadAllItems(
  client: JellyfinClient,
  userId: string,
  parentId: string,
  types: readonly BaseItemKind[],
  onProgress?: (progress: LoadProgress) => void,
  signal?: AbortSignal,
): Promise<BaseItemDto[]> {
  const all: BaseItemDto[] = [];
  let total = Number.POSITIVE_INFINITY;
  while (all.length < total) {
    if (signal?.aborted) break;
    const page = await client.getItems(buildItemsQuery(userId, parentId, types, all.length));
    total = page.totalRecordCount;
    all.push(...page.items);
    onProgress?.({ loaded: all.length, total });
    if (page.items.length === 0) break;
  }
  return all;
}

/**
 * Whether the picker offers a folder to narrow down to. Only folders whose
 * contents the app knows how to list (a Series, a Season, a BoxSet, music):
 * a Movies library's children are its on-disk movie directories, which are
 * folders too but not worth browsing into.
 */
export function isBrowsableFolder(item: BaseItemDto): boolean {
  return item.IsFolder === true && item.Type !== undefined && BY_FOLDER_TYPE[item.Type] !== undefined;
}

/** Child folders of a node worth drilling into (Series → Seasons, …). */
export async function loadChildFolders(client: JellyfinClient, userId: string, parentId: string): Promise<BaseItemDto[]> {
  const page = await client.getItems({
    userId,
    parentId,
    isFolder: true,
    sortBy: ['SortName'],
    sortOrder: ['Ascending'],
    enableImages: false,
    enableUserData: false,
    enableTotalRecordCount: false,
  });
  return page.items.filter(isBrowsableFolder);
}
