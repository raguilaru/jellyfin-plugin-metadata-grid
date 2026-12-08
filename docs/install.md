# Installing Metadata Grid

Metadata Grid is a plugin for **Jellyfin 12.x** servers. It runs wherever the server runs (Docker, Linux, Windows, macOS, a Raspberry Pi or other ARM board), and you use it from a desktop browser while signed in to the dashboard as an **administrator**.

> **Before your first save**, make a server backup (Dashboard → Advanced → **Backups**), or try the plugin on a test library. A save changes only the fields you edited and the app keeps a copy of every item before writing it, but this is young software and your metadata is worth a backup.

There are two ways to install it. The plugin repository is easier and keeps the plugin up to date.

## Option 1: from the plugin repository (recommended)

1. In the Jellyfin web app, open **Dashboard → Plugins** and click **Manage Repositories**.
2. Click **New Repository** and enter:
   - **Repository Name**: `Metadata Grid`
   - **Repository URL**: `https://raguilaru.github.io/jellyfin-plugin-metadata-grid/manifest.json`

   Then click **Add**.
3. Go back to **Plugins**, choose **Available**, and open **Metadata Grid** (category *Metadata*; use the search box if the list is long).
4. Click **Install** and confirm Jellyfin's third-party plugin warning.
5. Restart the server: **Dashboard → Restart**. (If the server cannot restart itself, for example a Docker container with no restart policy, restart the container or service instead.)
6. Open **Dashboard → Plugins → Metadata Grid** in the sidebar.

New versions show up in the catalogue, and Jellyfin's *Update Plugins* scheduled task installs them; restart the server afterwards.

## Option 2: by hand, from a release zip

Use this when the server cannot reach GitHub, or to install a specific version.

1. Download `metadata-grid_<version>.zip` from the [releases page](https://github.com/raguilaru/jellyfin-plugin-metadata-grid/releases).
2. Find the server's **plugins folder**: it is the **Program Data** path shown under *Paths* on the Dashboard, followed by `/plugins`. Usual places:

   | Server | Plugins folder |
   | --- | --- |
   | Official Docker image (`jellyfin/jellyfin`) | `/config/plugins` inside the container, so `<folder mounted at /config>/plugins` on the host |
   | linuxserver.io Docker image (`lscr.io/linuxserver/jellyfin`) | `/config/data/plugins` inside the container, so `<folder mounted at /config>/data/plugins` on the host |
   | Debian or Ubuntu package | `/var/lib/jellyfin/plugins` |
   | Windows | `C:\ProgramData\Jellyfin\Server\plugins` |
   | macOS app | `~/.local/share/jellyfin/plugins` |

3. In it, create a folder named `Metadata Grid_<version>` (for example `Metadata Grid_0.2.0.0`) and unzip the two files (`Jellyfin.Plugin.MetadataGrid.dll` and `meta.json`) into it. Remove the folder of any older version.
4. Make sure the server can read the files. On Linux this usually means they belong to the user Jellyfin runs as (`jellyfin` for the package, `PUID`/`PGID` for the linuxserver.io image).
5. Restart the server, then open **Dashboard → Plugins → Metadata Grid**.

### Example: Docker on a Raspberry Pi or other Linux host

Run these on the machine that runs the container (over SSH for a Pi). Replace `jellyfin` with your container's name and `0.2.0.0` with the version you downloaded.

```bash
# Which host folder is mounted at /config?
docker inspect -f '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}' jellyfin
```

```bash
# Official image: CONFIG/plugins. linuxserver.io image: CONFIG/data/plugins.
PLUGINS=/path/to/config/data/plugins
sudo mkdir -p "$PLUGINS/Metadata Grid_0.2.0.0"
sudo unzip -o metadata-grid_0.2.0.0.zip -d "$PLUGINS/Metadata Grid_0.2.0.0"
sudo chown -R "$(stat -c '%u:%g' "$PLUGINS")" "$PLUGINS/Metadata Grid_0.2.0.0"
docker restart jellyfin
```

## Uninstalling

**Dashboard → Plugins → Metadata Grid → Uninstall**, then restart the server. The plugin keeps nothing else on the server. Unsaved edits and save backups live in your browser; clearing the site's data for your Jellyfin address removes them.

## Troubleshooting

- **Metadata Grid is not in the catalogue.** Check the server version on the Dashboard: the plugin needs 12.0 or later. Check that the repository URL is exactly as above, then reopen **Plugins**.
- **The plugin shows as *Not supported* or *Malfunctioned*.** The server is older than 12.0, or the plugin folder is incomplete or unreadable. **Dashboard → Advanced → Logs** has the reason; search for `MetadataGrid`.
- **The page stays blank or asks you to sign in.** Open it from the dashboard menu while signed in as an administrator. If Jellyfin is behind a reverse proxy, the proxy must allow the page to frame its own site: `X-Frame-Options: SAMEORIGIN` is fine, `DENY` (or a `Content-Security-Policy` with `frame-ancestors 'none'`) blocks it.
- **Cells cannot be edited.** Editing needs an administrator account; other users can browse and export.
- **Saving is turned off.** The browser cannot keep backups (IndexedDB), as in a private window. Use a normal window.
