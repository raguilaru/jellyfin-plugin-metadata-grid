import { columnByKey, displayValue, type CellValue } from '../grid/columns';
import type { EditStore } from '../edits/edit-store';
import { JellyfinHttpError, type JellyfinClient } from '../jellyfin/client';
import type { BaseItemDto } from '../jellyfin/types';
import { planSave, type ItemEdits } from './safe-save';

export type SaveStatus = 'saved' | 'unchanged' | 'conflict' | 'failed' | 'cancelled';

export type SaveLogEntry = {
  id: string;
  name: string;
  status: SaveStatus;
  fields: string[];
  message: string;
  at: string;
};

/** Where each item's state is kept right before it is written (ADR 0005). */
export type BackupSink = { put(item: BaseItemDto): Promise<void> };

export type SaveRunOptions = {
  client: JellyfinClient;
  userId: string;
  store: EditStore;
  items: readonly ItemEdits[];
  lockEditedFields: boolean;
  backup: BackupSink;
  /** Items in flight at once; kept low because each costs a GET and a POST on a small server. */
  concurrency?: number;
  signal?: AbortSignal;
  onEntry?: (entry: SaveLogEntry, done: number, total: number) => void;
};

const title = (key: string) => columnByKey(key)?.title ?? key;

/**
 * Saving a Series, Season or MusicAlbum makes the server rewrite each of its
 * children from a copy it reads at that moment, and a folder whose lock
 * changes rewrites everything below it (ADR 0005). A child saved at the same
 * time can lose its changes, so containers are saved after every other
 * item, one at a time, lowest level first.
 */
const CONTAINER_LEVEL: Readonly<Record<string, number>> = {
  Season: 0,
  MusicAlbum: 0,
  PhotoAlbum: 0,
  Series: 1,
  MusicArtist: 1,
  BoxSet: 1,
  Playlist: 1,
  Folder: 2,
  CollectionFolder: 2,
};

export function saveOrder(
  items: readonly ItemEdits[],
  typeOf: (id: string) => string | null | undefined,
): { parallel: ItemEdits[]; sequential: ItemEdits[] } {
  const parallel: ItemEdits[] = [];
  const containers: { item: ItemEdits; level: number }[] = [];
  for (const item of items) {
    const level = CONTAINER_LEVEL[typeOf(item.id) ?? ''];
    if (level === undefined) parallel.push(item);
    else containers.push({ item, level });
  }
  containers.sort((a, b) => a.level - b.level);
  return { parallel, sequential: containers.map((c) => c.item) };
}

function short(value: CellValue): string {
  const text = displayValue(value);
  if (text === '') return 'empty';
  return text.length > 40 ? `“${text.slice(0, 40)}…”` : `“${text}”`;
}

function describeError(error: unknown): string {
  if (error instanceof JellyfinHttpError) {
    if (error.status === 403) return 'The server refused: saving needs an administrator.';
    if (error.status === 404) return 'The item no longer exists on the server.';
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Saves pending edits item by item: read fresh, plan, back up, write.
 * Leaf items go a few at a time; containers follow one by one (saveOrder).
 * Progress is reflected in the store as it goes (saved edits stop being
 * pending), so a cancelled or interrupted run resumes by saving again.
 * Cancelling stops starting new items; items in flight finish.
 */
export async function runSave(options: SaveRunOptions): Promise<SaveLogEntry[]> {
  const { client, userId, store, items, backup, signal } = options;
  const concurrency = Math.max(1, options.concurrency ?? 2);
  const log: SaveLogEntry[] = [];
  let done = 0;

  const record = (entry: Omit<SaveLogEntry, 'at'>) => {
    const full = { ...entry, at: new Date().toISOString() };
    log.push(full);
    done++;
    options.onEntry?.(full, done, items.length);
  };

  async function saveOne(edits: ItemEdits): Promise<void> {
    const name = (store.original(edits.id)?.Name as string | null) ?? edits.id;
    const fields = Object.keys(edits.values);
    if (signal?.aborted) {
      record({ id: edits.id, name, status: 'cancelled', fields, message: 'Not started: the save was cancelled.' });
      return;
    }
    try {
      const fresh = await client.getItem(userId, edits.id);
      const plan = planSave(fresh, edits, { lockEditedFields: options.lockEditedFields });
      if (plan.kind === 'conflict') {
        const now: Record<string, CellValue> = {};
        for (const c of plan.conflicts) now[c.key] = c.now;
        store.rebase(edits.id, now);
        const what = plan.conflicts.map((c) => `${title(c.key)} is now ${short(c.now)}`).join('; ');
        record({
          id: edits.id,
          name,
          status: 'conflict',
          fields: plan.conflicts.map((c) => c.key),
          message: `Changed on the server since loading: ${what}. Nothing was saved; your edits are still pending, and saving again overwrites.`,
        });
        return;
      }
      if (plan.kind === 'unchanged') {
        store.markSaved(edits.id, edits.values);
        record({ id: edits.id, name, status: 'unchanged', fields, message: 'The server already had these values.' });
        return;
      }
      await backup.put(fresh);
      await client.updateItem(edits.id, plan.body);
      store.markSaved(edits.id, edits.values);
      const locked = plan.locked.length > 0 ? ` Locked: ${plan.locked.join(', ')}.` : '';
      record({ id: edits.id, name, status: 'saved', fields: plan.changed, message: `Saved ${plan.changed.map(title).join(', ')}.${locked}` });
    } catch (error) {
      record({ id: edits.id, name, status: 'failed', fields, message: describeError(error) });
    }
  }

  async function pool(queue: readonly ItemEdits[], width: number): Promise<void> {
    let next = 0;
    const worker = async () => {
      while (next < queue.length) await saveOne(queue[next++]!);
    };
    await Promise.all(Array.from({ length: Math.min(width, queue.length) }, worker));
  }

  const { parallel, sequential } = saveOrder(items, (id) => store.original(id)?.Type as string | null | undefined);
  await pool(parallel, concurrency);
  await pool(sequential, 1);
  return log;
}

export function summarize(log: readonly SaveLogEntry[]): Record<SaveStatus, number> {
  const counts: Record<SaveStatus, number> = { saved: 0, unchanged: 0, conflict: 0, failed: 0, cancelled: 0 };
  for (const entry of log) counts[entry.status]++;
  return counts;
}
