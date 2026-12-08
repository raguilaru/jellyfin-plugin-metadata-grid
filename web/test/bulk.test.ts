import { describe, expect, it } from 'vitest';
import { bulkListChanges, preferKnownSpelling, splitBulkInput } from '../src/edits/bulk';
import type { GridRow } from '../src/grid/columns';

const rows: GridRow[] = [
  { Id: 'a', Tags: ['danish', 'Favourite'] },
  { Id: 'b', Tags: [] },
  { Id: 'c', Tags: null },
];

describe('bulkListChanges', () => {
  it('adds values that a row does not have yet, ignoring case', () => {
    expect(bulkListChanges(rows, 'Tags', 'add', ['favourite', 'Watched'])).toEqual([
      { id: 'a', key: 'Tags', value: ['danish', 'Favourite', 'Watched'] },
      { id: 'b', key: 'Tags', value: ['favourite', 'Watched'] },
      { id: 'c', key: 'Tags', value: ['favourite', 'Watched'] },
    ]);
  });

  it('removes values in any case, and skips rows without them', () => {
    expect(bulkListChanges(rows, 'Tags', 'remove', ['FAVOURITE'])).toEqual([{ id: 'a', key: 'Tags', value: ['danish'] }]);
  });

  it('does nothing for no values', () => {
    expect(bulkListChanges(rows, 'Tags', 'add', ['  '])).toEqual([]);
  });
});

describe('splitBulkInput', () => {
  it('splits on commas and pipes, trims and drops duplicates', () => {
    expect(splitBulkInput(' Drama, comedy | drama ,, ')).toEqual(['Drama', 'comedy']);
  });
});

describe('preferKnownSpelling', () => {
  it('uses the spelling already in the library, and keeps new values as typed', () => {
    expect(preferKnownSpelling(['Danish', 'New Tag'], ['danish', 'Other'])).toEqual(['danish', 'New Tag']);
  });
});
