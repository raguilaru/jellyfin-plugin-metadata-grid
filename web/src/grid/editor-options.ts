import type { JellyfinClient } from '../jellyfin/client';
import type { BaseItemKind } from '../jellyfin/types';
import type { GridRow } from './columns';

export type Option = { value: string; label: string };

/** Choices offered by the grid's dropdown editors. */
export type EditorOptions = {
  /** Existing values for multi-value fields: the multiselect editor picks from these (ADR 0004). */
  lists: Record<string, string[]>;
  ratings: Option[];
  languages: Option[];
  countries: Option[];
};

export const EMPTY_OPTIONS: EditorOptions = { lists: {}, ratings: [], languages: [], countries: [] };

function sortedUnique(values: Iterable<string>): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const key = v.toLocaleLowerCase();
    if (v.trim() !== '' && !seen.has(key)) seen.set(key, v);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** Adds every value used in the loaded rows, so an editor never hides a current value. */
export function withRowValues(options: EditorOptions, rows: readonly GridRow[]): EditorOptions {
  const lists: Record<string, string[]> = {};
  for (const key of ['Genres', 'Tags', 'Studios']) {
    const fromRows = rows.flatMap((r) => (Array.isArray(r[key]) ? (r[key] as string[]) : []));
    lists[key] = sortedUnique([...(options.lists[key] ?? []), ...fromRows]);
  }
  const ratingValues = new Set(options.ratings.map((o) => o.value));
  const extraRatings = sortedUnique(
    rows.flatMap((r) => [r.OfficialRating, r.CustomRating]).filter((v): v is string => typeof v === 'string' && !ratingValues.has(v)),
  ).map((value) => ({ value, label: value }));
  return { ...options, lists, ratings: [...options.ratings, ...extraRatings] };
}

/**
 * Loads the server's own choices: parental ratings, cultures and countries
 * from `/Items/{id}/MetadataEditor`, and the genres, tags and studios in use
 * below the loaded folder. Any part that fails is left empty.
 */
export async function loadEditorOptions(
  client: JellyfinClient,
  userId: string,
  parentId: string,
  types: readonly BaseItemKind[],
  sampleItemId: string | undefined,
): Promise<EditorOptions> {
  const [info, filters, studios] = await Promise.all([
    sampleItemId ? client.getMetadataEditorInfo(sampleItemId).catch(() => null) : Promise.resolve(null),
    client.getQueryFilters({ userId, parentId, includeItemTypes: types }).catch(() => null),
    client.getStudios({ userId, parentId, includeItemTypes: types, enableImages: false }).catch(() => []),
  ]);
  return {
    lists: {
      Genres: sortedUnique(filters?.Genres ?? []),
      Tags: sortedUnique(filters?.Tags ?? []),
      Studios: sortedUnique(studios.map((s) => s.Name ?? '')),
    },
    ratings: (info?.ParentalRatingOptions ?? [])
      .map((r) => r.Name ?? '')
      .filter((name, i, all) => name !== '' && all.indexOf(name) === i)
      .map((value) => ({ value, label: value })),
    languages: (info?.Cultures ?? [])
      .filter((c) => c.TwoLetterISOLanguageName)
      .map((c) => ({ value: c.TwoLetterISOLanguageName!, label: `${c.DisplayName ?? c.Name} (${c.TwoLetterISOLanguageName})` })),
    countries: (info?.Countries ?? [])
      .filter((c) => c.TwoLetterISORegionName)
      .map((c) => ({ value: c.TwoLetterISORegionName!, label: `${c.DisplayName ?? c.Name} (${c.TwoLetterISORegionName})` })),
  };
}
