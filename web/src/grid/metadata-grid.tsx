import { useEffect, useRef } from 'preact/hooks';
import {
  TabulatorFull as Tabulator,
  type CellComponent,
  type ColumnDefinition,
  type Options,
  type RowComponent,
} from 'tabulator-tables';
import 'tabulator-tables/dist/css/tabulator_midnight.min.css';
import type { CellChange, EditStore } from '../edits/edit-store';
import { columnByKey, displayValue, matchesFilter, parseForColumn, type CellValue, type ColumnDef, type GridRow } from './columns';
import type { EditorOptions, Option } from './editor-options';

/** What the rest of the app may ask of the grid. */
export type GridHandle = {
  /** Rows as currently filtered and sorted, with pending edits applied. */
  getActiveRows(): GridRow[];
  /** Ids of the rows touched by the selected cell ranges. */
  getSelectedRowIds(): string[];
  /** Ids of the rows currently shown (after filters). */
  getActiveRowIds(): string[];
};

type Props = {
  store: EditStore;
  columns: readonly ColumnDef[];
  /** Whether cells can be edited (administrators only). */
  editable: boolean;
  options: EditorOptions;
  onReady?: (handle: GridHandle | null) => void;
  onActiveCountChange?: (count: number) => void;
  /** Values that were typed or pasted but not accepted, with the reason. */
  onRejected?: (messages: string[]) => void;
};

type RawChange = { id: string; key: string; raw: unknown };

function compareDisplay(a: CellValue, b: CellValue): number {
  return displayValue(a).localeCompare(displayValue(b), undefined, { sensitivity: 'base', numeric: true });
}

/** Metadata comes from the internet: render it as text, never as HTML. */
function textNode(text: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

function optionValues(options: Option[]): { label: string; value: string }[] {
  return options.map((o) => ({ label: o.label, value: o.value }));
}

function editorFor(c: ColumnDef, options: EditorOptions): Partial<ColumnDefinition> {
  const pick = (choices: Option[]) =>
    ({
      editor: 'list',
      editorParams: {
        values: optionValues(choices),
        autocomplete: true,
        freetext: true,
        allowEmpty: true,
        listOnEmpty: true,
        clearable: true,
      },
    }) as Partial<ColumnDefinition>;

  if (c.key === 'OfficialRating' || c.key === 'CustomRating') return options.ratings.length ? pick(options.ratings) : { editor: 'input' };
  if (c.key === 'PreferredMetadataLanguage') return options.languages.length ? pick(options.languages) : { editor: 'input' };
  if (c.key === 'PreferredMetadataCountryCode') return options.countries.length ? pick(options.countries) : { editor: 'input' };

  switch (c.kind) {
    case 'list':
      return {
        editor: 'list',
        editorParams: {
          multiselect: true,
          listOnEmpty: true,
          clearable: true,
          sort: 'asc',
          valuesLookup: (cell: CellComponent) => {
            const current = (cell.getValue() as string[] | null) ?? [];
            const known = options.lists[c.key] ?? [];
            return [...new Set([...known, ...current])];
          },
        },
      } as Partial<ColumnDefinition>;
    case 'longText':
      return { editor: 'textarea', editorParams: { verticalNavigation: 'editor' } } as Partial<ColumnDefinition>;
    case 'boolean':
      return { editor: 'tickCross' };
    case 'date':
      return { editor: 'date' };
    case 'integer':
      return { editor: 'number', editorParams: { step: 1 } } as Partial<ColumnDefinition>;
    case 'decimal':
      return { editor: 'number', editorParams: { step: 0.1 } } as Partial<ColumnDefinition>;
    default:
      return { editor: 'input' };
  }
}

export function toTabulatorColumn(
  c: ColumnDef,
  store: EditStore | null,
  editable: boolean,
  options: EditorOptions,
): ColumnDefinition {
  const markEdited = (cell: CellComponent) => {
    const id = (cell.getRow().getData() as GridRow).Id;
    cell.getElement().classList.toggle('cell-edited', store?.isEdited(id, c.key) ?? false);
  };
  const base: ColumnDefinition = {
    title: c.title,
    field: c.key,
    width: c.width,
    ...(c.kind === 'boolean'
      ? {}
      : {
          headerFilter: 'input',
          headerFilterPlaceholder: 'Filter',
          headerFilterFunc: (headerValue: string, rowValue: CellValue) => matchesFilter(rowValue, headerValue),
        }),
    ...(editable && c.editable ? editorFor(c, options) : {}),
  };
  switch (c.kind) {
    case 'list':
      return {
        ...base,
        formatter: (cell) => {
          markEdited(cell);
          return textNode(displayValue(cell.getValue() as CellValue));
        },
        sorter: (a: CellValue, b: CellValue) => compareDisplay(a, b),
        tooltip: (_event, cell) => displayValue(cell.getValue() as CellValue),
        accessorClipboard: (value: CellValue) => (Array.isArray(value) ? value.join('|') : value),
      };
    case 'boolean':
      return {
        ...base,
        formatter: (cell) => {
          markEdited(cell);
          return textNode(cell.getValue() === true ? '✓' : '');
        },
        hozAlign: 'center',
      };
    default:
      return {
        ...base,
        formatter: (cell) => {
          markEdited(cell);
          return textNode(displayValue(cell.getValue() as CellValue));
        },
        ...(c.kind === 'integer' || c.kind === 'decimal'
          ? { sorter: 'number' as const, hozAlign: 'right' as const }
          : { sorter: (a: CellValue, b: CellValue) => compareDisplay(a, b) }),
        ...(c.kind === 'longText' ? { tooltip: true } : {}),
      };
  }
}

function rowId(row: RowComponent): string {
  return (row.getData() as GridRow).Id;
}

/**
 * The Tabulator grid. Virtual DOM rendering, range selection, range copy,
 * and for administrators: editors, range paste, fill handle and Delete to
 * clear. The EditStore is the source of truth: every change the grid reports
 * is parsed, validated and applied there as one undoable step, and the rows
 * are then redrawn from the store, which also reverts rejected values.
 */
export function MetadataGrid({ store, columns, editable, options, onReady, onActiveCountChange, onRejected }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onActiveCountChange, onRejected });
  callbacks.current = { onReady, onActiveCountChange, onRejected };

  useEffect(() => {
    if (!host.current) return;
    let built = false;
    let pending: RawChange[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const options_: Options = {
      data: store.effectiveRows() as unknown as Options['data'],
      index: 'Id',
      height: '100%',
      layout: 'fitData',
      renderVertical: 'virtual',
      placeholder: 'No items. Pick a library and load it.',
      selectableRange: 1,
      selectableRangeColumns: false,
      selectableRangeRows: true,
      selectableRangeClearCells: false,
      selectableRangeFill: editable,
      editTriggerEvent: 'dblclick',
      clipboard: editable ? true : 'copy',
      clipboardCopyRowRange: 'range',
      clipboardCopyStyled: false,
      clipboardCopyConfig: { rowHeaders: false, columnHeaders: false },
      clipboardPasteParser: 'range',
      clipboardPasteAction: 'range',
      history: false,
      rowHeader: {
        resizable: false,
        frozen: true,
        width: 48,
        hozAlign: 'center',
        formatter: 'rownum',
        cssClass: 'range-header-col',
        headerSort: false,
      },
      columnDefaults: { headerHozAlign: 'left', resizable: 'header' },
      columns: columns.filter((c) => c.inGrid).map((c) => toTabulatorColumn(c, store, editable, options)),
    } as Options;
    const table = new Tabulator(host.current, options_);

    function redraw(ids: Iterable<string>) {
      if (!built) return;
      const list = [...ids];
      void table.updateData(store.effectiveRows(list) as unknown as Record<string, unknown>[]).then(() => {
        for (const id of list) table.getRow(id)?.reformat();
      });
    }

    function flush() {
      flushTimer = null;
      const batch = pending;
      pending = [];
      const changes: CellChange[] = [];
      const rejected = new Set<string>();
      for (const change of batch) {
        const column = columnByKey(change.key);
        if (!column) continue;
        if (!column.editable) {
          rejected.add(`${column.title} cannot be edited.`);
          continue;
        }
        const parsed = parseForColumn(column, change.raw);
        if (parsed.ok) changes.push({ id: change.id, key: change.key, value: parsed.value });
        else rejected.add(parsed.error);
      }
      store.apply(changes);
      // Redraw every touched row from the store: normalizes accepted values
      // and puts back the store's value where a change was rejected or the
      // column is not editable (range paste writes to any column).
      redraw(new Set(batch.map((c) => c.id)));
      if (rejected.size > 0) callbacks.current.onRejected?.([...rejected]);
    }

    function queue(changes: RawChange[]) {
      pending.push(...changes);
      flushTimer ??= setTimeout(flush, 0);
    }

    table.on('tableBuilt', () => {
      built = true;
      callbacks.current.onReady?.({
        getActiveRows: () => table.getData('active') as unknown as GridRow[],
        getActiveRowIds: () => table.getRows('active').map(rowId),
        getSelectedRowIds: () => [
          ...new Set(table.getRanges().flatMap((range) => ((range.getRows() ?? []) as RowComponent[]).map(rowId))),
        ],
      });
      callbacks.current.onActiveCountChange?.(table.getDataCount('active'));
    });
    table.on('dataFiltered', (_filters, rows) => callbacks.current.onActiveCountChange?.(rows.length));

    if (editable) {
      table.on('cellEdited', (cell) => queue([{ id: rowId(cell.getRow()), key: cell.getField(), raw: cell.getValue() }]));
      table.on('rangeEdited' as never, ((range: { getCells(): CellComponent[][] }) => {
        queue(range.getCells().flat().map((cell) => ({ id: rowId(cell.getRow()), key: cell.getField(), raw: cell.getValue() })));
      }) as never);
      table.on('clipboardPasted', (_clipboard, rowData, rows) => {
        const data = rowData as unknown as Record<string, unknown>[];
        const changes: RawChange[] = [];
        (rows as RowComponent[]).forEach((row, i) => {
          const values = data[i % data.length] ?? {};
          for (const [key, raw] of Object.entries(values)) changes.push({ id: rowId(row), key, raw });
        });
        queue(changes);
      });
    }

    // Delete/Backspace clears the selected cells, as one undoable step.
    const onKeyDown = (event: KeyboardEvent) => {
      if (!editable || (event.key !== 'Delete' && event.key !== 'Backspace')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const cells = table.getRanges().flatMap((range) => range.getCells().flat());
      if (cells.length === 0) return;
      event.preventDefault();
      queue(cells.map((cell) => ({ id: rowId(cell.getRow()), key: cell.getField(), raw: null })));
    };
    host.current.addEventListener('keydown', onKeyDown);
    const hostElement = host.current;

    const unsubscribe = store.subscribe((ids) => redraw(ids));

    return () => {
      unsubscribe();
      if (flushTimer) clearTimeout(flushTimer);
      hostElement.removeEventListener('keydown', onKeyDown);
      callbacks.current.onReady?.(null);
      table.destroy();
    };
  }, [store, columns, editable, options]);

  return <div class="grid-host" ref={host} tabIndex={-1} />;
}
