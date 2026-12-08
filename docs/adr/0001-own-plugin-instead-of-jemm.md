# Own plugin instead of JEMM

We replace the third-party desktop tool JEMM (JellyfinEasyMetadataManager, Java) with a Jellyfin server plugin we own, because JEMM's save path loses data: it builds every update from scratch, so each save wipes ProviderIds, nulls episode and track numbers, blanks Series Status and DisplayOrder, and clears locks, and "Apply Changes" rewrites every row whether edited or not. The replacement runs in the browser, lives in its own GPL-3.0 repository, and must never do any of that (see ADR 0005).
