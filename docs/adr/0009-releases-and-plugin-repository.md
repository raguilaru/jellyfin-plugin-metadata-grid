# Releases on GitHub, plugin repository manifest on GitHub Pages

Pushing a tag `vMAJOR.MINOR.PATCH` runs `.github/workflows/release.yml`: it tests and builds the plugin with that version, packages `metadata-grid_<version>.0.zip` (the DLL plus `meta.json`), publishes it as a GitHub release with its `CHANGELOG.md` section as notes, and adds the version to `manifest.json` on the `gh-pages` branch, served by GitHub Pages at `https://raguilaru.github.io/jellyfin-plugin-metadata-grid/manifest.json`. Servers add that URL as a plugin repository (docs/install.md). Packaging is a small dependency-free Node script (`scripts/release/`) with tests; the plugin's catalogue metadata is in `scripts/release/plugin.json`.

## Considered Options

- **jprm**: Jellyfin's packaging tool. Its build runs its own `dotnet publish`, so the Node build and version flags would need working around, and it adds Python to CI and to every maintainer's machine. The zip and manifest formats are small and stable enough to write directly, and the script is tested.
- **`jellyfin/jellyfin-meta-plugins` reusable workflows**: publish to Jellyfin's own repository host and do not build the Node half of this plugin.
- **Serving the manifest from `raw.githubusercontent.com`**: works without Pages, but ties the URL every server stores to a branch layout; a Pages URL can move behind a redirect or a custom domain later.

## Consequences

- The repository URL must never change: servers keep it. Versions are only ever added to the manifest, and a release's zip must stay downloadable, because its checksum is in the manifest.
- GitHub Pages must be turned on for the `gh-pages` branch once, after the first release creates it.
