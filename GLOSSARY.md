# Metadata Grid

A Jellyfin server plugin that lets an administrator review and change the metadata of many library items at once, in a spreadsheet-style grid and through CSV files.

## Language

**Library**:
A top-level media collection on the server (Movies, Shows, Collections…), as the signed-in user sees it.
_Avoid_: View, collection folder

**Folder**:
An item that contains other items and narrows what the grid lists, such as a Series, a Season or a BoxSet.
_Avoid_: Parent, container

**Item**:
One thing on the server whose metadata can be edited: a movie, series, season, episode, collection, album or track.
_Avoid_: Row, record, media

**Field**:
One piece of an item's metadata, named as the server names it (`Name`, `PremiereDate`, `Genres`…).
_Avoid_: Property, attribute, column (a column is how a field is shown)

**Edit**:
A pending change to one field of one item, not yet saved. Shown to people as an "unsaved change".
_Avoid_: Dirty cell

**Bulk edit**:
Adding or removing genres, tags or studios on many items at once, as one edit per item.
_Avoid_: Batch update

**Import**:
Reading a CSV file into edits on the loaded items, after a dry run that shows each change. Nothing is saved by importing.
_Avoid_: Upload, sync

**Dry run**:
Working out and showing what an import would change, without changing anything.
_Avoid_: Preview, simulation

**Copy to children**:
Copying fields from a folder to the items inside it, as edits.
_Avoid_: Inherit, propagate (the server's own copying is a cascade)

**Report**:
The distinct values of one field across items, with how many items have each.
_Avoid_: Statistics, summary

**Safe save**:
Writing edits by re-reading the item, applying only its edits, and sending the whole item back, so nothing else changes.
_Avoid_: Update, apply

**Conflict**:
An edited field whose value on the server changed after it was loaded. A save skips the item and reports it rather than overwrite the other change; saving again overwrites.
_Avoid_: Collision, stale edit

**Backup**:
An item exactly as the server returned it immediately before a save wrote it.
_Avoid_: Snapshot, undo

**Lock**:
A per-field mark that stops the server's metadata refresh from overwriting a field; `LockData` locks the whole item.

**Cascade**:
The server copying a folder's rating, tags or lock state down to the items inside it when the folder is saved.

**Dashboard session**:
The signed-in administrator's session, borrowed from the dashboard page that hosts the app.
_Avoid_: Host token

**Standalone session**:
A session the app signed in itself, when opened outside the dashboard.
