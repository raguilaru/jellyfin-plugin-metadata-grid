import { describe, expect, it } from 'vitest';
import { EditStore } from '../src/edits/edit-store';
import { countElsewhere, editsKey, persistEdits, readPersistedEdits } from '../src/edits/persist';
import type { GridRow } from '../src/grid/columns';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const key = editsKey('http://127.0.0.1:8097', 'u1');

describe('persisted edits', () => {
  it('keeps edits of items that are not loaded and replaces those that are', () => {
    const storage = memoryStorage();
    storage.setItem(
      key,
      JSON.stringify({
        other: { original: { Name: 'X' }, values: { Name: 'Y' } },
        a: { original: { Name: 'A' }, values: { Name: 'Old edit' } },
      }),
    );
    const rows: GridRow[] = [{ Id: 'a', Name: 'A' }];
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'New edit' }]);
    expect(persistEdits(key, store, new Set(['a']), storage)).toBe(true);
    const saved = readPersistedEdits(key, storage);
    expect(saved).toEqual({
      other: { original: { Name: 'X' }, values: { Name: 'Y' } },
      a: { original: { Name: 'A' }, values: { Name: 'New edit' } },
    });
    expect(countElsewhere(saved, new Set(['a']))).toBe(1);
  });

  it('removes the key when nothing is pending', () => {
    const storage = memoryStorage();
    storage.setItem(key, JSON.stringify({ a: { original: { Name: 'A' }, values: { Name: 'B' } } }));
    const store = new EditStore([{ Id: 'a', Name: 'A' }]);
    persistEdits(key, store, new Set(['a']), storage);
    expect(storage.map.has(key)).toBe(false);
  });

  it('reads garbage as nothing', () => {
    const storage = memoryStorage();
    storage.setItem(key, '[1,2');
    expect(readPersistedEdits(key, storage)).toEqual({});
  });

  it('reports a full storage', () => {
    const storage = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceededError'); } };
    const store = new EditStore([{ Id: 'a', Name: 'A' }]);
    store.apply([{ id: 'a', key: 'Name', value: 'B' }]);
    expect(persistEdits(key, store, new Set(['a']), storage)).toBe(false);
  });
});
