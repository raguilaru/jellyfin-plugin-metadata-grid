import { beforeAll, describe, expect, it } from 'vitest';
import { rowsToCsv } from '../src/csv/csv-format';
import { planImport, readCsv } from '../src/csv/csv-import';
import { EditStore } from '../src/edits/edit-store';
import { COLUMNS, toGridRow } from '../src/grid/columns';
import { buildUpdateBody } from '../src/save/safe-save';
import { runSave } from '../src/save/save-runner';
import { comparable, connectToTestServer, itemNamed, type TestServer } from './server';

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
