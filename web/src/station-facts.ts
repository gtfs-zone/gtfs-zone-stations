/** Plain facts about published rows, for the panel. */

import type {
  StationBundle,
  StationCounts,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import type {
  GtfsRow,
  LevelRow,
  StopRow,
} from 'gtfs-zone-web-common/gtfs/station/station-rows';

interface LevelFact {
  level: LevelRow;
  stops: number;
}

/** The bundle's levels, highest first, with the number of stops on each. */
export function levelFacts(bundle: StationBundle): LevelFact[] {
  const height = ({ level_index: index = '' }: LevelRow) =>
    index.trim() !== '' && Number.isFinite(Number(index))
      ? Number(index)
      : -Infinity;
  const stops = new Map<string, number>();
  for (const { level_id: id = '' } of bundle.stops) {
    stops.set(id, (stops.get(id) ?? 0) + 1);
  }
  return bundle.levels
    .map((level) => ({ level, stops: stops.get(level.level_id) ?? 0 }))
    .sort((a, b) => {
      const [x, y] = [height(a.level), height(b.level)];
      return x === y ? 0 : y - x;
    });
}

/** Pathway rows per published `pathway_mode`, by mode; empty when not given. */
export function pathwaysByMode(
  pathways: readonly GtfsRow[]
): Array<[mode: string, count: number]> {
  const counts = new Map<string, number>();
  for (const pathway of pathways) {
    const mode = (pathway.pathway_mode ?? '').trim();
    counts.set(mode, (counts.get(mode) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) =>
    a.localeCompare(b, 'en', { numeric: true })
  );
}

/** The kinds of stop in the order the panel lists them. */
export const STOP_KINDS = [
  'entrances',
  'platforms',
  'boardingAreas',
  'genericNodes',
  'others',
] as const;

export type StopKind = (typeof STOP_KINDS)[number];

const KIND_BY_TYPE: Record<string, StopKind> = {
  '': 'platforms',
  '0': 'platforms',
  '2': 'entrances',
  '3': 'genericNodes',
  '4': 'boardingAreas',
};

/** The stops by kind; `others` has a `location_type` that GTFS does not name. */
export function stopsByKind(
  stops: readonly StopRow[]
): Record<StopKind, StopRow[]> {
  const kinds: Record<StopKind, StopRow[]> = {
    entrances: [],
    platforms: [],
    boardingAreas: [],
    genericNodes: [],
    others: [],
  };
  for (const stop of stops) {
    kinds[KIND_BY_TYPE[stop.location_type ?? ''] ?? 'others'].push(stop);
  }
  return kinds;
}

interface Totals extends StationCounts {
  stations: number;
  feeds: number;
}

/** The sums over the index. */
export function totalsOf(stations: Iterable<StationEntry>): Totals {
  const totals: Totals = {
    stations: 0,
    feeds: 0,
    platforms: 0,
    entrances: 0,
    genericNodes: 0,
    boardingAreas: 0,
    levels: 0,
    pathways: 0,
  };
  const feeds = new Set<string>();
  for (const { counts, feedId } of stations) {
    totals.stations += 1;
    if (feedId) {
      feeds.add(feedId);
    }
    for (const key of Object.keys(counts) as Array<keyof StationCounts>) {
      totals[key] += counts[key];
    }
  }
  totals.feeds = feeds.size;
  return totals;
}

/** The URL when it is a web page, else null: feeds publish any text there. */
export function webUrl(text: string): string | null {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
