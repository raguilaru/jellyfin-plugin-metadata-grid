import { useRef, useState } from 'preact/hooks';
import { csvFilename, rowsToCsv, type CsvDelimiter } from './csv/csv-format';
import { downloadText } from './csv/download';
import { COLUMNS, toGridRow, type GridRow } from './grid/columns';
import { MetadataGrid, type GridHandle } from './grid/metadata-grid';
import { loadAllItems, type LoadProgress } from './library/item-query';
import { LibraryPicker, type LoadRequest } from './library/library-picker';
import { isAdministrator, type Session } from './session/session';

type Props = {
  session: Session;
  onSignOut?: () => void;
};

const DELIMITER_KEY = 'metadataGrid.csvDelimiter';

function initialDelimiter(): CsvDelimiter {
  try {
    return window.localStorage.getItem(DELIMITER_KEY) === ';' ? ';' : ',';
  } catch {
    return ',';
  }
}

const numberFormat = new Intl.NumberFormat();

export function Workspace({ session, onSignOut }: Props) {
  const [rows, setRows] = useState<readonly GridRow[]>([]);
  const [label, setLabel] = useState('');
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeCount, setActiveCount] = useState(0);
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(initialDelimiter);
  const grid = useRef<GridHandle | null>(null);
  const loading = useRef<AbortController | null>(null);

  async function load(request: LoadRequest) {
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    setError(null);
    setProgress({ loaded: 0, total: 0 });
    try {
      const items = await loadAllItems(
        session.client,
        session.userId,
        request.parent.id,
        request.types,
        (p) => {
          if (!controller.signal.aborted) setProgress(p);
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRows(items.map((item) => toGridRow(item)));
      setLabel(request.label);
    } catch (e) {
      if (!controller.signal.aborted) setError(`Loading failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (loading.current === controller) {
        loading.current = null;
        setProgress(null);
      }
    }
  }

  function exportCsv() {
    const active = grid.current?.getActiveRows() ?? [...rows];
    const csv = rowsToCsv(active, COLUMNS, delimiter);
    downloadText(csvFilename(label || 'items', new Date()), csv, 'text/csv;charset=utf-8');
  }

  function chooseDelimiter(value: CsvDelimiter) {
    setDelimiter(value);
    try {
      window.localStorage.setItem(DELIMITER_KEY, value);
    } catch {
      // A convenience only.
    }
  }

  const admin = isAdministrator(session.user);

  return (
    <div class="workspace">
      <header class="topbar">
        <strong>Metadata Grid</strong>
        <span class="muted">
          {session.user.Name} on {session.serverAddress}
          {session.mode === 'embedded' ? ' (dashboard session)' : ''}
        </span>
        <span class="spacer" />
        <span class="badge">Read-only preview</span>
        {onSignOut && (
          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        )}
      </header>

      {!admin && (
        <p class="notice">
          {session.user.Name} is not an administrator. Browsing and CSV export work; saving changes will need an administrator
          account.
        </p>
      )}

      <section class="toolbar">
        <LibraryPicker session={session} busy={progress !== null} onLoad={(r) => void load(r)} />
        <span class="spacer" />
        {progress && (
          <span class="progress">
            Loading {numberFormat.format(progress.loaded)}
            {progress.total > 0 ? ` / ${numberFormat.format(progress.total)}` : ''}…{' '}
            <button type="button" onClick={() => loading.current?.abort()}>
              Cancel
            </button>
          </span>
        )}
        <label>
          CSV
          <select value={delimiter} onChange={(e) => chooseDelimiter(e.currentTarget.value as CsvDelimiter)}>
            <option value=",">Comma, 7.8</option>
            <option value=";">Semicolon, 7,8 (Excel DK)</option>
          </select>
        </label>
        <button type="button" disabled={rows.length === 0} onClick={exportCsv}>
          Export CSV
        </button>
      </section>

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}

      <section class="grid-area">
        <MetadataGrid
          rows={rows}
          columns={COLUMNS}
          onReady={(handle) => {
            grid.current = handle;
          }}
          onActiveCountChange={setActiveCount}
        />
      </section>

      <footer class="statusbar">
        {rows.length > 0 ? (
          <span>
            {label} · {numberFormat.format(rows.length)} items
            {activeCount !== rows.length ? `, ${numberFormat.format(activeCount)} shown` : ''}
          </span>
        ) : (
          <span class="muted">Nothing loaded.</span>
        )}
        <span class="spacer" />
        <span class="muted">Select cells and press Ctrl/⌘+C to copy.</span>
      </footer>
    </div>
  );
}
