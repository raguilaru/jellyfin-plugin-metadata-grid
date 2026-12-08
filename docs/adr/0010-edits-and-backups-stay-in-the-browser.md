# Pending edits and backups stay in the browser

Pending edits are kept in the browser's localStorage, per server and user, so a reload or a crash does not lose work; they come back when the same items are loaded again, unless the field changed on the server meanwhile. Backups taken before each save, and each save's log, are kept in the browser's IndexedDB for the last 30 saves and can be downloaded as JSON and CSV. If IndexedDB is unavailable (a private window, for instance), saving is turned off rather than writing without a backup.

## Considered Options

- **On the server, through the plugin**: backups would survive clearing the browser and be visible from any machine, but the plugin would need its own write API, storage and clean-up, and a bug in it could hurt the server. The plugin stays a file server for the app; restoring from a backup is a later feature.

## Consequences

- Edits and backups made in one browser are not visible in another, and the dashboard page and dev mode (different origins) keep separate copies.
- Clearing site data deletes pending edits and backups; the save dialog offers the backup download right after each save.
