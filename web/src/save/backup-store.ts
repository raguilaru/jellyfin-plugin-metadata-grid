import type { BaseItemDto } from '../jellyfin/types';
import type { BackupSink, SaveLogEntry } from './save-runner';

/**
 * Backups and save logs, kept in this browser's IndexedDB (ADR 0005): each
 * item is stored as the server returned it immediately before it is written,
 * so a backup always exists before the write. Runs can be downloaded as JSON
 * later, from the Backups dialog.
 */
export type BackupRunMeta = {
  runId: string;
  serverAddress: string;
  userName: string;
  startedAt: string;
  finishedAt?: string;
  itemCount: number;
  log?: SaveLogEntry[];
};

export type BackupFile = {
  kind: 'jellyfin-metadata-grid-backup';
  version: 1;
  serverAddress: string;
  takenAt: string;
  items: BaseItemDto[];
};

const DB_NAME = 'jellyfin-metadata-grid';
const KEEP_RUNS = 30;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export class BackupStore {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens the store, or resolves null when this browser cannot keep one (then saving is refused). */
  static async open(): Promise<BackupStore | null> {
    try {
      if (typeof indexedDB === 'undefined') return null;
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore('runs', { keyPath: 'runId' });
        const items = db.createObjectStore('items', { keyPath: ['runId', 'Id'] });
        items.createIndex('byRun', 'runId');
      };
      const db = await request(open);
      return new BackupStore(db);
    } catch {
      return null;
    }
  }

  async startRun(meta: Omit<BackupRunMeta, 'runId' | 'startedAt' | 'itemCount'>): Promise<BackupRun> {
    const run: BackupRunMeta = { ...meta, runId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, startedAt: new Date().toISOString(), itemCount: 0 };
    const tx = this.db.transaction('runs', 'readwrite');
    tx.objectStore('runs').put(run);
    await done(tx);
    await this.prune();
    return new BackupRun(this.db, run);
  }

  async listRuns(): Promise<BackupRunMeta[]> {
    const tx = this.db.transaction('runs', 'readonly');
    const runs = await request(tx.objectStore('runs').getAll() as IDBRequest<BackupRunMeta[]>);
    return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async readRun(runId: string): Promise<BackupFile & { meta: BackupRunMeta }> {
    const tx = this.db.transaction(['runs', 'items'], 'readonly');
    const meta = await request(tx.objectStore('runs').get(runId) as IDBRequest<BackupRunMeta>);
    const rows = await request(tx.objectStore('items').index('byRun').getAll(runId) as IDBRequest<Array<{ runId: string; item: BaseItemDto }>>);
    return {
      kind: 'jellyfin-metadata-grid-backup',
      version: 1,
      serverAddress: meta.serverAddress,
      takenAt: meta.startedAt,
      items: rows.map((r) => r.item),
      meta,
    };
  }

  private async prune(): Promise<void> {
    const runs = await this.listRuns();
    for (const old of runs.slice(KEEP_RUNS)) {
      const tx = this.db.transaction(['runs', 'items'], 'readwrite');
      tx.objectStore('runs').delete(old.runId);
      const index = tx.objectStore('items').index('byRun');
      const keys = await request(index.getAllKeys(old.runId));
      for (const key of keys) tx.objectStore('items').delete(key);
      await done(tx);
    }
  }
}

export class BackupRun implements BackupSink {
  constructor(
    private readonly db: IDBDatabase,
    readonly meta: BackupRunMeta,
  ) {}

  async put(item: BaseItemDto): Promise<void> {
    const tx = this.db.transaction(['items', 'runs'], 'readwrite');
    tx.objectStore('items').put({ runId: this.meta.runId, Id: item.Id, item });
    this.meta.itemCount++;
    tx.objectStore('runs').put(this.meta);
    await done(tx);
  }

  async finish(log: SaveLogEntry[]): Promise<void> {
    this.meta.finishedAt = new Date().toISOString();
    this.meta.log = log;
    const tx = this.db.transaction('runs', 'readwrite');
    tx.objectStore('runs').put(this.meta);
    await done(tx);
  }
}
