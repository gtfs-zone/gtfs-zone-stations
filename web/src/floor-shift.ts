/**
 * OpenStreetMap and a feed number a station's floors on their own. This finds
 * the one whole number that moves OSM's floors to the feed's `level_index`
 * (docs/adr/0006). No DOM.
 */

import { hasValidCoords } from 'gtfs-zone-web-common/gtfs/stop-coords';
import { distanceTo } from './shape-relations';
import { levelIndex, type StationGraph } from './station-graph';
import type { StationShape, StationShapes } from './station-shapes';

/** A stop this close to a platform is compared with it, in metres. */
const NEAR_METRES = 8;

/** Boards passengers: a platform or a boarding area. */
const BOARDING = ['', '0', '4'];

/** Only what OSM calls a platform, and not the line along its edge. */
const isPlatform = ({ tags }: StationShape) =>
  tags.railway === 'platform' || tags.public_transport === 'platform';

/** How many platforms each shift puts on a floor with a stop beside them. */
export function shiftVotes(
  { bundle, levels }: StationGraph,
  { shapes }: StationShapes
): Map<number, number> {
  const stops = bundle.stops.flatMap((stop) => {
    const index = levelIndex(levels.get(stop.level_id ?? ''));
    return index !== null &&
      BOARDING.includes(stop.location_type ?? '') &&
      hasValidCoords(stop)
      ? [{ index, lon: Number(stop.stop_lon), lat: Number(stop.stop_lat) }]
      : [];
  });
  const votes = new Map<number, number>();
  for (const shape of shapes) {
    if (!shape.osmLevels.length || !isPlatform(shape)) {
      continue;
    }
    const floors = new Set(
      stops
        .filter((stop) => distanceTo(shape, stop) <= NEAR_METRES)
        .map(({ index }) => index)
    );
    const shifts = new Set<number>();
    for (const floor of floors) {
      for (const level of shape.osmLevels) {
        const shift = Math.round(floor - level);
        // Between a floor and a mezzanine there is no whole number.
        if (level + shift === floor) {
          shifts.add(shift);
        }
      }
    }
    for (const shift of shifts) {
      votes.set(shift, (votes.get(shift) ?? 0) + 1);
    }
  }
  return votes;
}

/**
 * Most votes win, then the smallest move, then down rather than up. Zero when
 * there is nothing to compare.
 */
export function bestShift(votes: ReadonlyMap<number, number>): number {
  const [best] = [...votes].sort(
    ([a, votesA], [b, votesB]) =>
      votesB - votesA || Math.abs(a) - Math.abs(b) || a - b
  );
  return best ? best[0] : 0;
}

/** The same shapes with `levels` and `ends` moved to the feed's floors. */
export function shiftShapes(shapes: StationShapes, by: number): StationShapes {
  const shift = by - shapes.shift;
  return shift === 0
    ? shapes
    : {
        ...shapes,
        shift: by,
        shapes: shapes.shapes.map((shape) => ({
          ...shape,
          levels: shape.levels.map((level) => level + shift),
          ...(shape.ends && {
            ends: [shape.ends[0] + shift, shape.ends[1] + shift],
          }),
        })),
      };
}
