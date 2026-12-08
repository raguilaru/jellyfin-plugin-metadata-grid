import { beforeAll, describe, expect, it } from 'vitest';
import { columnByKey } from '../src/grid/columns';
import type { BaseItemDto } from '../src/jellyfin/types';
import { buildUpdateBody, planSave, type ItemEdits } from '../src/save/safe-save';
import { comparable, connectToTestServer, itemNamed, itemsOfType, type TestServer } from './server';

let server: TestServer;

beforeAll(async () => {
  server = await connectToTestServer();
});

async function save(item: BaseItemDto, values: Record<string, unknown>, lockEditedFields = false): Promise<void> {
  const original = Object.fromEntries(Object.keys(values).map((key) => [key, columnByKey(key)!.read(item)]));
  const edits = { id: item.Id!, original, values } as ItemEdits;
  const plan = planSave(item, edits, { lockEditedFields });
  if (plan.kind !== 'update') throw new Error(`expected an update, got ${plan.kind}`);
  await server.client.updateItem(item.Id!, plan.body);
}

describe('saving an item with no changes (ADR 0005 key test)', () => {
  it.each(['Movie', 'Series', 'Season', 'Episode', 'BoxSet'])('leaves every %s identical', async (type) => {
    const items = await itemsOfType(server, type);
    expect(items.length).toBeGreaterThan(0);
    for (const listed of items) {
      const before = await server.client.getItem(server.userId, listed.Id!);
      await server.client.updateItem(before.Id!, buildUpdateBody(before, {}));
      const after = await server.client.getItem(server.userId, listed.Id!);
      expect(comparable(after), `${type} ${before.Name}`).toEqual(comparable(before));
    }
  });
});

describe('saving an item the server has trickplay images for', () => {
  it('succeeds, although the server cannot read its own Trickplay field back', async () => {
    const [listed] = await itemsOfType(server, 'Episode');
    const before = await server.client.getItem(server.userId, listed!.Id!);
    // The test server has no trickplay images (they need real video), so add
    // what Jellyfin 12.4 returns for an episode that has them.
    const fresh = {
      ...before,
      Trickplay: { [before.Id!]: { '320': { Bandwidth: 6704, Height: 132, Interval: 10000, ThumbnailCount: 441, TileHeight: 10, TileWidth: 10, Width: 320 } } },
    } as BaseItemDto;
    try {
      await save(fresh, { Name: 'Renamed by the integration test' });
      const after = await server.client.getItem(server.userId, before.Id!);
      expect(after.Name).toBe('Renamed by the integration test');
    } finally {
      const now = await server.client.getItem(server.userId, before.Id!);
      if (now.Name !== before.Name) await save(now, { Name: before.Name });
    }
  });
});

describe('saving edits', () => {
  it('changes the edited fields and nothing else', async () => {
    const before = await itemNamed(server, 'Movie', 'Test Movie');
    try {
      await save(before, { Overview: 'Edited by the integration test.', Genres: ['Drama'], CommunityRating: 6.5 });
      const after = await server.client.getItem(server.userId, before.Id!);
      expect(after.Overview).toBe('Edited by the integration test.');
      expect(after.Genres).toEqual(['Drama']);
      expect(after.CommunityRating).toBeCloseTo(6.5);
      const { Overview: _o, Genres: _g, GenreItems: _gi, CommunityRating: _c, ...restAfter } = comparable(after);
      const { Overview: _o2, Genres: _g2, GenreItems: _gi2, CommunityRating: _c2, ...restBefore } = comparable(before);
      expect(restAfter).toEqual(restBefore);
    } finally {
      const now = await server.client.getItem(server.userId, before.Id!);
      await save(now, { Overview: before.Overview, Genres: before.Genres, CommunityRating: before.CommunityRating });
    }
  });

  it('keeps provider ids, people, studios, tags and locks when a list field is edited', async () => {
    const before = await itemNamed(server, 'Movie', 'Test Movie');
    try {
      await save(before, { Tags: ['favourite', 'rewatch', 'added'] });
      const after = await server.client.getItem(server.userId, before.Id!);
      expect(after.Tags).toEqual(['favourite', 'rewatch', 'added']);
      expect(after.ProviderIds).toEqual(before.ProviderIds);
      expect(after.People).toEqual(before.People);
      expect(after.Studios).toEqual(before.Studios);
      expect(after.LockedFields).toEqual(before.LockedFields);
      expect(after.LockData).toBe(before.LockData);
    } finally {
      const now = await server.client.getItem(server.userId, before.Id!);
      await save(now, { Tags: before.Tags });
    }
  });

  it('locks edited fields when asked, adding to the existing locks', async () => {
    const before = await itemNamed(server, 'Movie', 'Another Film');
    try {
      await save(before, { Overview: 'Locked overview.' }, true);
      const after = await server.client.getItem(server.userId, before.Id!);
      expect(after.LockedFields).toEqual([...(before.LockedFields ?? []), 'Overview']);
    } finally {
      const now = await server.client.getItem(server.userId, before.Id!);
      await server.client.updateItem(now.Id!, { ...buildUpdateBody(now, { Overview: before.Overview ?? null }), LockedFields: before.LockedFields ?? [] });
    }
  });

  it('reports a conflict instead of overwriting a value changed on the server since loading', async () => {
    const loaded = await itemNamed(server, 'Movie', 'Plain Movie');
    try {
      await save(loaded, { Overview: 'Changed elsewhere.' });
      const fresh = await server.client.getItem(server.userId, loaded.Id!);
      const plan = planSave(fresh, { id: loaded.Id!, original: { Overview: null }, values: { Overview: 'Mine.' } }, { lockEditedFields: false });
      expect(plan).toEqual({ kind: 'conflict', conflicts: [{ key: 'Overview', loaded: null, now: 'Changed elsewhere.', wanted: 'Mine.' }] });
    } finally {
      const now = await server.client.getItem(server.userId, loaded.Id!);
      await save(now, { Overview: null });
    }
  });
});

describe('server-side cascade (why the save dialog warns)', () => {
  it('pushes a series rating change down to seasons and episodes that do not lock it', async () => {
    // The server cascades one level at a time: a child follows when it had no
    // rating or the parent's previous one. Give each season the series rating
    // first (fresh fixture seasons have none) so the chain is deterministic.
    const series = await itemNamed(server, 'Series', 'Test Show');
    for (const season of await itemsOfType(server, 'Season')) {
      const full = await server.client.getItem(server.userId, season.Id!);
      if (full.OfficialRating !== series.OfficialRating) await save(full, { OfficialRating: series.OfficialRating });
    }
    const episodes = await itemsOfType(server, 'Episode');
    const locked = await server.client.getItem(server.userId, episodes[0]!.Id!);
    try {
      await server.client.updateItem(locked.Id!, { ...buildUpdateBody(locked, {}), LockedFields: ['OfficialRating'] });
      await save(series, { OfficialRating: 'TV-MA', Tags: [...(series.Tags ?? []), 'cascaded'] });

      const seasons = await Promise.all((await itemsOfType(server, 'Season')).map((i) => server.client.getItem(server.userId, i.Id!)));
      expect(seasons.map((i) => i.OfficialRating)).toEqual(['TV-MA', 'TV-MA']);
      expect(seasons.every((i) => i.Tags?.includes('cascaded'))).toBe(true);
      const after = await Promise.all(episodes.map((e) => server.client.getItem(server.userId, e.Id!)));
      expect(after.find((e) => e.Id === locked.Id)?.OfficialRating).toBe('TV-14');
      expect(after.filter((e) => e.Id !== locked.Id).map((e) => e.OfficialRating)).toEqual(['TV-MA', 'TV-MA']);
    } finally {
      const now = await server.client.getItem(server.userId, series.Id!);
      await save(now, { OfficialRating: series.OfficialRating, Tags: series.Tags ?? [] });
      const ep = await server.client.getItem(server.userId, locked.Id!);
      await server.client.updateItem(ep.Id!, { ...buildUpdateBody(ep, {}), LockedFields: locked.LockedFields ?? [] });
    }
  });
});
