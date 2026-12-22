/** Plain facts about a bundle's rows, for the details and the map. */

import type { GtfsRow, StationBundle } from './station-catalog';

export interface LevelFact {
  id: string;
  /** `level_name`, or the id of a level without one. */
  name: string;
  /** `level_index` as published. */
  index: string;
  stops: number;
}

/** The bundle's levels, highest first, with the number of stops on each. */
export function levelFacts(bundle: StationBundle): LevelFact[] {
  const height = ({ index }: LevelFact) =>
    index.trim() !== '' && Number.isFinite(Number(index))
      ? Number(index)
      : -Infinity;
  return bundle.levels
    .map((level) => ({
      id: level.level_id,
      name: level.level_name || level.level_id,
      index: level.level_index ?? '',
      stops: bundle.stops.filter((stop) => stop.level_id === level.level_id)
        .length,
    }))
    .sort((a, b) => {
      const [x, y] = [height(a), height(b)];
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

/** The URL when it is a web page, else null: feeds publish any text there. */
export function webUrl(text: string): string | null {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
