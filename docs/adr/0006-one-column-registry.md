# One column registry, keyed by API property names

Every column is defined once in `web/src/grid/columns.ts`, and the grid, CSV export, CSV import and the save diff all read that list. A column's key is the `BaseItemDto` property name (`ForcedSortName`, `PremiereDate`, `CommunityRating`…), which is also its CSV header, so files speak the API's vocabulary and a column cannot mean one thing in the grid and another in a CSV. Context columns (Id, Type, Series, Season, No., Path, Locked) are never editable.
