import { beforeAll, describe, expect, it } from 'vitest';
import { EditStore } from '../src/edits/edit-store';
import { toGridRow } from '../src/grid/columns';
import type { BaseItemDto } from '../src/jellyfin/types';
import { buildUpdateBody } from '../src/save/safe-save';
import { runSave } from '../src/save/save-runner';
import { connectToTestServer, itemNamed, itemsOfType, type TestServer } from './server';

let server: TestServer;

beforeAll(async () => {
  server = await connectToTestServer();
});

const fresh = (id: string) => server.client.getItem(server.userId, id);

async function restore(original: BaseItemDto): Promise<void> {
  const now = await fresh(original.Id!);
  await server.client.updateItem(original.Id!, {
    ...buildUpdateBody(now, {}),
    OriginalTitle: original.OriginalTitle,
    Tags: original.Tags ?? [],
    LockedFields: original.LockedFields ?? [],
  });
}

describe('saving a series together with its episodes', () => {
  // Saving a Series makes the server rewrite every season and episode from a
  // copy it reads at that moment. Saved at the same time as an episode, it
  // overwrote the episode's changes (found while testing milestone 2), so
  // the runner saves containers last, one at a time.
  it('keeps every episode change, on the item and in listings', async () => {
    const series = await itemNamed(server, 'Series', 'Test Show');
    const seasons = await Promise.all((await itemsOfType(server, 'Season')).map((i) => fresh(i.Id!)));
    const episodes = await Promise.all((await itemsOfType(server, 'Episode')).map((i) => fresh(i.Id!)));
    const store = new EditStore([series, ...seasons, ...episodes].map((i) => toGridRow(i)));
    // The series first, as someone editing from the top down would.
    store.apply([{ id: series.Id!, key: 'Tags', value: [...(series.Tags ?? []), 'runner-cascade'] }]);
    store.apply(
      episodes.flatMap((e, i) => [
        { id: e.Id!, key: 'OriginalTitle', value: `Runner ${i}` },
        { id: e.Id!, key: 'Tags', value: [...(e.Tags ?? []), 'runner-own'] },
      ]),
    );

    try {
      const log = await runSave({
        client: server.client,
        userId: server.userId,
        store,
        items: store.itemEdits(),
        lockEditedFields: true,
        backup: { put: async () => undefined },
        concurrency: 2,
      });
      expect(log.map((e) => e.status)).toEqual(log.map(() => 'saved'));

      const listed = new Map((await itemsOfType(server, 'Episode')).map((e) => [e.Id, e]));
      const listedTags = await server.client.getItems({
        userId: server.userId,
        recursive: true,
        includeItemTypes: ['Episode'],
        fields: ['Tags', 'Settings', 'OriginalTitle'],
      });
      const fromList = new Map(listedTags.items.map((e) => [e.Id, e]));
      for (const [i, e] of episodes.entries()) {
        const one = await fresh(e.Id!);
        const row = fromList.get(e.Id)!;
        expect(listed.has(e.Id)).toBe(true);
        for (const view of [one, row]) {
          expect(view.OriginalTitle).toBe(`Runner ${i}`);
          expect(view.Tags).toContain('runner-own');
          // Locked by this save, so the series' new tag did not come down.
          expect(view.Tags).not.toContain('runner-cascade');
          expect(view.LockedFields).toContain('Tags');
        }
        expect(one.ProviderIds).toEqual(e.ProviderIds);
      }
      for (const s of seasons) expect((await fresh(s.Id!)).Tags).toContain('runner-cascade');
    } finally {
      for (const e of episodes) await restore(e);
      for (const s of seasons) await restore(s);
      await restore(series);
    }
  });
});
