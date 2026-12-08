# Packaging with jprm and a GitHub Pages catalogue

`jprm` 1.1.0 builds the plugin zip from `build.yaml` and maintains the catalogue manifest. On a version tag, CI publishes a GitHub release and updates `manifest.json` on GitHub Pages; the server adds that URL under Dashboard → Plugins → Repositories. We do not use `jellyfin/jellyfin-meta-plugins`' reusable workflows, which publish to Jellyfin's own repository host and do not build the Node half of this plugin.
