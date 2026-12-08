# The dashboard page frames an app embedded in the DLL

The Vite build of `web/` is embedded in the plugin DLL as resources (`MetadataGrid.App/…`) and served by an anonymous controller at `/MetadataGrid/app/`. The plugin's dashboard page (`IHasWebPages`, `EnableInMainMenu`, so it gets a sidebar entry on the admin-only dashboard) is just an iframe of that URL plus a few lines of script. When the app posts `ready`, the page answers with the admin's session from `window.ApiClient`: server address, token, user id, and the Client/Device/DeviceId/Version that token was issued to. The app reuses that identity verbatim, because the server rewrites a token's device record when a request carries another DeviceId.

Both sides check `event.source` and `event.origin`, and post only to their own origin; the iframe is same-origin because Jellyfin serves both. Opened anywhere else (Vite dev server, or the app URL directly) the app signs in itself with `POST /Users/AuthenticateByName` or Quick Connect, and remembers only its own token.

## Consequences

- The app files are anonymous because an iframe `src` cannot carry the `Authorization` header. They contain no data; every API call carries the admin's token.
- The Vite `base` is `./` so the app works under any Jellyfin base URL; the controller redirects `/MetadataGrid/app` to `/MetadataGrid/app/` so relative URLs resolve.
- `dotnet build` runs the web build first. Embedded items are added inside an MSBuild target so files produced in the same build are included.
- Plugin assemblies are registered as MVC application parts in 12.x, so plugin controllers work (precedent: `n00bcodr/Jellyfin-Enhanced`).
