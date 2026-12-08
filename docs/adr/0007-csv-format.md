# CSV format

- Columns are matched by header name, not position; unknown columns are ignored and a missing column leaves that field untouched. `Id` is the key; a row whose Id is not on the server is reported and skipped.
- **An empty cell means "leave unchanged"** (decided with the user). Clearing a field will need an explicit token, proposed as `<clear>`. So exporting and re-importing a file is a no-op.
- Files are UTF-8 with a BOM and CRLF line ends. Export offers comma or semicolon: comma-delimited files write decimals as `7.8`, semicolon-delimited files (Danish/European Excel) as `7,8`. Import detects the delimiter and accepts both decimal forms.
- Multi-value fields are joined with `|`; a value that itself contains `|` cannot round-trip and will be flagged on import. Dates are `YYYY-MM-DD`, taken from the stored date without a time-zone shift. People are left out of v1.

## Open question

Cells that start with `=`, `+`, `-` or `@` are written as-is, so a hostile title from a metadata provider could act as a spreadsheet formula. Prefixing them with `'` would break exact round-trips; decide before CSV import ships.
