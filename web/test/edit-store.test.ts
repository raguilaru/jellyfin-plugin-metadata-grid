import { describe, expect, it, vi } from 'vitest';
import { EditStore } from '../src/edits/edit-store';
import type { GridRow } from '../src/grid/columns';

const rows: GridRow[] = [
  { Id: 'a', Name: 'Alpha', Genres: ['Drama'], ProductionYear: 2001, Path: '/a' },
  { Id: 'b', Name: 'Beta', Genres: [], ProductionYear: null, Path: '/b' },
];

describe('EditStore', () => {
  it('shows edits on top of loaded values and counts them', () => {
    const store = new EditStore(rows);
    expect(store.apply([{ id: 'a', key: 'Name', value: 'Alpha 2' }, { id: 'b', key: 'ProductionYear', value: 1999 }])).toBe(2);
    expect(store.effective('a')).toMatchObject({ Name: 'Alpha 2', Genres: ['Drama'] });
    expect(store.isEdited('a', 'Name')).toBe(true);
    expect(store.isEdited('a', 'Genres')).toBe(false);
    expect([store.editedCellCount, store.editedItemCount]).toEqual([2, 2]);
  });

  it('hands out copies, so a caller writing into a row does not change the loaded values', () => {
    const store = new EditStore(rows);
    const shown = store.effectiveRows()[0] as Record<string, unknown>;
    shown.Name = 'Written by the grid';
    expect(store.original('a')?.Name).toBe('Alpha');
    expect(store.apply([{ id: 'a', key: 'Name', value: 'Written by the grid' }])).toBe(1);
  });

  it('forgets an edit set back to the loaded value', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Genres', value: ['Drama', 'Comedy'] }]);
    store.apply([{ id: 'a', key: 'Genres', value: ['Drama'] }]);
    expect(store.editedCellCount).toBe(0);
  });

  it('ignores non-editable fields, unknown rows and no-op changes', () => {
    const store = new EditStore(rows);
    expect(store.apply([{ id: 'a', key: 'Path', value: '/x' }, { id: 'zzz', key: 'Name', value: 'x' }, { id: 'a', key: 'Name', value: 'Alpha' }])).toBe(0);
    expect(store.canUndo).toBe(false);
  });

  it('undoes and redoes a multi-cell change as one step', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'One' }]);
    store.apply([{ id: 'a', key: 'Name', value: 'Two' }, { id: 'b', key: 'Name', value: 'Three' }]);
    expect(store.undo()).toBe(true);
    expect(store.effective('a')?.Name).toBe('One');
    expect(store.effective('b')?.Name).toBe('Beta');
    expect(store.isEdited('b', 'Name')).toBe(false);
    expect(store.redo()).toBe(true);
    expect(store.effective('b')?.Name).toBe('Three');
    store.undo();
    store.undo();
    expect(store.editedCellCount).toBe(0);
    expect(store.undo()).toBe(false);
  });

  it('a new change clears the redo stack', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'One' }]);
    store.undo();
    store.apply([{ id: 'b', key: 'Name', value: 'B' }]);
    expect(store.canRedo).toBe(false);
  });

  it('notifies listeners with the changed row ids', () => {
    const store = new EditStore(rows);
    const listener = vi.fn();
    store.subscribe(listener);
    store.apply([{ id: 'b', key: 'Name', value: 'B' }]);
    expect(listener).toHaveBeenCalledWith(new Set(['b']));
  });

  it('gives a save its input: loaded and wanted values per item', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'New' }, { id: 'a', key: 'ProductionYear', value: 2002 }]);
    expect(store.itemEdits()).toEqual([{ id: 'a', original: { Name: 'Alpha', ProductionYear: 2001 }, values: { Name: 'New', ProductionYear: 2002 } }]);
  });

  it('after a save the saved values become loaded values', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'New' }, { id: 'b', key: 'Name', value: 'Other' }]);
    store.markSaved('a', { Name: 'New' });
    expect(store.original('a')?.Name).toBe('New');
    expect(store.isEdited('a', 'Name')).toBe(false);
    expect(store.editedItemCount).toBe(1);
    expect(store.canUndo).toBe(false);
  });

  it('markSaved keeps an edit made to the same field while the save ran', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'First' }]);
    const saving = store.itemEdits();
    store.apply([{ id: 'a', key: 'Name', value: 'Second' }]);
    store.markSaved('a', saving[0]!.values);
    expect(store.original('a')?.Name).toBe('First');
    expect(store.itemEdits()).toEqual([{ id: 'a', original: { Name: 'First' }, values: { Name: 'Second' } }]);
  });

  it('rebase keeps the edit against the server value so a second save overwrites', () => {
    const store = new EditStore(rows);
    store.apply([{ id: 'a', key: 'Name', value: 'Mine' }]);
    store.rebase('a', { Name: 'Theirs' });
    expect(store.itemEdits()).toEqual([{ id: 'a', original: { Name: 'Theirs' }, values: { Name: 'Mine' } }]);
  });

  it('restores persisted edits only where the loaded value still matches', () => {
    const first = new EditStore(rows);
    first.apply([{ id: 'a', key: 'Name', value: 'Mine' }, { id: 'b', key: 'ProductionYear', value: 1999 }]);
    const saved = first.serialize();

    const reloaded = new EditStore([{ ...rows[0]!, Name: 'Changed meanwhile' }, rows[1]!]);
    expect(reloaded.restore(saved)).toEqual({ restored: 1, dropped: 1 });
    expect(reloaded.effective('b')?.ProductionYear).toBe(1999);
    expect(reloaded.isEdited('a', 'Name')).toBe(false);
  });
});
