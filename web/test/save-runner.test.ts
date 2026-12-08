import { describe, expect, it } from 'vitest';
import { EditStore } from '../src/edits/edit-store';
import { toGridRow } from '../src/grid/columns';
import { JellyfinHttpError, type JellyfinClient } from '../src/jellyfin/client';
import type { BaseItemDto } from '../src/jellyfin/types';
import { saveLogToCsv } from '../src/save/log-csv';
import { runSave, saveOrder, summarize } from '../src/save/save-runner';

function item(id: string, extra: Partial<BaseItemDto> = {}): BaseItemDto {
  return { Id: id, Type: 'Movie', Name: `Movie ${id}`, Genres: ['Drama'], ProviderIds: { Imdb: `tt${id}` }, ...extra };
}

function fakeServer(items: BaseItemDto[], failOn: Record<string, number> = {}) {
  const server = new Map(items.map((i) => [i.Id!, structuredClone(i)]));
  const posts: { id: string; body: BaseItemDto }[] = [];
  const order: string[] = [];
  const client = {
    async getItem(_userId: string, id: string) {
      order.push(`get ${id}`);
      if (failOn[id]) throw new JellyfinHttpError(failOn[id]!, 'GET', `/Items/${id}`);
      return structuredClone(server.get(id)!);
    },
    async updateItem(id: string, body: BaseItemDto) {
      order.push(`post ${id}`);
      posts.push({ id, body });
      server.set(id, { ...server.get(id), ...body });
    },
  } as unknown as JellyfinClient;
  return { client, server, posts, order };
}

function backupSink(order?: string[]) {
  const items: BaseItemDto[] = [];
  return { items, put: async (i: BaseItemDto) => void (items.push(i), order?.push(`backup ${i.Id}`)) };
}

describe('runSave', () => {
  it('backs up each item before writing it, writes only the edited fields and clears the saved edits', async () => {
    const loaded = [item('1'), item('2')];
    const { client, posts, order } = fakeServer(loaded);
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply([{ id: '1', key: 'Genres', value: ['Horror'] }]);
    const backup = backupSink(order);
    const log = await runSave({ client, userId: 'u', store, items: store.itemEdits(), lockEditedFields: true, backup, concurrency: 1 });

    expect(order).toEqual(['get 1', 'backup 1', 'post 1']);
    expect(backup.items.map((i) => i.Id)).toEqual(['1']);
    expect(posts[0]!.body.Genres).toEqual(['Horror']);
    expect(posts[0]!.body.LockedFields).toEqual(['Genres']);
    expect(posts[0]!.body).not.toHaveProperty('ProviderIds');
    expect(log.map((e) => e.status)).toEqual(['saved']);
    expect(store.editedCellCount).toBe(0);
    expect(store.original('1')?.Genres).toEqual(['Horror']);
  });

  it('skips and reports an item changed on the server meanwhile, keeping the edit pending', async () => {
    const loaded = [item('1')];
    const { client, server, posts } = fakeServer(loaded);
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply([{ id: '1', key: 'Name', value: 'Mine' }]);
    server.get('1')!.Name = 'Theirs';
    const log = await runSave({ client, userId: 'u', store, items: store.itemEdits(), lockEditedFields: false, backup: backupSink() });

    expect(posts).toEqual([]);
    expect(log[0]).toMatchObject({ status: 'conflict', fields: ['Name'] });
    expect(log[0]!.message).toContain('“Theirs”');
    expect(store.itemEdits()).toEqual([{ id: '1', original: { Name: 'Theirs' }, values: { Name: 'Mine' } }]);
  });

  it('marks an item whose server value already matches as unchanged without writing', async () => {
    const loaded = [item('1')];
    const { client, server, posts } = fakeServer(loaded);
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply([{ id: '1', key: 'Name', value: 'Same' }]);
    server.get('1')!.Name = 'Same';
    const log = await runSave({ client, userId: 'u', store, items: store.itemEdits(), lockEditedFields: false, backup: backupSink() });
    expect(posts).toEqual([]);
    expect(log[0]!.status).toBe('unchanged');
    expect(store.editedCellCount).toBe(0);
  });

  it('reports failures per item and carries on', async () => {
    const loaded = [item('1'), item('2')];
    const { client } = fakeServer(loaded, { '1': 403 });
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply([
      { id: '1', key: 'Name', value: 'A' },
      { id: '2', key: 'Name', value: 'B' },
    ]);
    const log = await runSave({ client, userId: 'u', store, items: store.itemEdits(), lockEditedFields: false, backup: backupSink() });
    expect(summarize(log)).toMatchObject({ saved: 1, failed: 1 });
    expect(log.find((e) => e.id === '1')!.message).toContain('administrator');
    expect(store.isEdited('1', 'Name')).toBe(true);
    expect(store.isEdited('2', 'Name')).toBe(false);
  });

  it('does not write when the backup cannot be taken', async () => {
    const loaded = [item('1')];
    const { client, posts } = fakeServer(loaded);
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply([{ id: '1', key: 'Name', value: 'A' }]);
    const failing = { put: async () => Promise.reject(new Error('disk full')) };
    const log = await runSave({ client, userId: 'u', store, items: store.itemEdits(), lockEditedFields: false, backup: failing });
    expect(posts).toEqual([]);
    expect(log[0]).toMatchObject({ status: 'failed', message: 'disk full' });
  });

  it('stops starting items once cancelled', async () => {
    const loaded = [item('1'), item('2'), item('3')];
    const { client, posts } = fakeServer(loaded);
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply(loaded.map((i) => ({ id: i.Id!, key: 'Name', value: `New ${i.Id}` })));
    const controller = new AbortController();
    const log = await runSave({
      client,
      userId: 'u',
      store,
      items: store.itemEdits(),
      lockEditedFields: false,
      backup: backupSink(),
      concurrency: 1,
      signal: controller.signal,
      onEntry: () => controller.abort(),
    });
    expect(posts.map((p) => p.id)).toEqual(['1']);
    expect(summarize(log)).toMatchObject({ saved: 1, cancelled: 2 });
    expect(store.editedItemCount).toBe(2);
  });
});

describe('save order', () => {
  it('saves containers after every other item, one at a time, seasons before series', async () => {
    const loaded = [
      item('series', { Type: 'Series' }),
      item('e1', { Type: 'Episode' }),
      item('season', { Type: 'Season' }),
      item('e2', { Type: 'Episode' }),
    ];
    const { client, order } = fakeServer(loaded);
    let inFlight = 0;
    let maxInFlightAfterLeaves = 0;
    const slow = {
      ...client,
      async updateItem(id: string, body: BaseItemDto) {
        inFlight++;
        if (id === 'season' || id === 'series') maxInFlightAfterLeaves = Math.max(maxInFlightAfterLeaves, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        await client.updateItem(id, body);
        inFlight--;
      },
    } as JellyfinClient;
    const store = new EditStore(loaded.map((i) => toGridRow(i)));
    store.apply(loaded.map((i) => ({ id: i.Id!, key: 'Name', value: `New ${i.Id}` })));
    await runSave({ client: slow, userId: 'u', store, items: store.itemEdits(), lockEditedFields: false, backup: backupSink(), concurrency: 2 });
    const posts = order.filter((o) => o.startsWith('post')).map((o) => o.slice(5));
    expect(posts.slice(0, 2).sort()).toEqual(['e1', 'e2']);
    expect(posts.slice(2)).toEqual(['season', 'series']);
    expect(maxInFlightAfterLeaves).toBe(1);
  });

  it('treats unknown types as leaves', () => {
    const edits = (id: string) => ({ id, original: {}, values: {} });
    const types: Record<string, string> = { a: 'Movie', b: 'BoxSet', c: 'MusicAlbum', d: 'Audio' };
    const { parallel, sequential } = saveOrder([edits('a'), edits('b'), edits('c'), edits('d')], (id) => types[id]);
    expect(parallel.map((e) => e.id)).toEqual(['a', 'd']);
    expect(sequential.map((e) => e.id)).toEqual(['c', 'b']);
  });
});

describe('saveLogToCsv', () => {
  it('writes one row per item with a BOM', () => {
    const csv = saveLogToCsv(
      [{ id: '1', name: 'A; B', status: 'saved', fields: ['Name', 'Tags'], message: 'Saved Name.', at: '2026-12-08T10:00:00.000Z' }],
      ';',
    );
    expect(csv.startsWith('﻿Time;Item;Id;Status;Fields;Message\r\n')).toBe(true);
    expect(csv).toContain('"A; B";1;saved;Name|Tags;Saved Name.');
  });
});
