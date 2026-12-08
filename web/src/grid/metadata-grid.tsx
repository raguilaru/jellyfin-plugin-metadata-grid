import { useEffect, useRef } from 'preact/hooks';
import { TabulatorFull as Tabulator, type ColumnDefinition, type Options } from 'tabulator-tables';
import 'tabulator-tables/dist/css/tabulator_midnight.min.css';
import { displayValue, matchesFilter, type CellValue, type ColumnDef, type GridRow } from './columns';

/** What the rest of the app may ask of the grid. */
export type GridHandle = {
  /** Rows as currently filtered and sorted in the grid. */
  getActiveRows(): GridRow[];
};

type Props = {
  rows: readonly GridRow[];
  columns: readonly ColumnDef[];
  onReady?: (handle: GridHandle | null) => void;
  onActiveCountChange?: (count: number) => void;
};

function compareDisplay(a: CellValue, b: CellValue): number {
  return displayValue(a).localeCompare(displayValue(b), undefined, { sensitivity: 'base', numeric: true });
}

export function toTabulatorColumn(c: ColumnDef): ColumnDefinition {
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
  };
  switch (c.kind) {
    case 'list':
      return {
        ...base,
        formatter: (cell) => displayValue(cell.getValue() as CellValue),
        sorter: (a: CellValue, b: CellValue) => compareDisplay(a, b),
        tooltip: (_event, cell) => displayValue(cell.getValue() as CellValue),
        accessorClipboard: (value: CellValue) => (Array.isArray(value) ? value.join('|') : value),
      };
    case 'longText':
      return { ...base, formatter: 'plaintext', tooltip: true };
    case 'integer':
    case 'decimal':
      return { ...base, sorter: 'number', hozAlign: 'right' };
    case 'boolean':
      return {
        ...base,
        formatter: 'tickCross',
        formatterParams: { crossElement: false },
        hozAlign: 'center',
      };
    default:
      return { ...base, sorter: (a: CellValue, b: CellValue) => compareDisplay(a, b) };
  }
}

/**
 * Read-only Tabulator grid (milestone 1). Virtual DOM rendering, range
 * selection with row headers, and range copy to the clipboard. Editing,
 * history (undo/redo), paste and fill arrive with the safe-save path.
 */
export function MetadataGrid({ rows, columns, onReady, onActiveCountChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const table = useRef<Tabulator | null>(null);
  const built = useRef(false);
  const latestRows = useRef(rows);
  latestRows.current = rows;
  const callbacks = useRef({ onReady, onActiveCountChange });
  callbacks.current = { onReady, onActiveCountChange };

  useEffect(() => {
    if (!host.current) return;
    const options: Options = {
      data: [...latestRows.current] as unknown as Options['data'],
      index: 'Id',
      height: '100%',
      layout: 'fitData',
      renderVertical: 'virtual',
      placeholder: 'No items. Pick a library and load it.',
      selectableRange: 1,
      selectableRangeColumns: false,
      selectableRangeRows: true,
      clipboard: 'copy',
      clipboardCopyRowRange: 'range',
      clipboardCopyStyled: false,
      clipboardCopyConfig: { rowHeaders: false, columnHeaders: false },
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
      columns: columns.filter((c) => c.inGrid).map(toTabulatorColumn),
    } as Options;
    const instance = new Tabulator(host.current, options);
    table.current = instance;
    built.current = false;
    instance.on('tableBuilt', () => {
      built.current = true;
      // Rows may have changed while the table was building.
      void instance.replaceData([...latestRows.current] as unknown as Options['data']);
      callbacks.current.onReady?.({
        getActiveRows: () => instance.getData('active') as unknown as GridRow[],
      });
    });
    instance.on('dataFiltered', (_filters, filteredRows) => {
      callbacks.current.onActiveCountChange?.(filteredRows.length);
    });
    instance.on('dataProcessed', () => {
      callbacks.current.onActiveCountChange?.(instance.getDataCount('active'));
    });
    return () => {
      callbacks.current.onReady?.(null);
      table.current = null;
      built.current = false;
      instance.destroy();
    };
  }, [columns]);

  useEffect(() => {
    if (table.current && built.current) {
      void table.current.replaceData([...rows] as unknown as Options['data']);
    }
  }, [rows]);

  return <div class="grid-host" ref={host} />;
}
