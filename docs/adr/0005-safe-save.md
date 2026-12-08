# Saves read the whole item, change only edited fields, and write it back

`POST /Items/{id}` (admin only) replaces the whole item. It always sets Name, ForcedSortName, OriginalTitle, OriginalLanguage, Critic/CommunityRating, Index/ParentIndexNumber, Overview, End/PremiereDate, ProductionYear, Official/CustomRating, preferred metadata language and country, DisplayOrder, AspectRatio, IsLocked (from `LockData ?? false`), the Airs* fields on Episodes and RunTimeTicks and Status on Series, whether or not the request carries them; it also always overwrites Video3DFormat on videos and Album on tracks. People, Genres, Tags, Studios, ProductionLocations, Taglines, LockedFields, ProviderIds, AlbumArtists, ArtistItems, AirDays, DateCreated, SeriesName and Height change only when sent non-null, and People are rebuilt from name, role and type only. So every save, per item:

1. `GET /Items/{id}?userId=` immediately before writing (it returns every field).
2. If an edited field's server value differs from both the value it was edited from and the wanted value, someone else changed it since it was loaded: send nothing, report a **conflict**, and keep the edit pending against the server's value, so saving again deliberately overwrites. If the server already has every wanted value, send nothing.
3. Keep a **backup**: the fetched item, stored in the browser before the write (ADR 0010). No backup, no write.
4. Send the fetched object back with the set-only-when-sent fields removed unless edited, the display-only fields the server never reads removed (Trickplay, MediaSources, MediaStreams, Chapters, ImageBlurHashes, UserData: Jellyfin 12.4 fails the whole request with HTTP 500 when it gets its own Trickplay back), the edits applied and, if chosen (the default), the edited fields added to LockedFields. Only nine fields can be locked: Cast, Genres, ProductionLocations, Studios, Tags, Name, Overview, Runtime, OfficialRating.

Dropdown choices come from `GET /Items/{id}/MetadataEditor`, `/Items/Filters` and `/Studios`.

## Consequences

- **Cascade.** Saving a Series rewrites all its seasons and episodes, a Season its episodes, a MusicAlbum its tracks, even when nothing cascades. A new OfficialRating or CustomRating goes to each child that had none or had the parent's previous one, unless the child locks OfficialRating; tags added or removed are added or removed on children that do not lock Tags; a renamed series is renamed on its children. Changing LockData on a folder sets it on everything inside. The save dialog lists the edits that cascade, and cascaded children are not backed up.
- **Order.** The server rewrites those children from copies it reads at that moment, so a child saved at the same time loses its changes (an integration test reproduces this). Leaf items save two at a time; Series, Seasons, albums, collections and other containers save after them, one at a time, lowest level first.
- Each item costs one GET and one POST, which is slow on a Raspberry Pi: progress is shown with a cancel button, and a cancelled or failed save leaves its edits pending, so saving again resumes.
- The key integration test: saving an unchanged item leaves it identical (GET, POST, GET, deep-equal), run against a throwaway server (ADR 0008).
