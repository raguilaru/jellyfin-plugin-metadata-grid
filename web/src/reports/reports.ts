import type { GridRow } from '../grid/columns';
import type { JellyfinClient } from '../jellyfin/client';
import type { BaseItemDto } from '../jellyfin/types';

/**
 * Reports: the distinct values of a field across items, with how many items
 * have each, to spot misspellings and gaps ("Sci-Fi" next to "Science
 * Fiction", 40 episodes without a genre).
 */
export type ReportField = 'Genres' | 'Tags' | 'Studios' | 'ProductionYear' | 'People';

export type ValueCount = {
  /** The most common spelling. */
  value: string;
  /** Items that have the value, in any spelling. */
  count: number;
  /** Other spellings of the same value (differing only in case or spaces). */
  otherSpellings: string[];
  /** For people: the kinds of credit (Actor, Director…). */
  roles?: string[];
};

export type Report = { values: ValueCount[]; total: number; missing: number };

type Tally = { count: number; spellings: Map<string, number>; roles: Set<string> };

function fold(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function finish(tallies: Map<string, Tally>, total: number, missing: number): Report {
  const values = [...tallies.values()].map((t) => {
    // Most common spelling first; on a tie, the one met first (the sort is stable).
    const spellings = [...t.spellings.entries()].sort((a, b) => b[1] - a[1]);
    return {
      value: spellings[0]![0],
      count: t.count,
      otherSpellings: spellings.slice(1).map(([s]) => s),
      ...(t.roles.size > 0 ? { roles: [...t.roles].sort() } : {}),
    };
  });
  values.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, undefined, { numeric: true }));
  return { values, total, missing };
}

function tally(tallies: Map<string, Tally>, raw: string, role?: string): Tally {
  const key = fold(raw);
  let t = tallies.get(key);
  if (!t) {
    t = { count: 0, spellings: new Map(), roles: new Set() };
    tallies.set(key, t);
  }
  t.spellings.set(raw, (t.spellings.get(raw) ?? 0) + 1);
  if (role) t.roles.add(role);
  return t;
}

/** Distinct values of a grid field (a list, or a single value such as the year) over `rows`. */
export function fieldReport(rows: readonly GridRow[], key: Exclude<ReportField, 'People'>): Report {
  const tallies = new Map<string, Tally>();
  let missing = 0;
  for (const row of rows) {
    const raw = row[key];
    const values = Array.isArray(raw) ? raw : raw === null || raw === undefined || raw === '' ? [] : [String(raw)];
    const counted = new Set<Tally>();
    for (const value of values) {
      if (value.trim() === '') continue;
      const t = tally(tallies, value);
      if (!counted.has(t)) {
        t.count++;
        counted.add(t);
      }
    }
    if (counted.size === 0) missing++;
  }
  return finish(tallies, rows.length, missing);
}

/** Distinct people credited on `items`, counting each person once per item. */
export function peopleReport(items: readonly Pick<BaseItemDto, 'People'>[]): Report {
  const tallies = new Map<string, Tally>();
  let missing = 0;
  for (const item of items) {
    const counted = new Set<Tally>();
    for (const person of item.People ?? []) {
      if (!person.Name?.trim()) continue;
      const t = tally(tallies, person.Name, person.Type ?? undefined);
      if (!counted.has(t)) {
        t.count++;
        counted.add(t);
      }
    }
    if (counted.size === 0) missing++;
  }
  return finish(tallies, items.length, missing);
}

const PEOPLE_BATCH = 100;

/**
 * The grid does not load people (they are large and not editable here), so
 * the People report fetches them for the given items, a batch at a time.
 */
export async function loadPeople(
  client: JellyfinClient,
  userId: string,
  ids: readonly string[],
  onProgress?: (done: number) => void,
  signal?: AbortSignal,
): Promise<BaseItemDto[]> {
  const items: BaseItemDto[] = [];
  for (let start = 0; start < ids.length; start += PEOPLE_BATCH) {
    if (signal?.aborted) break;
    const batch = ids.slice(start, start + PEOPLE_BATCH);
    const page = await client.getItems({ userId, ids: batch, fields: ['People'], enableImages: false, enableUserData: false });
    items.push(...page.items);
    onProgress?.(Math.min(start + PEOPLE_BATCH, ids.length));
  }
  return items;
}

/** A report as CSV rows (value, items, other spellings), for a spreadsheet. */
export function reportRows(report: Report): string[][] {
  return [
    ['Value', 'Items', 'Other spellings', 'Roles'],
    ...report.values.map((v) => [v.value, String(v.count), v.otherSpellings.join('|'), (v.roles ?? []).join('|')]),
  ];
}
