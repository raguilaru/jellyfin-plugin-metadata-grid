import { useState } from 'preact/hooks';
import { Modal } from '../ui/modal';
import { bulkListChanges, preferKnownSpelling, splitBulkInput, type BulkListField, type BulkMode } from './bulk';
import type { EditStore } from './edit-store';

type Props = {
  store: EditStore;
  selectedIds: readonly string[];
  shownIds: readonly string[];
  known: Readonly<Record<string, readonly string[]>>;
  onApplied: (field: BulkListField, values: string[], changedItems: number) => void;
  onClose: () => void;
};

const FIELDS: { key: BulkListField; label: string }[] = [
  { key: 'Genres', label: 'Genres' },
  { key: 'Tags', label: 'Tags' },
  { key: 'Studios', label: 'Studios' },
];

/**
 * Adds or removes genres, tags or studios on many items at once, as one
 * undoable step. Nothing is saved until Save.
 */
export function BulkEditDialog({ store, selectedIds, shownIds, known, onApplied, onClose }: Props) {
  const [field, setField] = useState<BulkListField>('Tags');
  const [mode, setMode] = useState<BulkMode>('add');
  const [text, setText] = useState('');
  // The grid always has a cell selected, so one selected row says little about intent.
  const [scope, setScope] = useState<'selected' | 'shown'>(selectedIds.length > 1 ? 'selected' : 'shown');
  const [message, setMessage] = useState<string | null>(null);

  const ids = scope === 'selected' ? selectedIds : shownIds;
  const values = preferKnownSpelling(splitBulkInput(text), known[field] ?? []);
  const preview = values.length > 0 ? bulkListChanges(store.effectiveRows(ids), field, mode, values).length : 0;

  function apply(event: Event) {
    event.preventDefault();
    const changes = bulkListChanges(store.effectiveRows(ids), field, mode, values);
    if (changes.length === 0) {
      setMessage(mode === 'add' ? 'Every item already has these values.' : 'No item has these values.');
      return;
    }
    store.apply(changes);
    onApplied(field, values, changes.length);
    onClose();
  }

  const listId = `bulk-known-${field}`;
  return (
    <Modal title="Bulk edit" onClose={onClose}>
      <form class="form" onSubmit={apply}>
        <div class="row">
          <label>
            Field
            <select value={field} onChange={(e) => setField(e.currentTarget.value as BulkListField)}>
              {FIELDS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset class="choice">
            <legend>Action</legend>
            <label class="check">
              <input type="radio" name="mode" checked={mode === 'add'} onChange={() => setMode('add')} /> Add
            </label>
            <label class="check">
              <input type="radio" name="mode" checked={mode === 'remove'} onChange={() => setMode('remove')} /> Remove
            </label>
          </fieldset>
        </div>
        <label>
          Values, separated by commas or |
          <input
            type="text"
            list={listId}
            value={text}
            autoFocus
            placeholder={field === 'Studios' ? 'e.g. Nordisk Film' : field === 'Genres' ? 'e.g. Drama, Comedy' : 'e.g. danish'}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setMessage(null);
            }}
          />
          <datalist id={listId}>
            {(known[field] ?? []).map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <fieldset class="choice">
          <legend>Items</legend>
          <label class="check">
            <input type="radio" name="scope" checked={scope === 'selected'} disabled={selectedIds.length === 0} onChange={() => setScope('selected')} />
            Rows in the selection ({selectedIds.length})
          </label>
          <label class="check">
            <input type="radio" name="scope" checked={scope === 'shown'} onChange={() => setScope('shown')} />
            All shown rows ({shownIds.length})
          </label>
        </fieldset>
        <p class="muted">
          {values.length === 0
            ? 'Matching ignores upper and lower case.'
            : `${mode === 'add' ? 'Adds' : 'Removes'} ${values.map((v) => `“${v}”`).join(', ')} ${mode === 'add' ? 'to' : 'from'} ${preview} of ${ids.length} items. Nothing is saved until you save.`}
        </p>
        {message && <p class="error">{message}</p>}
        <div class="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={values.length === 0 || ids.length === 0}>
            {mode === 'add' ? 'Add' : 'Remove'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
