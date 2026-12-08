# Jellyfin Metadata Grid

A Jellyfin **12.x** server plugin that gives administrators a browser-based, spreadsheet-style bulk metadata editor: a grid of library items plus CSV export and (soon) import.

It exists because the desktop tool it replaces lost data on every save. This plugin's rule is the opposite: a save changes only the fields you edited, on the items you edited, and nothing else ([ADR 0005](docs/adr/0005-safe-save.md)).

## Status

| Milestone | Scope | State |
| --- | --- | --- |
| 1 | Plugin with embedded app, standalone sign-in, library/folder picker, **read-only** grid, CSV export, CI | in progress |
| 2 | Edits through the safe-save path; bulk add/remove of genres, tags and studios; copy a folder's metadata to its children | planned |
| 3 | CSV import with a before/after diff and a dry run; reports (distinct genres, tags, studios, people, years) | planned |
| 4 | Release packaging and a plugin catalogue on GitHub Pages | planned |

## Using it

Once installed, the plugin adds **Metadata Grid** to the dashboard sidebar under Plugins. The page frames the app and hands it your admin session, so there is nothing to sign in to ([ADR 0003](docs/adr/0003-dashboard-page-frames-an-embedded-app.md)).

In the app:

1. Pick a **library**, optionally narrow it to a **folder** (a series, season or collection), and tick the item **types** to list.
2. **Load items.** The grid filters per column (type in the header), sorts, and copies selected ranges with Ctrl/⌘+C.
3. **Export CSV** writes the rows currently shown. Choose *Comma, 7.8* or *Semicolon, 7,8* (what Excel expects in Denmark and much of Europe). See [ADR 0007](docs/adr/0007-csv-format.md) for the format.

Until milestone 4 ships a catalogue, install by copying `Jellyfin.Plugin.MetadataGrid.dll` (from a CI run's artifact or a local build) into a folder such as `plugins/Metadata Grid_0.1.0.0/` in the server's data directory and restarting. **Try it on a test server first.**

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

`dotnet build` runs `npm run build` in `web/` and embeds `web/dist` in the DLL. Pass `-p:SkipWebBuild=true` when `web/dist` is already built, as CI does.

### Layout

| Path | What |
| --- | --- |
| `src/Jellyfin.Plugin.MetadataGrid/` | C#: plugin class, dashboard page, controller serving the embedded app |
| `tests/Jellyfin.Plugin.MetadataGrid.Tests/` | C# tests: the DLL contains the web build, the controller serves it |
| `web/` | TypeScript, Vite, Preact, Tabulator, Papa Parse |
| `docs/adr/` | Architecture decision records |
| `build.yaml` | `jprm` metadata |
| `.github/workflows/` | CI |

## Licence

GPL-3.0. See [LICENSE](LICENSE).
