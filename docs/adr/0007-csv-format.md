# CSV format

- Columns are matched by header name, not position: the field's key (`OfficialRating`), which is what export writes, or the title the grid shows (`Rating`). Unknown columns and columns that cannot be edited (Type, Series, Path…) are ignored, and a missing column leaves that field untouched. `Id` is the key; a row whose Id is not among the loaded items is reported and skipped.
- **An empty cell means "leave unchanged"** (decided with the user). `<clear>` empties a field. So exporting and re-importing a file is a no-op.
- Files are UTF-8 with a BOM and CRLF line ends. Export offers comma or semicolon: comma-delimited files write decimals as `7.8`, semicolon-delimited files (Danish/European Excel) as `7,8`. Import detects comma, semicolon or tab (never `|`, the list separator) and accepts both decimal forms.
- Multi-value fields are joined with `|`; a value that itself contains `|` cannot round-trip. Dates are `YYYY-MM-DD`, taken from the stored date without a time-zone shift. Import accepts no other date form: `10-11-2026` means 10 November in Denmark and is ambiguous elsewhere, so such a cell is reported and left unchanged. People are left out.
- **Formulas.** Metadata comes from the internet, so a title starting with `=`, `+`, `-` or `@` could run as a formula when the file is opened in a spreadsheet. Export writes such text with a leading `'`, and import removes a `'` in front of those characters, so files still round-trip exactly. The cost: a value that really starts with `'=` loses its apostrophe on import.

## Import

Importing never writes to the server. It works against the loaded items and turns the file into a **dry run**: per column, how many cells would change; every change as *now → from the file*; values that do not fit (reported per cell, the rest of the row still counts); rows for items that are not loaded. Applying makes ordinary edits, one undoable step, saved with the safe save (ADR 0005) like any other.

Because a file holds every value as it was when exported, a column can also undo a change made on the server since. The dry run therefore lets the person untick columns, and ticks only columns that would change something. Importing straight to the server was rejected for this reason and because it would bypass review, undo and the save dialog's cascade warning.
