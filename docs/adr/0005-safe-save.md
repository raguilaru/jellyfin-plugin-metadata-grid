# Saves read the whole item, change only edited fields, and write it back

`POST /Items/{id}` (admin only) replaces the whole item: it always sets Name, ForcedSortName, OriginalTitle, OriginalLanguage, Critic/CommunityRating, Index/ParentIndexNumber, Overview, End/PremiereDate, ProductionYear, Official/CustomRating, preferred metadata language and country, DisplayOrder, AspectRatio, IsLocked (from `LockData ?? false`), the Airs* fields on Episodes and RunTimeTicks and Status on Series, whether or not the request carries them. Genres, Tags, Studios, People, ProductionLocations, Taglines, LockedFields and ProviderIds change only when sent non-null. So every save follows the official editor (`metadataEditor.js`):

1. `GET /Items/{id}?userId=` immediately before writing, so a save never overwrites newer data.
2. Apply only the edited fields to that object; merge ProviderIds (`{...current, ...edits}`) because the server rebuilds the dictionary from what is sent.
3. Skip items with no changes. `POST` the whole object back.

Only nine fields can be locked (Cast, Genres, ProductionLocations, Studios, Tags, Name, Overview, Runtime, OfficialRating); the app offers to lock edited fields. Dropdown options come from `GET /Items/{id}/MetadataEditor`.

## Consequences

- Saving a Series, Season or MusicAlbum makes the server push OfficialRating, CustomRating and Tags down to unlocked children, and changing LockData on a folder cascades IsLocked to everything inside it. The UI must say so before saving.
- Each item costs one GET and one POST, which is slow on a Raspberry Pi: concurrency is limited, progress is shown with a cancel button and a resumable log, and a backup is exported before every bulk write.
- The key integration test: saving an unchanged item leaves it identical (GET, POST, GET, deep-equal), run against a throwaway server (ADR 0008).
