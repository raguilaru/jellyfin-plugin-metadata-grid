# Development never writes to the real library

While developing, only read-only API calls go to the real server (the Raspberry Pi). Anything that writes runs against a throwaway Jellyfin: the macOS server build locally, or the `jellyfin/jellyfin:12.4` Docker image in CI. Deploying the plugin to the Pi is a separate step the owner approves. The web client's reads are all `GET`, which a unit test asserts.
