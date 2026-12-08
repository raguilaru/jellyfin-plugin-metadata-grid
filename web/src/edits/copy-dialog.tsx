import { useEffect, useState } from 'preact/hooks';
import { displayValue, toGridRow, type GridRow } from '../grid/columns';
import type { BrowseNode } from '../library/item-query';
import type { Session } from '../session/session';
import { Modal } from '../ui/modal';
import { COPYABLE_COLUMNS, CONTAINER_TYPES, nearestSelected, planCopy, type ListCopyMode } from './copy-to-children';
import type { EditStore } from './edit-store';

type Props = {
  session: Session;
  store: EditStore;
  /** The folder the grid was loaded from, when it is an item (a Series, Season, BoxSet…), not a library. */
  folder: BrowseNode | null;
  selectedIds: readonly string[];
  shownIds: readonly string[];
  /** Per loaded item, the folders it sits in, nearest first. */
  ancestors: ReadonlyMap<string, readonly string[]>;
  onApplied: (cells: number, items: number) => void;
  onClose: () => void;
};

type Source = 'selected' | 'folder';

/**
 * Copies fields from a folder to the items inside it, as unsaved changes: from
 * the loaded folder to the shown rows, or from selected series, seasons and
 * albums to their shown episodes and tracks.
 */
export function CopyDialog({ session, store, folder, selectedIds, shownIds, ancestors, onApplied, onClose }: Props) {
  const containers = selectedIds.map((id) => store.effective(id)).filter((r): r is GridRow => !!r && CONTAINER_TYPES.has(String(r.Type)));
  const [source, setSource] = useState<Source | null>(containers.length > 0 ? 'selected' : folder ? 'folder' : null);
  const [folderRow, setFolderRow] = useState<GridRow | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set(['Genres']));
  const [listMode, setListMode] = useState<ListCopyMode>('add');

  useEffect(() => {
    if (!folder) return;
    session.client
      .getItem(session.userId, folder.id)
      .then((item) => setFolderRow(toGridRow(item)))
      .catch((e: unknown) => setFolderError(`Could not read ${folder.name}: ${e instanceof Error ? e.message : String(e)}`));
  }, [folder?.id]);

  const shown = store.effectiveRows(shownIds);
  const bySelected = nearestSelected(new Map(containers.map((c) => [c.Id, c])), ancestors);
  const sourceOf = source === 'folder' ? () => folderRow ?? undefined : bySelected;
  const targets = source === 'folder' ? shown.filter((r) => r.Id !== folder?.id) : shown.filter((r) => bySelected(r) !== undefined);
  const plan = source ? planCopy(targets, sourceOf, [...keys], listMode) : null;
  const single = source === 'folder' ? folderRow : containers.length === 1 ? containers[0] : null;

  function toggle(key: string) {
    setKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function apply(event: Event) {
    event.preventDefault();
    if (!plan || plan.changes.length === 0) return;
    store.apply(plan.changes);
    onApplied(plan.changes.length, plan.items);
    onClose();
  }

  return (
    <Modal title="Copy to children" onClose={onClose} wide>
      <form class="form" onSubmit={apply}>
        {!source ? (
          <p>
            Select series, seasons or albums in the grid, with their episodes or tracks loaded too, or load a single folder by picking it in
            the Folder list. Then copy its fields to the items inside it.
          </p>
        ) : (
          <>
            <fieldset class="choice">
              <legend>Copy from</legend>
              <label class="check">
                <input type="radio" name="source" checked={source === 'selected'} disabled={containers.length === 0} onChange={() => setSource('selected')} />
                Selected series, seasons and albums ({containers.length}) to the shown items inside them ({source === 'selected' ? targets.length : '…'})
              </label>
              <label class="check">
                <input type="radio" name="source" checked={source === 'folder'} disabled={!folder} onChange={() => setSource('folder')} />
                {folder ? `The loaded folder, ${folder.name}, to the shown items (${shown.filter((r) => r.Id !== folder.id).length})` : 'The loaded folder (load a folder first)'}
              </label>
            </fieldset>
            {source === 'folder' && folderError && <p class="error">{folderError}</p>}

            <fieldset class="choice columns">
              <legend>Fields</legend>
              {COPYABLE_COLUMNS.map((c) => (
                <label key={c.key} class="check" title={single ? displayValue(single[c.key] ?? null) || '(empty)' : undefined}>
                  <input type="checkbox" checked={keys.has(c.key)} onChange={() => toggle(c.key)} />
                  {c.title}
                  {single && <span class="muted"> {displayValue(single[c.key] ?? null) ? `: ${truncate(displayValue(single[c.key] ?? null))}` : '(empty)'}</span>}
                </label>
              ))}
            </fieldset>
            <fieldset class="choice">
              <legend>Genres, tags and studios</legend>
              <label class="check">
                <input type="radio" name="listMode" checked={listMode === 'add'} onChange={() => setListMode('add')} /> Add to each item’s own
              </label>
              <label class="check">
                <input type="radio" name="listMode" checked={listMode === 'replace'} onChange={() => setListMode('replace')} /> Replace them
              </label>
            </fieldset>
            {plan && (
              <p class="muted">
                {plan.changes.length === 0
                  ? 'Nothing would change.'
                  : `Changes ${plan.changes.length} ${plan.changes.length === 1 ? 'field' : 'fields'} on ${plan.items} ${plan.items === 1 ? 'item' : 'items'}. Nothing is saved until you save.`}
                {plan.emptyFields.length > 0 ? ` Left alone where the folder has no value: ${plan.emptyFields.join(', ')}.` : ''}
              </p>
            )}
          </>
        )}
        <div class="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={!plan || plan.changes.length === 0}>
            Copy
          </button>
        </div>
      </form>
    </Modal>
  );
}

function truncate(text: string): string {
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}
