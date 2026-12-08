# Web stack: Preact, Tabulator, Papa Parse

The app is TypeScript, Vite and Preact. The grid is **Tabulator 6.7** (MIT): virtual DOM rendering, range selection (`selectableRange`, which works only with the virtual renderer), clipboard range copy/paste, range fill and the `list` editor with `multiselect` are all in the free edition. CSV parsing and writing is **Papa Parse 5.7**. `@jellyfin/sdk` is used for its type definitions only; requests go through our own thin `fetch` client, so axios is not bundled.

## Considered Options

- **AG Grid Community**: range selection and clipboard are Enterprise-only.
- **RevoGrid**: undo/redo, Excel clipboard and CSV import are in the paid Pro edition.
- **Handsontable**: proprietary licence; v19 rejects the old non-commercial key.

## Consequences

- Tabulator's `list` editor cannot combine `multiselect` with `autocomplete` or `freetext`. Genre, tag and studio cells therefore pick from values already in the library; a new value comes in through Bulk edit or by pasting `a|b|c` into cells.
- Tabulator's own `history` is off. Pending edits live in our edit store, which is the single source of undo/redo, validation and what is saved; the grid only displays it and reports what was typed, pasted, filled or cleared. Tabulator writes into the row objects it is given, so the store hands it copies.
- Custom formatters return text nodes, never strings: Tabulator inserts a returned string as HTML, and metadata comes from the internet.
