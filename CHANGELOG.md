# Changelog

Versions follow [semantic versioning](https://semver.org); the plugin's four-part version is this plus `.0`. Each release's notes, in the plugin catalogue and on GitHub, come from its section here.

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
