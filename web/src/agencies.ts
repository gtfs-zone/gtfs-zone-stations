/**
 * The stations by agency, for the far zooms where one dot stands for all of an
 * agency's. The index has no agency, so the feed that publishes a station is
 * taken for one.
 */

import type { StationEntry } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import {
  STOP_KIND,
  StopMarkerKeys,
  type StopFeatureProperties,
  type StopLine,
} from 'gtfs-zone-web-common/gtfs/stop-markers';
import { fittablePoint, type BBox } from 'gtfs-zone-web-common/util/bbox';
import { lineOf } from './station-lines';

type Position = [lon: number, lat: number];

export interface Agency {
  /** The feed's. */
  id: string;
  name: string | null;
  /** Where one of its stations is. */
  at: Position;
  /** East is over 180 when it crosses the antimeridian. */
  extent: BBox;
  /** Its colours as the shared markers take them, absent when it has none. */
  ring?: string;
}

export interface AgencyGroups {
  /** Those with most stations first. */
  agencies: Agency[];
  /** The stations that no dot stands for: without a feed or a usable position. */
  loose: string[];
}

const RAIL = 2;
const BUS = 3;

/** Asks the shared markers, which give a bus no colour beside a train. */
function countsBesideRail(line: StopLine): boolean {
  const train: StopLine = { label: '', type: RAIL, order: 0 };
  const keys = new StopMarkerKeys([
    ['line', line],
    ['train', train],
  ]);
  return keys.marker(1, false, ['line', 'train']).ring !== undefined;
}

/** What the lines of a feed look like, each kind of line worked out once. */
class LineColors {
  private readonly known = new Map<string, { color?: string; bus: boolean }>();

  of(line: NonNullable<StationEntry['lines']>[number]) {
    const key = `${line.type}|${line.color ?? ''}`;
    let look = this.known.get(key);
    if (!look) {
      const own = lineOf(line);
      const color = own.color?.toUpperCase();
      look = { color, bus: color !== undefined && !countsBesideRail(own) };
      this.known.set(key, look);
    }
    return look;
  }
}

/** The colours seen at most stations first, those of buses if there are no others. */
function ringOf(
  stations: readonly StationEntry[],
  looks: LineColors
): string | undefined {
  const rail = new Map<string, number>();
  const buses = new Map<string, number>();
  for (const { lines = [] } of stations) {
    const here = { rail: new Set<string>(), buses: new Set<string>() };
    for (const line of lines) {
      const { color, bus } = looks.of(line);
      if (color) {
        here[bus ? 'buses' : 'rail'].add(color);
      }
    }
    for (const [counts, colors] of [
      [rail, here.rail],
      [buses, here.buses],
    ] as const) {
      for (const color of colors) {
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
    }
  }
  const [counts, type] = rail.size ? [rail, RAIL] : [buses, BUS];
  // One line per colour and of one mode, so that the shared order is the count's.
  const lines = [...counts].map(
    ([color, count]) =>
      [color, { label: color, color, type, order: -count }] as const
  );
  return new StopMarkerKeys(lines).marker(1, false, counts.keys()).ring;
}

const middle = (sorted: readonly number[]): number =>
  sorted[Math.floor(sorted.length / 2)];

const ascending = (a: number, b: number): number => a - b;

/** Cuts the globe where the points leave the widest gap between them. */
function placeOf(points: readonly Position[]): Pick<Agency, 'at' | 'extent'> {
  const lons = points.map(([lon]) => lon).sort(ascending);
  const lats = points.map(([, lat]) => lat).sort(ascending);
  let west = lons[0];
  let widest = west + 360 - lons[lons.length - 1];
  for (let i = 1; i < lons.length; i++) {
    if (lons[i] - lons[i - 1] > widest) {
      widest = lons[i] - lons[i - 1];
      west = lons[i];
    }
  }
  const unwrap = (lon: number) => (lon < west ? lon + 360 : lon);
  const unwrapped = lons.map(unwrap).sort(ascending);
  const lon = middle(unwrapped);
  const lat = middle(lats);
  const narrow = Math.cos((lat * Math.PI) / 180);
  const away = ([x, y]: Position) =>
    Math.hypot((unwrap(x) - lon) * narrow, y - lat);
  return {
    at: points.reduce((a, b) => (away(b) < away(a) ? b : a)),
    extent: [
      west,
      lats[0],
      unwrapped[unwrapped.length - 1],
      lats[lats.length - 1],
    ],
  };
}

export function groupByAgency(stations: readonly StationEntry[]): AgencyGroups {
  const groups = new Map<
    string,
    { stations: StationEntry[]; points: Position[] }
  >();
  const loose: string[] = [];
  for (const station of stations) {
    const { id, feedId, lat, lon } = station;
    const point = lat === null || lon === null ? null : [lon, lat];
    const at = fittablePoint(point as Position | null);
    if (!feedId || !at) {
      loose.push(id);
      continue;
    }
    let group = groups.get(feedId);
    if (!group) {
      groups.set(feedId, (group = { stations: [], points: [] }));
    }
    group.stations.push(station);
    group.points.push(at);
  }
  const looks = new LineColors();
  const agencies = [...groups]
    .sort(([, a], [, b]) => b.stations.length - a.stations.length)
    .map(([id, group]): Agency => {
      const ring = ringOf(group.stations, looks);
      return {
        id,
        name: group.stations[0].feedName,
        ...placeOf(group.points),
        ...(ring ? { ring } : {}),
      };
    });
  return { agencies, loose };
}

/** The dots, as markers of web-common under the agency's id. */
export function agencyFeatures(
  agencies: readonly Agency[]
): GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> {
  return {
    type: 'FeatureCollection',
    features: agencies.map(({ id, name, at, ring }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: {
        stop_id: id,
        ...(name ? { name } : {}),
        ...(ring ? { ring } : {}),
        kind: ring ? STOP_KIND.interchange : STOP_KIND.station,
      },
    })),
  };
}
