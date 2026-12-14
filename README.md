# Jellyfin Metadata Grid

<img src="assets/icon.png" alt="Metadata Grid icon: a spreadsheet with a selected cell and a mouse pointer" width="480">

A Jellyfin **12.x** server plugin that gives administrators a browser-based, spreadsheet-style bulk metadata editor: a grid of library items you can edit, CSV export and import, and reports of the genres, tags, studios, people and years in use.

It exists because the desktop tool it replaces lost data on every save. This plugin's rule is the opposite: a save changes only the fields you edited, on the items you edited, and nothing else ([ADR 0005](docs/adr/0005-safe-save.md)).

## Status

| Milestone | Scope | State |
| --- | --- | --- |
| 1 | Plugin with embedded app, standalone sign-in, library/folder picker, read-only grid, CSV export, CI | done |
| 2 | Editing in the grid with undo; bulk add/remove of genres, tags and studios; safe save with conflict checks, locks and backups | done |
| 3 | CSV import with a before/after diff and a dry run; copy a folder's metadata to its children; reports (distinct genres, tags, studios, people, years) | done |
| 4 | Release packaging and a plugin repository on GitHub Pages | done (v0.2.0) |

## Installing

Requires a **Jellyfin 12.x** server and an administrator account. In short: **Dashboard → Plugins → Manage Repositories → New Repository**, add

```
https://raguilaru.github.io/jellyfin-plugin-metadata-grid/manifest.json
```

then install **Metadata Grid** from **Plugins → Available** and restart the server. The [install guide](docs/install.md) has the details, a manual install from a release zip (Docker, Raspberry Pi, Linux, Windows, macOS), uninstalling and troubleshooting.

## Using it

Once installed, the plugin adds **Metadata Grid** to the dashboard sidebar under Plugins. The page frames the app and hands it your admin session, so there is nothing to sign in to ([ADR 0003](docs/adr/0003-dashboard-page-frames-an-embedded-app.md)).

In the app:

1. Pick a **library**, optionally narrow it to a **folder** (a series, season or collection), and tick the item **types** to list.
2. **Load items.** The grid filters per column (type in the header), sorts, and copies selected ranges with Ctrl/⌘+C.
3. **Export CSV** writes the rows currently shown, with unsaved changes. Choose *Comma, 7.8* or *Semicolon, 7,8* (what Excel expects in Denmark and much of Europe). See [ADR 0007](docs/adr/0007-csv-format.md) for the format.
4. **Reports…** lists the distinct genres, tags, studios, people or years of the shown rows, with how many items have each, and flags values spelled more than one way (`Drama` and `drama`). Export a report as CSV.

### Editing (administrators)

- **Double-click** a cell to edit it. Select a range and **paste** (cells copied from a spreadsheet work; separate several genres, tags or studios with `|`), drag the **fill handle** at the range's corner, or press **Delete** to clear. Values that do not fit a column (a year of `abc`, a rating of 11) are refused with a message.
- **Locked** is the whole-item lock: a metadata refresh skips a locked item entirely (no NFO, no online providers; images only on *Replace images*). Locking or unlocking a series, season, album or collection does the same to everything inside it, and the save dialog warns about it. The per-field locks are set by Save (below).
- **Bulk edit…** adds or removes genres, tags or studios on the selected rows or on all shown rows.
- **Copy to children…** copies chosen fields (genres, rating, studios…) from a folder to the items inside it: from the loaded folder to the shown rows, or from selected series, seasons and albums to their loaded episodes and tracks. Genres, tags and studios can be added to each item's own or replace them; a field the folder has no value for is left alone.
- **Import CSV…** reads a file exported from the app and edited in a spreadsheet. Rows are matched by `Id` and columns by name; an empty cell leaves a field unchanged and `<clear>` empties it; tick *Treat empty cells as clear* to have empty cells empty their fields instead (not Name or Locked). Locked accepts `TRUE`/`FALSE`, `yes`/`no` or `1`/`0`. A dry run shows every change (now → from the file), values that do not fit, and rows for items that are not loaded; untick a column to leave it out. Applying makes unsaved changes, saved like any other.
- Edited cells are highlighted until saved. **Undo**/**Redo** (Ctrl/⌘+Z, Ctrl/⌘+Shift+Z) step through edits; **Discard** drops them all. Unsaved edits are kept in this browser, so a reload does not lose them.
- **Save…** lists what will be saved and warns when the server will also change other items (a series' rating and tags go down to its seasons and episodes). By default it **locks** the edited fields so a metadata refresh does not overwrite them.
- Each item is read fresh just before it is written, and only the edited fields change. If someone changed a field on the server since you loaded it, that item is skipped and reported; save again to overwrite. A **backup** of every item is kept in this browser before it is written: download it, and the save log, from the save dialog or from **Backups** ([ADR 0005](docs/adr/0005-safe-save.md), [ADR 0010](docs/adr/0010-edits-and-backups-stay-in-the-browser.md)).


## Development

Requirements: Node 22+, the .NET 10 SDK.

```bash
cd web
npm ci
cp .env.example .env.local   # optional: prefills the server address
npm run dev                  # http://localhost:5173
```

In dev mode the app signs in itself (username/password or Quick Connect). Jellyfin's default CORS policy allows a page on localhost to call the server directly. **Never test writes against a real library**: reads are fine, writes go to a throwaway server ([ADR 0008](docs/adr/0008-development-never-writes-to-the-real-library.md)).

```bash
cd web && npm run typecheck && npm test          # web unit tests (Vitest)
dotnet test --solution Jellyfin.Plugin.MetadataGrid.slnx   # builds web/ first, then the plugin, then C# tests
dotnet publish src/Jellyfin.Plugin.MetadataGrid -c Release -o artifacts/plugin
```

### Throwaway test server

Writes are tested against a disposable Jellyfin 12.4 in Docker (on a Mac, Colima works). It listens on 127.0.0.1:8097, keeps its data in the git-ignored `.test-server/`, and is set up with fixture movies, a series and a collection, the plugin if it is built, and a random admin password written to `.test-server/credentials.json`.

```bash
dotnet build src/Jellyfin.Plugin.MetadataGrid -c Release   # optional: the plugin to install
scripts/test-server/test-server.sh up        # create or start; `reset` starts from scratch, `down` removes it
cd web && npm run test:integration           # write tests; they refuse any server but this one
```

To click through the app against it, run the dev server and sign in to `http://127.0.0.1:8097` with the credentials from that file. The dashboard page is at `http://127.0.0.1:8097/web/#/configurationpage?name=MetadataGrid`.

### Releasing

1. Add a `## X.Y.Z` section to [CHANGELOG.md](CHANGELOG.md) (it becomes the release notes and the catalogue changelog) and set the same version in `Directory.Build.props`.
2. Merge to `main`, then tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The [Release workflow](.github/workflows/release.yml) builds and tests, publishes `metadata-grid_X.Y.Z.0.zip` as a GitHub release and adds it to `manifest.json` on the `gh-pages` branch ([ADR 0009](docs/adr/0009-releases-and-plugin-repository.md)). After the very first release, turn on GitHub Pages for the `gh-pages` branch (Settings → Pages).

To build a package locally without publishing anything:

```bash
node --test scripts/release/*.test.mjs
dotnet publish src/Jellyfin.Plugin.MetadataGrid -c Release -o artifacts/plugin
node scripts/release/package.mjs --version 0.2.0 --dll artifacts/plugin/Jellyfin.Plugin.MetadataGrid.dll \
  --out artifacts/release --source-url https://example.invalid/metadata-grid_0.2.0.0.zip
```

`dotnet build` runs `npm run build` in `web/` and embeds `web/dist` in the DLL. Pass `-p:SkipWebBuild=true` when `web/dist` is already built, as CI does.

### Layout

| Path | What |
| --- | --- |
| `src/Jellyfin.Plugin.MetadataGrid/` | C#: plugin class, dashboard page, controller serving the embedded app |
| `tests/Jellyfin.Plugin.MetadataGrid.Tests/` | C# tests: the DLL contains the web build, the controller serves it |
| `web/` | TypeScript, Vite, Preact, Tabulator, Papa Parse; `test/` unit tests, `test-integration/` write tests |
| `scripts/test-server/` | The throwaway Jellyfin for write tests, with its fixtures |
| `scripts/release/` | Release packaging: zip, `meta.json`, repository manifest; `plugin.json` holds the catalogue metadata |
| `assets/` | Plugin icon: `icon.svg` is the source, `icon.png` (1280×720) is what the catalogue shows |
| `docs/install.md` | Install guide for server owners |
| `docs/adr/` | Architecture decision records |
| `.github/workflows/` | CI |

## Licence

GPL-3.0. See [LICENSE](LICENSE).
