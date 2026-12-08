import { useEffect, useState } from 'preact/hooks';
import type { CsvDelimiter } from '../csv/csv-format';
import { downloadText } from '../csv/download';
import { Modal } from '../ui/modal';
import { BackupStore, type BackupRunMeta } from './backup-store';
import { saveLogToCsv } from './log-csv';
import { timestamp } from './save-dialog';
import { summarize } from './save-runner';

type Props = { delimiter: CsvDelimiter; onClose: () => void };

/** The last save runs kept in this browser, with their backups and logs. */
export function BackupsDialog({ delimiter, onClose }: Props) {
  const [store, setStore] = useState<BackupStore | null>(null);
  const [runs, setRuns] = useState<BackupRunMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void BackupStore.open().then(async (db) => {
      if (!db) {
        setError('This browser cannot keep backups (IndexedDB is unavailable).');
        return;
      }
      setStore(db);
      setRuns(await db.listRuns());
    });
  }, []);

  async function downloadBackup(run: BackupRunMeta) {
    if (!store) return;
    const { meta: _meta, ...backup } = await store.readRun(run.runId);
    downloadText(`metadata-grid-backup_${timestamp(new Date(run.startedAt))}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }

  return (
    <Modal title="Backups" onClose={onClose} wide>
      <p class="muted">
        Before each item is saved, its previous state is kept in this browser. The last 30 save runs are kept. Restoring from a backup
        comes in a later version; until then the JSON file shows what each item looked like before the save.
      </p>
      {error && <p class="error">{error}</p>}
      {runs && runs.length === 0 && <p>No saves yet.</p>}
      {runs && runs.length > 0 && (
        <table class="runs">
          <thead>
            <tr>
              <th>Started</th>
              <th>Server</th>
              <th>Result</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => {
              const counts = run.log ? summarize(run.log) : null;
              return (
                <tr key={run.runId}>
                  <td>{new Date(run.startedAt).toLocaleString()}</td>
                  <td>{run.serverAddress}</td>
                  <td>
                    {counts
                      ? `${counts.saved} saved${counts.conflict ? `, ${counts.conflict} conflicts` : ''}${counts.failed ? `, ${counts.failed} failed` : ''}`
                      : `${run.itemCount} backed up, not finished`}
                  </td>
                  <td class="actions">
                    <button type="button" disabled={run.itemCount === 0} onClick={() => void downloadBackup(run)}>
                      Backup
                    </button>
                    <button
                      type="button"
                      disabled={!run.log}
                      onClick={() =>
                        downloadText(`metadata-grid-save-log_${timestamp(new Date(run.startedAt))}.csv`, saveLogToCsv(run.log ?? [], delimiter), 'text/csv;charset=utf-8')
                      }
                    >
                      Log
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
