# Development never writes to the real library

While developing, only read-only API calls go to the real server (the Raspberry Pi). Anything that writes runs against a throwaway Jellyfin: the `jellyfin/jellyfin:12.4` Docker image, started by `scripts/test-server/test-server.sh` on a Mac (with Colima) and in CI alike. It listens on 127.0.0.1 only, keeps its data in the git-ignored `.test-server/`, and is set up with fixture movies, a series and a collection, the plugin, and a random admin password. The integration tests refuse to run unless the server is local and named `metadata-grid-test`. Deploying the plugin to the Pi is a separate step the owner approves.

## Considered Options

- **The macOS server build**: needs installing and clicking through its setup; the container is scripted, disposable and identical in CI.
