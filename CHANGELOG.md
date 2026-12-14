# Changelog

Versions follow [semantic versioning](https://semver.org); the plugin's four-part version is this plus `.0`. Each release's notes, in the plugin catalogue and on GitHub, come from its section here.

## 0.4.0 - 2026-12-14

- Locked (the whole-item lock that makes metadata refreshes skip an item) can be edited in the grid and imported from CSV (`TRUE`/`FALSE`, `yes`/`no`, `1`/`0`). Locking a series, season, album or collection also locks everything inside it; the save dialog lists all such folders in one warning before saving.
- Import CSV: a new opt-in *Treat empty cells as clear* checkbox empties fields from empty cells, shown in the dry run like any other change. It is off by default, so an empty cell still leaves a field unchanged, and the dry run now says how many empty cells were left unchanged and how to empty a field (`<clear>`).

## 0.3.0 - 2026-12-08

- Import CSV: bring back a file exported from the app and edited in a spreadsheet. A dry run shows every change before anything happens; rows are matched by Id, an empty cell leaves a field unchanged and `<clear>` empties it. The changes become unsaved changes, saved like any other.
- Copy to children: copy genres, ratings, studios and other fields from a series, season, album or the loaded folder to the items inside it.
- Reports: the distinct genres, tags, studios, people or years of the shown items, with counts and values spelled more than one way. Exportable as CSV.
- CSV export: text that a spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) is written with a leading `'`; import removes it again.

## 0.2.1 - 2026-12-08

- Fix: saving an item that has trickplay images (scrubbing thumbnails) failed with HTTP 500 and changed nothing. Saves now leave out the display-only fields the server never reads.
- Plugin icon, shown in the plugin catalogue and the dashboard's plugin list.

## 0.2.0 - 2026-12-08

- Edit metadata in the grid: double-click a cell, paste a range from a spreadsheet, drag the fill handle, or press Delete to clear. Values that do not fit are refused with a message.
- Bulk add or remove genres, tags and studios on the selected or shown rows.
- Undo and redo; unsaved changes are highlighted and kept in the browser across reloads.
- Safe save: each item is re-read just before it is written and only the edited fields change. Items changed on the server since loading are skipped and reported. Edited fields are locked by default. A backup of every item is kept in the browser and can be downloaded.
- The save dialog warns when the server will also change other items (series ratings and tags reach their seasons and episodes).

## 0.1.0 - 2026-12-08

- Metadata Grid page in the admin dashboard: pick a library or folder and item types, browse them in a grid with per-column filters and sorting, copy ranges.
- Export the shown rows to CSV (comma, or semicolon with decimal comma for Excel in much of Europe).
