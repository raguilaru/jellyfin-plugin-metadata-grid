import { useState } from 'preact/hooks';
import { columnByKey, displayValue, type CellValue } from '../grid/columns';
import type { EditStore } from '../edits/edit-store';
import { Modal } from '../ui/modal';
import { CLEAR_TOKEN, planImport, readCsv, type CsvTable, type ImportChange, type ImportPlan } from './csv-import';

type Props = {
  store: EditStore;
  onApplied: (changes: readonly ImportChange[], items: number, filename: string) => void;
  onClose: () => void;
};

const SHOWN_CHANGES = 300;
const SHOWN_PROBLEMS = 200;

function Value({ value }: { value: CellValue }) {
  const text = displayValue(value);
  return text === '' ? <span class="muted">(empty)</span> : <>{text}</>;
}

function rowList(rows: readonly number[]): string {
  return rows.length <= 8 ? rows.join(', ') : `${rows.slice(0, 8).join(', ')} and ${rows.length - 8} more`;
}

/**
 * CSV import as a dry run: read a file, show what would change, and only then
 * turn the chosen columns into pending edits. Nothing is saved until Save.
 */
export function ImportDialog({ store, onApplied, onClose }: Props) {
  const [filename, setFilename] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const [table, setTable] = useState<CsvTable | null>(null);
  const [emptyMeansClear, setEmptyMeansClear] = useState(false);

  /** Works out the dry run and ticks the columns that would change something. */
  function makePlan(csv: CsvTable, clearEmpty: boolean) {
    const rows = new Map(store.effectiveRows().map((r) => [r.Id, r]));
    const result = planImport(csv, rows, { emptyMeansClear: clearEmpty });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPlan(result.plan);
    setKeys(new Set(result.plan.columns.filter((c) => c.changes > 0).map((c) => c.key)));
  }

  async function choose(file: File | undefined) {
    setPlan(null);
    setTable(null);
    setError(null);
    if (!file) return;
    setFilename(file.name);
    try {
      const csv = readCsv(await file.text());
      setTable(csv);
      makePlan(csv, emptyMeansClear);
    } catch (e) {
      setError(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function toggleEmptyMeansClear(checked: boolean) {
    setEmptyMeansClear(checked);
    if (table) makePlan(table, checked);
  }

  function toggle(key: string) {
    setKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const changes = plan ? plan.changes.filter((c) => keys.has(c.key)) : [];
  const items = new Set(changes.map((c) => c.id)).size;
  const problems = plan ? plan.problems.filter((p) => p.key === null || keys.has(p.key)) : [];

  function apply(event: Event) {
    event.preventDefault();
    if (changes.length === 0) return;
    store.apply(changes.map((c) => ({ id: c.id, key: c.key, value: c.after })));
    onApplied(changes, items, filename);
    onClose();
  }

  return (
    <Modal title="Import CSV" onClose={onClose} wide>
      <form class="form" onSubmit={apply}>
        <p class="muted">
          Rows are matched to the loaded items by Id and columns by name, so their order does not matter. An empty cell leaves a field
          unchanged; <code>{CLEAR_TOKEN}</code> empties it. This step only shows what would change: applying makes unsaved changes you can
          review, undo and save.
        </p>
        <label>
          File
          <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => void choose(e.currentTarget.files?.[0])} />
        </label>
        <label class="check">
          <input type="checkbox" checked={emptyMeansClear} onChange={(e) => toggleEmptyMeansClear(e.currentTarget.checked)} />
          Treat empty cells as clear: an empty cell empties the field (Name and Locked cannot be emptied and are left unchanged)
        </label>
        {error && <p class="error">{error}</p>}

        {plan && (
          <>
            <p>
              Read {plan.rowsRead} rows: {plan.matched} match loaded items
              {plan.notLoaded.length > 0 ? `, ${plan.notLoaded.length} are for items that are not loaded` : ''}
              {plan.problems.length > 0 ? `, ${plan.problems.length} problems` : ''}.
            </p>
            {plan.notLoaded.length > 0 && (
              <p class="notice">
                Rows {rowList(plan.notLoaded.map((n) => n.row))} are for items that are not loaded, so they are skipped. Load the library or
                folder they are in, then import again.
              </p>
            )}

            {!emptyMeansClear && plan.emptyCells > 0 && (
              <p class="notice">
                {plan.emptyCells} empty {plan.emptyCells === 1 ? 'cell was' : 'cells were'} left unchanged. To empty a field, write{' '}
                <code>{CLEAR_TOKEN}</code> in its cell, or tick <em>Treat empty cells as clear</em> above and review the changes below.
              </p>
            )}
            {plan.columns.length === 0 ? (
              <p class="error">The file has no columns that can be edited.</p>
            ) : (
              <fieldset class="choice columns">
                <legend>Columns to import</legend>
                {plan.columns.map((c) => (
                  <label key={c.key} class="check">
                    <input type="checkbox" checked={keys.has(c.key)} disabled={c.changes === 0} onChange={() => toggle(c.key)} />
                    {c.title} <span class="muted">({c.changes === 0 ? 'no changes' : c.changes})</span>
                  </label>
                ))}
              </fieldset>
            )}
            {(plan.readOnlyColumns.length > 0 || plan.unknownColumns.length > 0) && (
              <p class="muted">
                {plan.readOnlyColumns.length > 0 ? `Ignored, as they cannot be edited: ${plan.readOnlyColumns.join(', ')}. ` : ''}
                {plan.unknownColumns.length > 0 ? `Ignored, as no field has that name: ${plan.unknownColumns.join(', ')}.` : ''}
              </p>
            )}
            <p class="muted">
              Untick a column you did not mean to change: the file holds every value as it was when exported, so a column can also undo
              changes made on the server since.
            </p>

            {problems.length > 0 && (
              <details open={problems.length <= 20}>
                <summary>
                  {problems.length} {problems.length === 1 ? 'value was' : 'values were'} not accepted and will be left unchanged
                </summary>
                <ul class="problems scroll">
                  {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
                    <li key={i}>
                      Row {p.row}
                      {p.id ? ` (${store.effective(p.id)?.Name ?? p.id})` : ''}: {p.message}
                    </li>
                  ))}
                  {problems.length > SHOWN_PROBLEMS && <li class="muted">and {problems.length - SHOWN_PROBLEMS} more</li>}
                </ul>
              </details>
            )}

            {changes.length > 0 ? (
              <div class="scroll">
                <table class="runs">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Field</th>
                      <th>Now</th>
                      <th>From the file</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.slice(0, SHOWN_CHANGES).map((c) => (
                      <tr key={`${c.id}:${c.key}`}>
                        <td>{displayValue(store.effective(c.id)?.Name ?? c.id)}</td>
                        <td>{columnByKey(c.key)?.title ?? c.key}</td>
                        <td>
                          <Value value={c.before} />
                        </td>
                        <td>
                          <Value value={c.after} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {changes.length > SHOWN_CHANGES && <p class="muted">and {changes.length - SHOWN_CHANGES} more changes</p>}
              </div>
            ) : (
              <p>Nothing to change in the chosen columns.</p>
            )}
          </>
        )}

        <div class="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={changes.length === 0}>
            {changes.length === 0 ? 'Apply' : `Apply ${changes.length} ${changes.length === 1 ? 'change' : 'changes'} on ${items} ${items === 1 ? 'item' : 'items'}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
