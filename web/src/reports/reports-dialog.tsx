import Papa from 'papaparse';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BOM, csvFilename, type CsvDelimiter } from '../csv/csv-format';
import { downloadText } from '../csv/download';
import type { GridRow } from '../grid/columns';
import type { BaseItemDto } from '../jellyfin/types';
import type { Session } from '../session/session';
import { Modal } from '../ui/modal';
import { fieldReport, loadPeople, peopleReport, reportRows, type Report, type ReportField } from './reports';

type Props = {
  session: Session;
  /** The rows the grid shows (filters applied), with unsaved changes. */
  rows: readonly GridRow[];
  label: string;
  delimiter: CsvDelimiter;
  onClose: () => void;
};

const FIELDS: { key: ReportField; label: string }[] = [
  { key: 'Genres', label: 'Genres' },
  { key: 'Tags', label: 'Tags' },
  { key: 'Studios', label: 'Studios' },
  { key: 'People', label: 'People' },
  { key: 'ProductionYear', label: 'Years' },
];

const SHOWN_VALUES = 2000;

/** Distinct genres, tags, studios, people or years over the shown rows, with counts. */
export function ReportsDialog({ session, rows, label, delimiter, onClose }: Props) {
  const [field, setField] = useState<ReportField>('Genres');
  const [order, setOrder] = useState<'count' | 'value'>('count');
  const [people, setPeople] = useState<BaseItemDto[] | null>(null);
  const [peopleProgress, setPeopleProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef<AbortController | null>(null);

  useEffect(() => () => loading.current?.abort(), []);

  async function fetchPeople() {
    const controller = new AbortController();
    loading.current = controller;
    setError(null);
    setPeopleProgress(0);
    try {
      const items = await loadPeople(session.client, session.userId, rows.map((r) => r.Id), setPeopleProgress, controller.signal);
      if (!controller.signal.aborted) setPeople(items);
    } catch (e) {
      if (!controller.signal.aborted) setError(`Could not load people: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (loading.current === controller) loading.current = null;
      setPeopleProgress(null);
    }
  }

  let report: Report | null = field === 'People' ? (people ? peopleReport(people) : null) : fieldReport(rows, field);
  if (report && order === 'value') {
    report = { ...report, values: [...report.values].sort((a, b) => a.value.localeCompare(b.value, undefined, { sensitivity: 'base', numeric: true })) };
  }
  const variants = report?.values.filter((v) => v.otherSpellings.length > 0).length ?? 0;
  const title = FIELDS.find((f) => f.key === field)?.label ?? field;

  function exportReport() {
    if (!report) return;
    const csv = Papa.unparse(reportRows(report), { delimiter, newline: '\r\n' });
    downloadText(csvFilename(`${label} ${title}`, new Date()), `${BOM}${csv}\r\n`, 'text/csv;charset=utf-8');
  }

  return (
    <Modal title="Reports" onClose={onClose} wide>
      <div class="form">
        <div class="row">
          <label>
            Report
            <select value={field} onChange={(e) => setField(e.currentTarget.value as ReportField)}>
              {FIELDS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Order
            <select value={order} onChange={(e) => setOrder(e.currentTarget.value as 'count' | 'value')}>
              <option value="count">Most items first</option>
              <option value="value">A to Z</option>
            </select>
          </label>
          <span class="spacer" />
          <button type="button" disabled={!report || report.values.length === 0} onClick={exportReport}>
            Export CSV
          </button>
        </div>

        {field === 'People' && !people && (
          <p>
            People are not part of the grid, so they are fetched for the {rows.length} shown items.{' '}
            {peopleProgress === null ? (
              <button type="button" disabled={rows.length === 0} onClick={() => void fetchPeople()}>
                Load people
              </button>
            ) : (
              <>
                Loading {peopleProgress} / {rows.length}…{' '}
                <button type="button" onClick={() => loading.current?.abort()}>
                  Cancel
                </button>
              </>
            )}
          </p>
        )}
        {error && <p class="error">{error}</p>}

        {report && (
          <>
            <p class="muted">
              {report.values.length} distinct {title.toLowerCase()} across {report.total} shown items; {report.missing}{' '}
              {report.missing === 1 ? 'item has' : 'items have'} none.
              {variants > 0 ? ` ${variants} ${variants === 1 ? 'value is' : 'values are'} spelled in more than one way.` : ''} Unsaved
              changes are included.
            </p>
            <div class="scroll tall">
              <table class="runs">
                <thead>
                  <tr>
                    <th>{field === 'ProductionYear' ? 'Year' : 'Value'}</th>
                    <th class="num">Items</th>
                    <th>{field === 'People' ? 'Roles' : 'Also spelled'}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.values.slice(0, SHOWN_VALUES).map((v) => (
                    <tr key={v.value} class={v.otherSpellings.length > 0 ? 'variant' : undefined}>
                      <td>{v.value}</td>
                      <td class="num">{v.count}</td>
                      <td>{field === 'People' ? (v.roles ?? []).join(', ') : v.otherSpellings.map((s) => `“${s}”`).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.values.length > SHOWN_VALUES && <p class="muted">and {report.values.length - SHOWN_VALUES} more; export the report to see them all.</p>}
            </div>
          </>
        )}
        <div class="actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
