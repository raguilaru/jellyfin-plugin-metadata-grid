import { columnByKey, type CellValue, type GridRow } from '../grid/columns';
import { valuesEqual } from '../grid/values';
import type { ItemEdits } from '../save/safe-save';

/**
 * Pending edits: changes to fields of loaded items that are not saved yet.
 *
 * The store, not the grid, is the source of truth. The grid shows each row as
 * `effective(id)`: the loaded values with the edits on top. Every change
 * (typing, paste, fill, clear, bulk edit, undo) goes through `apply`, which
 * records one undoable step. An edit back to the loaded value disappears.
 */
export type CellChange = { id: string; key: string; value: CellValue };
type Step = { id: string; key: string; before: CellValue | undefined; after: CellValue | undefined }[];

/** What survives a reload: per item, the loaded and wanted value of each edited field. */
export type PersistedEdits = Record<string, { original: Record<string, CellValue>; values: Record<string, CellValue> }>;

export class EditStore {
  private readonly rows = new Map<string, GridRow>();
  /** id → key → new value */
  private readonly edits = new Map<string, Map<string, CellValue>>();
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  private readonly listeners = new Set<(ids: ReadonlySet<string>) => void>();

  constructor(rows: readonly GridRow[]) {
    for (const row of rows) this.rows.set(row.Id, row);
  }

  get rowCount(): number {
    return this.rows.size;
  }

  /** Called with the ids of rows whose effective values changed. */
  subscribe(listener: (ids: ReadonlySet<string>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(ids: Iterable<string>): void {
    const set = new Set(ids);
    if (set.size === 0) return;
    for (const listener of this.listeners) listener(set);
  }

  original(id: string): GridRow | undefined {
    return this.rows.get(id);
  }

  /**
   * The row as shown: loaded values with edits on top. Always a fresh
   * object, because the grid writes edited values into the objects it is
   * given, and the loaded values must stay as loaded.
   */
  effective(id: string): GridRow | undefined {
    const row = this.rows.get(id);
    if (!row) return undefined;
    const edits = this.edits.get(id);
    return (edits ? { ...row, ...Object.fromEntries(edits) } : { ...row }) as GridRow;
  }

  effectiveRows(ids?: Iterable<string>): GridRow[] {
    const list = ids ? [...ids] : [...this.rows.keys()];
    return list.map((id) => this.effective(id)).filter((r): r is GridRow => r !== undefined);
  }

  isEdited(id: string, key: string): boolean {
    return this.edits.get(id)?.has(key) ?? false;
  }

  get editedCellCount(): number {
    let n = 0;
    for (const edits of this.edits.values()) n += edits.size;
    return n;
  }

  get editedItemCount(): number {
    return this.edits.size;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  private set(id: string, key: string, value: CellValue | undefined): void {
    const row = this.rows.get(id);
    if (!row) return;
    let edits = this.edits.get(id);
    if (value === undefined || valuesEqual(row[key] ?? null, value)) {
      edits?.delete(key);
      if (edits && edits.size === 0) this.edits.delete(id);
      return;
    }
    if (!edits) {
      edits = new Map();
      this.edits.set(id, edits);
    }
    edits.set(key, value);
  }

  private current(id: string, key: string): CellValue | undefined {
    return this.edits.get(id)?.get(key);
  }

  /**
   * Applies changes as one undoable step. Changes to unknown rows or
   * non-editable fields are ignored; changes that alter nothing are dropped.
   * Returns the number of cells that changed.
   */
  apply(changes: readonly CellChange[]): number {
    const step: Step = [];
    for (const change of changes) {
      if (!this.rows.has(change.id) || !columnByKey(change.key)?.editable) continue;
      const before = this.current(change.id, change.key);
      const beforeEffective = before === undefined ? (this.rows.get(change.id)![change.key] ?? null) : before;
      if (valuesEqual(beforeEffective, change.value)) continue;
      this.set(change.id, change.key, change.value);
      step.push({ id: change.id, key: change.key, before, after: this.current(change.id, change.key) });
    }
    if (step.length === 0) return 0;
    this.undoStack.push(step);
    this.redoStack = [];
    this.notify(step.map((s) => s.id));
    return step.length;
  }

  undo(): boolean {
    const step = this.undoStack.pop();
    if (!step) return false;
    for (const s of [...step].reverse()) this.set(s.id, s.key, s.before);
    this.redoStack.push(step);
    this.notify(step.map((s) => s.id));
    return true;
  }

  redo(): boolean {
    const step = this.redoStack.pop();
    if (!step) return false;
    for (const s of step) this.set(s.id, s.key, s.after);
    this.undoStack.push(step);
    this.notify(step.map((s) => s.id));
    return true;
  }

  /** Drops every pending edit (or those of one item). Not undoable. */
  discard(id?: string): void {
    const ids = id === undefined ? [...this.edits.keys()] : [id];
    for (const i of ids) this.edits.delete(i);
    this.undoStack = [];
    this.redoStack = [];
    this.notify(ids);
  }

  /** Edits per item, with the loaded values they were made against: the input of a save. */
  itemEdits(ids?: Iterable<string>): ItemEdits[] {
    const wanted = ids ? new Set(ids) : null;
    const result: ItemEdits[] = [];
    for (const [id, edits] of this.edits) {
      if (wanted && !wanted.has(id)) continue;
      const row = this.rows.get(id)!;
      const original: Record<string, CellValue> = {};
      const values: Record<string, CellValue> = {};
      for (const [key, value] of edits) {
        original[key] = row[key] ?? null;
        values[key] = value;
      }
      result.push({ id, original, values });
    }
    return result;
  }

  /**
   * After a successful save: the saved values become the loaded values, so
   * those edits are no longer pending. An edit made to the same field while
   * the save ran stays pending. Undo history is cleared, because undoing past
   * a save would silently create new edits.
   */
  markSaved(id: string, saved: Readonly<Record<string, CellValue>>): void {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, { ...row, ...saved } as GridRow);
    const edits = this.edits.get(id);
    for (const [key, value] of Object.entries(saved)) {
      if (edits?.has(key) && valuesEqual(edits.get(key) ?? null, value)) edits.delete(key);
    }
    if (edits && edits.size === 0) this.edits.delete(id);
    this.undoStack = [];
    this.redoStack = [];
    this.notify([id]);
  }

  /**
   * After a conflict: takes the server's current values as the loaded values,
   * keeping the edits, so saving again deliberately overwrites them.
   */
  rebase(id: string, current: Readonly<Record<string, CellValue>>): void {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, { ...row, ...current } as GridRow);
    const edits = this.edits.get(id);
    for (const [key, value] of Object.entries(current)) {
      if (edits?.has(key) && valuesEqual(edits.get(key) ?? null, value)) edits.delete(key);
    }
    if (edits && edits.size === 0) this.edits.delete(id);
    this.notify([id]);
  }

  serialize(): PersistedEdits {
    const out: PersistedEdits = {};
    for (const edit of this.itemEdits()) out[edit.id] = { original: { ...edit.original }, values: { ...edit.values } };
    return out;
  }

  /**
   * Restores edits saved by `serialize`, for rows that are loaded. An edit is
   * dropped when the field's loaded value no longer matches what it was made
   * against (someone changed it meanwhile). Returns how many were restored
   * and dropped.
   */
  restore(persisted: PersistedEdits): { restored: number; dropped: number } {
    let restored = 0;
    let dropped = 0;
    const changed: string[] = [];
    for (const [id, item] of Object.entries(persisted)) {
      const row = this.rows.get(id);
      if (!row) continue;
      for (const [key, value] of Object.entries(item.values)) {
        if (!columnByKey(key)?.editable) continue;
        if (valuesEqual(row[key] ?? null, item.original[key] ?? null)) {
          this.set(id, key, value);
          restored++;
          changed.push(id);
        } else {
          dropped++;
        }
      }
    }
    this.notify(changed);
    return { restored, dropped };
  }
}
