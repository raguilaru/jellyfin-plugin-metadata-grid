import Papa from 'papaparse';
import { BOM, type CsvDelimiter } from '../csv/csv-format';
import type { SaveLogEntry } from './save-runner';

/** The save log as a spreadsheet: one row per item. */
export function saveLogToCsv(log: readonly SaveLogEntry[], delimiter: CsvDelimiter): string {
  const rows = log.map((e) => ({ Time: e.at, Item: e.name, Id: e.id, Status: e.status, Fields: e.fields.join('|'), Message: e.message }));
  return BOM + Papa.unparse(rows, { delimiter, newline: '\r\n', columns: ['Time', 'Item', 'Id', 'Status', 'Fields', 'Message'] });
}
