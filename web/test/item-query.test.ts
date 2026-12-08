import { describe, expect, it, vi } from 'vitest';
import type { JellyfinClient } from '../src/jellyfin/client';
import { buildItemsQuery, isBrowsableFolder, itemTypesFor, loadAllItems, loadChildFolders, sortFor } from '../src/library/item-query';

describe('itemTypesFor', () => {
  it('lists Series by default in a TV library, with seasons and episodes available', () => {
    expect(itemTypesFor({ id: 'x', name: 'Shows', collectionType: 'tvshows' })).toEqual({
      available: ['Series', 'Season', 'Episode'],
      defaults: ['Series'],
    });
  });

  it('lists episodes inside a series folder', () => {
    expect(itemTypesFor({ id: 'x', name: 'Andor', itemType: 'Series' }).defaults).toEqual(['Episode']);
  });

  it('falls back to common video types for unknown libraries', () => {
    expect(itemTypesFor({ id: 'x', name: 'Youtube', collectionType: 'unknown' }).defaults).toEqual(['Movie', 'Series']);
  });
});

describe('buildItemsQuery', () => {
  it('asks recursively for the fields the grid needs, without images or user data', () => {
    const query = buildItemsQuery('u', 'p', ['Episode'], 500);
    expect(query).toMatchObject({
      userId: 'u',
      parentId: 'p',
      recursive: true,
      includeItemTypes: ['Episode'],
      startIndex: 500,
      limit: 500,
      enableImages: false,
      enableUserData: false,
    });
    expect(query.fields).toContain('Settings');
    expect(query.sortBy).toEqual(sortFor(['Episode']));
  });
});

describe('loadAllItems', () => {
  it('pages until the total is reached and reports progress', async () => {
    const total = 1203;
    const getItems = vi.fn(async (query: Record<string, unknown>) => {
      const start = query.startIndex as number;
      const count = Math.min(query.limit as number, total - start);
      return { items: Array.from({ length: count }, (_, i) => ({ Id: String(start + i) })), totalRecordCount: total };
    });
    const client = { getItems } as unknown as JellyfinClient;
    const progress: number[] = [];

    const items = await loadAllItems(client, 'u', 'p', ['Movie'], (p) => progress.push(p.loaded));

    expect(items).toHaveLength(total);
    expect(getItems).toHaveBeenCalledTimes(3);
    expect(progress).toEqual([500, 1000, 1203]);
  });

  it('stops when the server returns an empty page early', async () => {
    const getItems = vi.fn(async () => ({ items: [], totalRecordCount: 10 }));
    const items = await loadAllItems({ getItems } as unknown as JellyfinClient, 'u', 'p', ['Movie']);
    expect(items).toEqual([]);
    expect(getItems).toHaveBeenCalledTimes(1);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    const getItems = vi.fn(async () => {
      controller.abort();
      return { items: [{ Id: '1' }], totalRecordCount: 10_000 };
    });
    const items = await loadAllItems({ getItems } as unknown as JellyfinClient, 'u', 'p', ['Movie'], undefined, controller.signal);
    expect(items).toHaveLength(1);
    expect(getItems).toHaveBeenCalledTimes(1);
  });
});

describe('folders offered for drilling down', () => {
  it('offers series, seasons and collections but not plain on-disk folders or movies', () => {
    expect(isBrowsableFolder({ IsFolder: true, Type: 'Series' })).toBe(true);
    expect(isBrowsableFolder({ IsFolder: true, Type: 'Season' })).toBe(true);
    expect(isBrowsableFolder({ IsFolder: true, Type: 'BoxSet' })).toBe(true);
    expect(isBrowsableFolder({ IsFolder: true, Type: 'Folder' })).toBe(false);
    expect(isBrowsableFolder({ IsFolder: false, Type: 'Movie' })).toBe(false);
  });

  it('filters what the server returns', async () => {
    const getItems = vi.fn(async () => ({
      items: [
        { Id: 'f', IsFolder: true, Type: 'Folder' as const },
        { Id: 's', IsFolder: true, Type: 'Series' as const },
      ],
      totalRecordCount: 2,
    }));
    const folders = await loadChildFolders({ getItems } as unknown as JellyfinClient, 'u', 'p');
    expect(folders.map((f) => f.Id)).toEqual(['s']);
  });
});
