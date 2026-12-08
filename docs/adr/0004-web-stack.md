# Web stack: Preact, Tabulator, Papa Parse

The app is TypeScript, Vite and Preact. The grid is **Tabulator 6.7** (MIT): virtual DOM rendering, range selection (`selectableRange`, which works only with the virtual renderer), clipboard range copy/paste, range fill, `history` undo/redo and the `list` editor with `multiselect` are all in the free edition. CSV parsing and writing is **Papa Parse 5.7**. `@jellyfin/sdk` is used for its type definitions only; requests go through our own thin `fetch` client, so axios is not bundled.

## Considered Options

- **AG Grid Community**: range selection and clipboard are Enterprise-only.
- **RevoGrid**: undo/redo, Excel clipboard and CSV import are in the paid Pro edition.
- **Handsontable**: proprietary licence; v19 rejects the old non-commercial key.
