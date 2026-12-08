# Target the Jellyfin 12.0 ABI

The plugin targets `net10.0` and references `Jellyfin.Controller` and `Jellyfin.Model` **12.0.0** with `ExcludeAssets=runtime`, with `targetAbi` 12.0.0.0. The plugin loader accepts any server version at or above `targetAbi`, so one build runs on every 12.x server, including the auto-upgrading `linuxserver/jellyfin:latest` image on the Raspberry Pi. The official plugin template still targets 10.11 and net9.0, so both were bumped.

## Considered Options

- **Depend on Plugin Pages / File Transformation** to inject UI into the web client: rejected. Their author calls them "strictly 1 version compatible", so every server upgrade could break us.
- **Read the web client's localStorage** for the admin's token: rejected; it is undocumented and changes without notice. ADR 0003 uses `window.ApiClient` instead.
