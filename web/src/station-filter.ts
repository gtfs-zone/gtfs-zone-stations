/** Which stations are listed, and in what order. */

import type { StationEntry, StationSource } from './station-catalog';

/** The country filter's value for stations whose country is not known. */
export const UNKNOWN_COUNTRY = 'unknown';

export interface StationFilters {
  query: string;
  source: StationSource | null;
  /** ISO 3166-1 alpha-2, or `UNKNOWN_COUNTRY`. */
  country: string | null;
  hasPathways: boolean;
}

export const NO_FILTERS: StationFilters = {
  query: '',
  source: null,
  country: null,
  hasPathways: false,
};

export function countryKey(entry: StationEntry): string {
  return entry.country ?? UNKNOWN_COUNTRY;
}

/** Lower case without accents, so that "sud" finds "Süd". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Most pathways first, then by name. */
export function sortStations(
  stations: readonly StationEntry[]
): StationEntry[] {
  const collator = new Intl.Collator();
  return [...stations].sort(
    (a, b) =>
      b.counts.pathways - a.counts.pathways ||
      collator.compare(a.name, b.name) ||
      (a.id < b.id ? -1 : 1)
  );
}

/** The stations that match every filter and every word, in the order given. */
export function filterStations(
  stations: readonly StationEntry[],
  filters: StationFilters
): StationEntry[] {
  const words = foldText(filters.query).split(/\s+/).filter(Boolean);
  return stations.filter((entry) => {
    if (
      (filters.source && entry.source !== filters.source) ||
      (filters.country && countryKey(entry) !== filters.country) ||
      (filters.hasPathways && entry.counts.pathways === 0)
    ) {
      return false;
    }
    if (words.length === 0) {
      return true;
    }
    const text = foldText(`${entry.name} ${entry.feedName ?? ''} ${entry.id}`);
    return words.every((word) => text.includes(word));
  });
}

/** How many stations have each value of `key`. */
export function countBy(
  stations: readonly StationEntry[],
  key: (entry: StationEntry) => string
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of stations) {
    counts.set(key(entry), (counts.get(key(entry)) ?? 0) + 1);
  }
  return counts;
}
