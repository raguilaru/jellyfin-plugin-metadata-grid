import { beforeAll, describe, expect, it } from 'vitest';
import { rowsToCsv } from '../src/csv/csv-format';
import { planImport, readCsv } from '../src/csv/csv-import';
import { EditStore } from '../src/edits/edit-store';
import { COLUMNS, toGridRow } from '../src/grid/columns';
import { buildUpdateBody } from '../src/save/safe-save';
import { runSave } from '../src/save/save-runner';
import { comparable, connectToTestServer, itemNamed, itemsOfType, type TestServer } from './server';

let server: TestServer;

beforeAll(async () => {
  server = await connectToTestServer();
});

describe('importing an edited CSV file and saving it', () => {
  it('changes exactly the edited cells on the server', async () => {
    const before = await itemNamed(server, 'Movie', 'Test Movie');
    const row = toGridRow(before);
    // The file as a person would bring it back from a spreadsheet: exported
    // with semicolons, two cells edited, everything else as exported.
    const edited = rowsToCsv([{ ...row, Overview: '=Imported overview, with a formula-like start.', Tags: [...(before.Tags ?? []), 'imported'] }], COLUMNS, ';');
    expect(edited).toContain("'=Imported overview");

    const result = planImport(readCsv(edited), new Map([[row.Id, row]]));
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.problems).toEqual([]);
    expect(result.plan.changes.map((c) => c.key)).toEqual(['Tags', 'Overview']);

    const store = new EditStore([row]);
    store.apply(result.plan.changes.map((c) => ({ id: c.id, key: c.key, value: c.after })));
    try {
      const log = await runSave({
        client: server.client,
        userId: server.userId,
        store,
        items: store.itemEdits(),
        lockEditedFields: false,
        backup: { put: async () => undefined },
      });
      expect(log.map((e) => e.status)).toEqual(['saved']);

      const after = await server.client.getItem(server.userId, before.Id!);
      expect(after.Overview).toBe('=Imported overview, with a formula-like start.');
      expect(after.Tags).toEqual([...(before.Tags ?? []), 'imported']);
      const { Overview: _o, Tags: _t, ...restAfter } = comparable(after);
      const { Overview: _o2, Tags: _t2, ...restBefore } = comparable(before);
      expect(restAfter).toEqual(restBefore);
    } finally {
      const now = await server.client.getItem(server.userId, before.Id!);
      await server.client.updateItem(now.Id!, { ...buildUpdateBody(now, { Overview: before.Overview ?? null }), Tags: before.Tags ?? [] });
    }
  });
});

describe('importing Locked=TRUE for a series', () => {
  // A whole-item lock on a folder is copied by the server to everything inside it (ADR 0005).
  it('locks the series and, through the server, its seasons and episodes', async () => {
    const series = await itemNamed(server, 'Series', 'Test Show');
    const children = await Promise.all(
      [...(await itemsOfType(server, 'Season')), ...(await itemsOfType(server, 'Episode'))].map((i) => server.client.getItem(server.userId, i.Id!)),
    );
    expect([series, ...children].every((i) => !i.LockData)).toBe(true);
    const row = toGridRow(series);

    const result = planImport(readCsv(`Id;Locked\r\n${series.Id};TRUE\r\n`), new Map([[row.Id, row]]));
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.changes).toEqual([{ id: row.Id, key: 'LockData', before: false, after: true }]);

    const store = new EditStore([row]);
    store.apply(result.plan.changes.map((c) => ({ id: c.id, key: c.key, value: c.after })));
    try {
      const log = await runSave({
        client: server.client,
        userId: server.userId,
        store,
        items: store.itemEdits(),
        lockEditedFields: true,
        backup: { put: async () => undefined },
      });
      expect(log.map((e) => e.status)).toEqual(['saved']);

      const after = await server.client.getItem(server.userId, series.Id!);
      expect(after.LockData).toBe(true);
      expect(after.LockedFields).toEqual(series.LockedFields);
      const { LockData: _l, ...restAfter } = comparable(after);
      const { LockData: _l2, ...restBefore } = comparable(series);
      expect(restAfter).toEqual(restBefore);
      for (const child of children) expect((await server.client.getItem(server.userId, child.Id!)).LockData).toBe(true);
    } finally {
      // Unlocking the series unlocks its children the same way.
      const now = await server.client.getItem(server.userId, series.Id!);
      await server.client.updateItem(now.Id!, { ...buildUpdateBody(now, {}), LockData: false });
    }
  });
});
