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
A pending change to one field of one item, not yet saved.
_Avoid_: Change, dirty cell

**Safe save**:
Writing edits by re-reading the item, applying only its edits, and sending the whole item back, so nothing else changes.
_Avoid_: Update, apply

**Lock**:
A per-field mark that stops the server's metadata refresh from overwriting a field; `LockData` locks the whole item.

**Cascade**:
The server copying a folder's rating, tags or lock state down to the items inside it when the folder is saved.

**Dashboard session**:
The signed-in administrator's session, borrowed from the dashboard page that hosts the app.
_Avoid_: Host token

**Standalone session**:
A session the app signed in itself, when opened outside the dashboard.
