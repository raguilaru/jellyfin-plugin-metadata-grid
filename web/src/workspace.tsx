import { useEffect, useRef, useState } from 'preact/hooks';
import { csvFilename, rowsToCsv, type CsvDelimiter } from './csv/csv-format';
import type { ImportChange } from './csv/csv-import';
import { downloadText } from './csv/download';
import { ImportDialog } from './csv/import-dialog';
import { BulkEditDialog } from './edits/bulk-dialog';
import { CopyDialog } from './edits/copy-dialog';
import { ancestorIds } from './edits/copy-to-children';
import { EditStore } from './edits/edit-store';
import { countElsewhere, editsKey, forgetEdits, persistEdits, readPersistedEdits } from './edits/persist';
import { COLUMNS, columnByKey, toGridRow } from './grid/columns';
import { EMPTY_OPTIONS, loadEditorOptions, withRowValues, type EditorOptions } from './grid/editor-options';
import { MetadataGrid, type GridHandle } from './grid/metadata-grid';
import { normalizeList } from './grid/values';
import { loadAllItems, type LoadProgress } from './library/item-query';
import { LibraryPicker, type LoadRequest } from './library/library-picker';
import { ReportsDialog } from './reports/reports-dialog';
import { BackupsDialog } from './save/backups-dialog';
import { SaveDialog } from './save/save-dialog';
import { isAdministrator, type Session } from './session/session';

type Props = {
  session: Session;
  onSignOut?: () => void;
};

type Loaded = {
  request: LoadRequest;
  store: EditStore;
  options: EditorOptions;
  ids: ReadonlySet<string>;
  /** Per item, the folders it sits in (season, album, series), nearest first. */
  ancestors: ReadonlyMap<string, readonly string[]>;
};

type Dialog = 'bulk' | 'copy' | 'import' | 'reports' | 'save' | 'backups' | null;

const DELIMITER_KEY = 'metadataGrid.csvDelimiter';
const EMPTY_STORE = new EditStore([]);
const numberFormat = new Intl.NumberFormat();

function initialDelimiter(): CsvDelimiter {
  try {
    return window.localStorage.getItem(DELIMITER_KEY) === ';' ? ';' : ',';
  } catch {
    return ',';
  }
}

function plural(n: number, one: string, many: string): string {
  return `${numberFormat.format(n)} ${n === 1 ? one : many}`;
}

function isTextTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]') !== null;
}

export function Workspace({ session, onSignOut }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejected, setRejected] = useState<string[] | null>(null);
  const [elsewhere, setElsewhere] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(initialDelimiter);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [, setVersion] = useState(0);
  const grid = useRef<GridHandle | null>(null);
  const loading = useRef<AbortController | null>(null);

  const admin = isAdministrator(session.user);
  const store = loaded?.store ?? EMPTY_STORE;
  const persistKey = editsKey(session.serverAddress, session.userId);

  // Every change to pending edits: re-render the counts and keep a copy in this browser.
  useEffect(() => {
    if (!loaded || !admin) return;
    return loaded.store.subscribe(() => {
      if (!persistEdits(persistKey, loaded.store, loaded.ids)) {
        setNotice('This browser did not let the app keep a copy of your unsaved changes; save them before closing the page.');
      }
      setVersion((v) => v + 1);
    });
  }, [loaded, admin, persistKey]);

  // Undo and redo, unless typing in a field or a dialog is open.
  useEffect(() => {
    if (!loaded || !admin || dialog !== null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isTextTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        loaded.store.undo();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey)) {
        event.preventDefault();
        loaded.store.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loaded, admin, dialog]);

  async function load(request: LoadRequest) {
    const pending = loaded?.store.editedCellCount ?? 0;
    if (
      pending > 0 &&
      request.parent.id !== loaded?.request.parent.id &&
      !window.confirm(
        `You have ${plural(pending, 'unsaved change', 'unsaved changes')} on “${loaded?.request.label}”. ` +
          'They are kept in this browser and come back when you load those items again. Load anyway?',
      )
    ) {
      return;
    }
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    setError(null);
    setNotice(null);
    setRejected(null);
    setProgress({ loaded: 0, total: 0 });
    try {
      const optionsLoad = admin
        ? loadEditorOptions(session.client, session.userId, request.parent.id, request.types, request.parent.id)
        : Promise.resolve(EMPTY_OPTIONS);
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
      const options = await optionsLoad;
      if (controller.signal.aborted) return;

      const rows = items.map((item) => toGridRow(item));
      const store = new EditStore(rows);
      const ids = new Set(rows.map((r) => r.Id));
      if (admin) {
        const persisted = readPersistedEdits(persistKey);
        const { restored, dropped } = store.restore(persisted);
        setElsewhere(countElsewhere(persisted, ids));
        if (restored > 0 || dropped > 0) {
          setNotice(
            [
              restored > 0 ? `Restored ${plural(restored, 'unsaved change', 'unsaved changes')} from earlier.` : '',
              dropped > 0
                ? `${plural(dropped, 'earlier change was', 'earlier changes were')} dropped because the field has changed on the server since.`
                : '',
            ]
              .filter(Boolean)
              .join(' '),
          );
        }
        persistEdits(persistKey, store, ids);
      }
      const ancestors = new Map(items.map((item) => [item.Id ?? '', ancestorIds(item)]));
      setLoaded({ request, store, options: withRowValues(options, rows), ids, ancestors });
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
    const active = grid.current?.getActiveRows() ?? store.effectiveRows();
    const csv = rowsToCsv(active, COLUMNS, delimiter);
    downloadText(csvFilename(loaded?.request.label || 'items', new Date()), csv, 'text/csv;charset=utf-8');
  }

  /** Makes list values that arrived by import pickable in the cell editors without rebuilding the grid. */
  function learnListValues(changes: readonly ImportChange[]) {
    if (!loaded) return;
    for (const change of changes) {
      if (columnByKey(change.key)?.kind !== 'list' || !Array.isArray(change.after)) continue;
      loaded.options.lists[change.key] = normalizeList([...(loaded.options.lists[change.key] ?? []), ...(change.after as string[])]);
    }
  }

  function chooseDelimiter(value: CsvDelimiter) {
    setDelimiter(value);
    try {
      window.localStorage.setItem(DELIMITER_KEY, value);
    } catch {
      // A convenience only.
    }
  }

  function discard() {
    const n = store.editedCellCount;
    if (n === 0 || !window.confirm(`Discard ${plural(n, 'unsaved change', 'unsaved changes')}? This cannot be undone.`)) return;
    store.discard();
  }

  function forgetElsewhere() {
    if (!loaded || !window.confirm(`Forget ${plural(elsewhere, 'unsaved change', 'unsaved changes')} on items that are not loaded?`)) return;
    forgetEdits(persistKey);
    persistEdits(persistKey, loaded.store, loaded.ids);
    setElsewhere(0);
  }

  const rowCount = loaded?.store.rowCount ?? 0;
  const pendingCells = store.editedCellCount;
  const pendingItems = store.editedItemCount;

  return (
    <div class="workspace">
      <header class="topbar">
        <strong>Metadata Grid</strong>
        <span class="muted">
          {session.user.Name} on {session.serverAddress}
          {session.mode === 'embedded' ? ' (dashboard session)' : ''}
        </span>
        <span class="spacer" />
        {admin ? (
          <button type="button" onClick={() => setDialog('backups')}>
            Backups
          </button>
        ) : (
          <span class="badge">Read-only</span>
        )}
        {onSignOut && (
          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        )}
      </header>

      {!admin && (
        <p class="notice">
          {session.user.Name} is not an administrator. Browsing and CSV export work; editing needs an administrator account.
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
        <button type="button" disabled={rowCount === 0} onClick={exportCsv}>
          Export CSV
        </button>
        {admin && (
          <button type="button" disabled={rowCount === 0} title={rowCount === 0 ? 'Load the items the file is for first' : undefined} onClick={() => setDialog('import')}>
            Import CSV…
          </button>
        )}
        <button type="button" disabled={rowCount === 0} onClick={() => setDialog('reports')}>
          Reports…
        </button>
      </section>

      {admin && loaded && (
        <section class="toolbar edit-bar">
          <button type="button" disabled={!store.canUndo} title="Undo (Ctrl/⌘+Z)" onClick={() => store.undo()}>
            Undo
          </button>
          <button type="button" disabled={!store.canRedo} title="Redo (Ctrl/⌘+Shift+Z)" onClick={() => store.redo()}>
            Redo
          </button>
          <button type="button" disabled={rowCount === 0} onClick={() => setDialog('bulk')}>
            Bulk edit…
          </button>
          <button type="button" disabled={rowCount === 0} onClick={() => setDialog('copy')}>
            Copy to children…
          </button>
          <span class="spacer" />
          {pendingCells > 0 ? (
            <span class="pending">
              {plural(pendingCells, 'unsaved change', 'unsaved changes')} on {plural(pendingItems, 'item', 'items')}
            </span>
          ) : (
            <span class="muted">No unsaved changes</span>
          )}
          <button type="button" disabled={pendingCells === 0} onClick={discard}>
            Discard
          </button>
          <button type="button" class="primary" disabled={pendingCells === 0} onClick={() => setDialog('save')}>
            Save…
          </button>
        </section>
      )}

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p class="notice dismissable">
          {notice}{' '}
          <button type="button" class="link" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </p>
      )}
      {rejected && (
        <p class="notice dismissable" role="alert">
          Not accepted: {rejected.slice(0, 3).join(' ')}
          {rejected.length > 3 ? ` (and ${rejected.length - 3} more)` : ''}{' '}
          <button type="button" class="link" onClick={() => setRejected(null)}>
            Dismiss
          </button>
        </p>
      )}
      {admin && elsewhere > 0 && (
        <p class="notice dismissable">
          {plural(elsewhere, 'unsaved change is', 'unsaved changes are')} kept for items that are not loaded; load their folder to see
          and save them.{' '}
          <button type="button" class="link" onClick={forgetElsewhere}>
            Forget them
          </button>
        </p>
      )}

      <section class="grid-area">
        <MetadataGrid
          store={store}
          columns={COLUMNS}
          editable={admin}
          options={loaded?.options ?? EMPTY_OPTIONS}
          onReady={(handle) => {
            grid.current = handle;
          }}
          onActiveCountChange={setActiveCount}
          onRejected={setRejected}
        />
      </section>

      <footer class="statusbar">
        {rowCount > 0 ? (
          <span>
            {loaded?.request.label} · {numberFormat.format(rowCount)} items
            {activeCount !== rowCount ? `, ${numberFormat.format(activeCount)} shown` : ''}
          </span>
        ) : (
          <span class="muted">Nothing loaded.</span>
        )}
        <span class="spacer" />
        <span class="muted">
          {admin
            ? 'Double-click to edit. Paste or drag the fill handle over a selection; Delete clears it. Ctrl/⌘+C copies.'
            : 'Select cells and press Ctrl/⌘+C to copy.'}
        </span>
      </footer>

      {dialog === 'bulk' && loaded && (
        <BulkEditDialog
          store={loaded.store}
          selectedIds={grid.current?.getSelectedRowIds() ?? []}
          shownIds={grid.current?.getActiveRowIds() ?? [...loaded.ids]}
          known={loaded.options.lists}
          onApplied={(field, values, changedItems) => {
            // Make new values pickable in the cell editors without rebuilding the grid.
            loaded.options.lists[field] = normalizeList([...(loaded.options.lists[field] ?? []), ...values]);
            setNotice(`${field} changed on ${plural(changedItems, 'item', 'items')}. Nothing is saved until you save.`);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'copy' && loaded && (
        <CopyDialog
          session={session}
          store={loaded.store}
          folder={loaded.request.parent.itemType ? loaded.request.parent : null}
          selectedIds={grid.current?.getSelectedRowIds() ?? []}
          shownIds={grid.current?.getActiveRowIds() ?? [...loaded.ids]}
          ancestors={loaded.ancestors}
          onApplied={(cells, items) =>
            setNotice(`Copied ${plural(cells, 'field', 'fields')} to ${plural(items, 'item', 'items')}. Nothing is saved until you save.`)
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'import' && loaded && (
        <ImportDialog
          store={loaded.store}
          onApplied={(changes, items, filename) => {
            learnListValues(changes);
            setNotice(
              `Imported ${plural(changes.length, 'change', 'changes')} on ${plural(items, 'item', 'items')} from ${filename}. Nothing is saved until you save.`,
            );
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'reports' && loaded && (
        <ReportsDialog
          session={session}
          rows={grid.current?.getActiveRows() ?? loaded.store.effectiveRows()}
          label={loaded.request.label}
          delimiter={delimiter}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'save' && loaded && (
        <SaveDialog
          session={session}
          store={loaded.store}
          delimiter={delimiter}
          onClose={() => setDialog(null)}
          onReloadSuggested={() => void load(loaded.request)}
        />
      )}
      {dialog === 'backups' && <BackupsDialog delimiter={delimiter} onClose={() => setDialog(null)} />}
    </div>
  );
}
