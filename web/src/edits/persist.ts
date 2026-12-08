import type { KeyValueStore } from '../session/session';
import type { EditStore, PersistedEdits } from './edit-store';

/**
 * Pending edits are kept in this browser's localStorage, per server and user,
 * so a reload, a crash or loading another folder does not lose them. They
 * come back when the same items are loaded again (EditStore.restore).
 */
export function editsKey(serverAddress: string, userId: string): string {
  return `metadataGrid.edits:${serverAddress}:${userId}`;
}

function safeStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPersistedEdits(key: string, storage: KeyValueStore | null = safeStorage()): PersistedEdits {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as PersistedEdits) : {};
  } catch {
    return {};
  }
}

/**
 * Writes the store's edits, keeping persisted edits of items that are not
 * loaded now. Returns false when the browser refused (full or disabled).
 */
export function persistEdits(key: string, store: EditStore, loadedIds: ReadonlySet<string>, storage: KeyValueStore | null = safeStorage()): boolean {
  if (!storage) return false;
  const kept = Object.fromEntries(Object.entries(readPersistedEdits(key, storage)).filter(([id]) => !loadedIds.has(id)));
  const all: PersistedEdits = { ...kept, ...store.serialize() };
  try {
    if (Object.keys(all).length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** How many edited fields are kept for items that are not loaded. */
export function countElsewhere(persisted: PersistedEdits, loadedIds: ReadonlySet<string>): number {
  let n = 0;
  for (const [id, item] of Object.entries(persisted)) if (!loadedIds.has(id)) n += Object.keys(item.values).length;
  return n;
}

export function forgetEdits(key: string, storage: KeyValueStore | null = safeStorage()): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing to do.
  }
}
