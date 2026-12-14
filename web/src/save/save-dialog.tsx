import { useRef, useState } from 'preact/hooks';
import type { CsvDelimiter } from '../csv/csv-format';
import { downloadText } from '../csv/download';
import type { EditStore } from '../edits/edit-store';
import { columnByKey } from '../grid/columns';
import type { Session } from '../session/session';
import { Modal } from '../ui/modal';
import { BackupStore, type BackupRun } from './backup-store';
import { saveLogToCsv } from './log-csv';
import { cascadeWarnings, lockCascades, type LockCascade } from './safe-save';
import { runSave, summarize, type SaveLogEntry } from './save-runner';

type Props = {
  session: Session;
  store: EditStore;
  delimiter: CsvDelimiter;
  onClose: () => void;
  /** After a save that the server may have cascaded to other items. */
  onReloadSuggested: () => void;
};

type Phase = { kind: 'confirm' } | { kind: 'running'; done: number; total: number; cancelling: boolean } | { kind: 'finished'; cancelled: boolean };

const fieldTitles = (keys: readonly string[]) => keys.map((k) => columnByKey(k)?.title ?? k).join(', ');

export function timestamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/**
 * Confirms, runs and reports a save of all pending edits (ADR 0005): a
 * backup of each item is taken right before it is written, the run can be
 * cancelled between items, and the log and backup can be downloaded.
 */
export function SaveDialog({ session, store, delimiter, onClose, onReloadSuggested }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'confirm' });
  const [lock, setLock] = useState(true);
  const [log, setLog] = useState<SaveLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const run = useRef<BackupRun | null>(null);
  const backups = useRef<BackupStore | null>(null);

  const items = store.itemEdits();
  const fieldCount = items.reduce((n, i) => n + Object.keys(i.values).length, 0);
  const warnings = cascadeWarnings(
    items.map((i) => ({ id: i.id, type: (store.original(i.id)?.Type as string | null) ?? null, keys: Object.keys(i.values) })),
  );
  const locks = lockCascades(
    items.map((i) => ({ id: i.id, type: (store.original(i.id)?.Type as string | null) ?? null, values: i.values })),
  );
  const cascaded = useRef(warnings.length > 0 || locks.length > 0);
  const folderList = (list: readonly LockCascade[]) =>
    list.map((l) => `${l.type} “${String(store.original(l.id)?.Name ?? l.id)}”`).join(', ');
  const locking = locks.filter((l) => l.locked);
  const unlocking = locks.filter((l) => !l.locked);

  async function start() {
    setError(null);
    const db = await BackupStore.open();
    if (!db) {
      setError('This browser cannot keep backups (IndexedDB is unavailable, for example in a private window), so saving is turned off.');
      return;
    }
    backups.current = db;
    let backupRun: BackupRun;
    try {
      backupRun = await db.startRun({ serverAddress: session.serverAddress, userName: session.user.Name ?? session.userId });
    } catch (e) {
      setError(`This browser refused to store a backup (${e instanceof Error ? e.message : String(e)}), so nothing was saved.`);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    run.current = backupRun;
    setPhase({ kind: 'running', done: 0, total: items.length, cancelling: false });
    const entries: SaveLogEntry[] = [];
    const result = await runSave({
      client: session.client,
      userId: session.userId,
      store,
      items,
      lockEditedFields: lock,
      backup: backupRun,
      signal: controller.signal,
      onEntry: (entry, done, total) => {
        entries.push(entry);
        setLog([...entries]);
        setPhase((p) => (p.kind === 'running' ? { ...p, done, total } : p));
      },
    });
    await backupRun.finish(result).catch(() => undefined);
    setPhase({ kind: 'finished', cancelled: controller.signal.aborted });
  }

  async function downloadBackup() {
    if (!backups.current || !run.current) return;
    const file = await backups.current.readRun(run.current.meta.runId);
    const { meta: _meta, ...backup } = file;
    downloadText(`metadata-grid-backup_${timestamp(new Date(file.takenAt))}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }

  function downloadLog() {
    downloadText(`metadata-grid-save-log_${timestamp(new Date())}.csv`, saveLogToCsv(log, delimiter), 'text/csv;charset=utf-8');
  }

  const counts = summarize(log);
  const problems = log.filter((e) => e.status === 'conflict' || e.status === 'failed');

  if (phase.kind === 'confirm') {
    return (
      <Modal title="Save changes" onClose={onClose}>
        <p>
          Save {fieldCount} changed {fieldCount === 1 ? 'field' : 'fields'} on {items.length} {items.length === 1 ? 'item' : 'items'} to{' '}
          {session.serverAddress}?
        </p>
        <p class="muted">
          Each item is read fresh from the server just before it is written, and only the fields you changed are written. If someone
          else changed one of those fields since you loaded it, that item is skipped and reported. A copy of every item is kept in this
          browser before it is written.
        </p>
        {warnings.length > 0 && (
          <div class="notice block">
            <strong>The server also changes other items for some of these edits:</strong>
            <ul>
              {warnings.map((w) => (
                <li key={w.id}>
                  {w.type} “{String(store.original(w.id)?.Name ?? w.id)}”: {fieldTitles(w.fields)}
                </li>
              ))}
            </ul>
            A new rating goes down to the seasons, episodes or tracks that had no rating or the old one. Added or removed tags are added
            to or removed from them too. Items that lock the field keep theirs, and a renamed series is renamed on its episodes. These
            other items are not backed up.
          </div>
        )}
        {locks.length > 0 && (
          <div class="notice block" role="alert">
            <strong>
              {locks.length === 1 ? 'This folder’s' : `These ${locks.length} folders’`} Locked change also applies to everything inside{' '}
              {locks.length === 1 ? 'it' : 'them'}:
            </strong>
            <ul>
              {locking.length > 0 && <li>Locks every item in {folderList(locking)}.</li>}
              {unlocking.length > 0 && <li>Unlocks every item in {folderList(unlocking)}.</li>}
            </ul>
            The server sets the folder’s lock on all its seasons, episodes, tracks or collection items, replacing their own Locked value,
            including one you changed in this save. A locked item is skipped by metadata refreshes. These other items are not backed up.
          </div>
        )}
        <label class="check">
          <input type="checkbox" checked={lock} onChange={(e) => setLock(e.currentTarget.checked)} />
          Lock the edited fields, so a metadata refresh does not overwrite them
        </label>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" class="primary" disabled={items.length === 0} onClick={() => void start()}>
            Save {items.length} {items.length === 1 ? 'item' : 'items'}
          </button>
        </div>
      </Modal>
    );
  }

  const running = phase.kind === 'running';
  return (
    <Modal title={running ? 'Saving…' : phase.cancelled ? 'Save cancelled' : 'Save finished'} onClose={running ? undefined : onClose} wide>
      {running ? (
        <div class="save-progress">
          <progress max={phase.total} value={phase.done} />
          <span>
            {phase.done} / {phase.total}
          </span>
          <button
            type="button"
            disabled={phase.cancelling}
            onClick={() => {
              abort.current?.abort();
              setPhase({ ...phase, cancelling: true });
            }}
          >
            {phase.cancelling ? 'Stopping…' : 'Cancel'}
          </button>
        </div>
      ) : (
        <p>
          {counts.saved} saved
          {counts.unchanged > 0 ? `, ${counts.unchanged} already up to date` : ''}
          {counts.conflict > 0 ? `, ${counts.conflict} changed on the server meanwhile` : ''}
          {counts.failed > 0 ? `, ${counts.failed} failed` : ''}
          {counts.cancelled > 0 ? `, ${counts.cancelled} not started` : ''}.
          {problems.length > 0 || counts.cancelled > 0 ? ' Unsaved edits stay pending; save again to retry.' : ''}
        </p>
      )}
      {problems.length > 0 && (
        <ul class="save-problems">
          {problems.map((e) => (
            <li key={e.id} class={e.status}>
              <strong>{e.name}</strong>: {e.message}
            </li>
          ))}
        </ul>
      )}
      {!running && (
        <div class="actions">
          <button type="button" disabled={!run.current || run.current.meta.itemCount === 0} onClick={() => void downloadBackup()}>
            Download backup
          </button>
          <button type="button" disabled={log.length === 0} onClick={downloadLog}>
            Download log
          </button>
          <span class="spacer" />
          {cascaded.current && counts.saved > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onReloadSuggested();
              }}
            >
              Close and reload
            </button>
          )}
          <button type="button" class="primary" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </Modal>
  );
}
