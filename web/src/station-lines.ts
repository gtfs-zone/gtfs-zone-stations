/**
 * The lines that the dataset publishes for a station or a stop, and what
 * web-common's stop markers draw of them.
 */

import {
  isGtfsColor,
  routeTextColor,
} from 'gtfs-zone-web-common/gtfs/route-colors';
import type {
  RouteRow,
  StationBundle,
  StationEntry,
  StationLine,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import type { StopRow } from 'gtfs-zone-web-common/gtfs/station/station-rows';
import { hasValidCoords } from 'gtfs-zone-web-common/gtfs/stop-coords';
import {
  compareStopLines,
  ringColors,
  stopLine,
  StopMarkerKeys,
  stopMarkers,
  stopNames,
  type StopFeatureProperties,
  type StopLine,
} from 'gtfs-zone-web-common/gtfs/stop-markers';

type Position = [lon: number, lat: number];

type StopFeatures = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  StopFeatureProperties
>;

export function lineOf(line: StationLine): StopLine {
  const color = isGtfsColor(line.color) ? `#${line.color}` : undefined;
  return stopLine({
    id: line.label,
    short_name: line.label,
    color,
    text_color: color && routeTextColor(color, line.textColor),
    // Not Number(), which reads an empty type as a tram.
    type: parseInt(line.type, 10),
    sort_order: line.sortOrder,
  });
}

const lineOfRoute = (route: RouteRow): StopLine =>
  lineOf({
    label: route.route_short_name || route.route_long_name || '',
    type: route.route_type ?? '',
    color: route.route_color,
    textColor: route.route_text_color,
    sortOrder: route.route_sort_order,
  });

/** In the order of the badges on the map, those that look the same once. */
function distinct(lines: StopLine[]): StopLine[] {
  const byLook = new Map<string, StopLine>();
  for (const line of lines.sort(compareStopLines)) {
    const look = JSON.stringify([line.label, line.color, line.textColor]);
    if (!byLook.has(look)) {
      byLook.set(look, line);
    }
  }
  return [...byLook.values()];
}

/** Null when the source does not say what calls at the station. */
export function linesOfStation({ lines }: StationEntry): StopLine[] | null {
  return lines ? distinct(lines.map(lineOf)) : null;
}

/** The lines that call at that very stop. */
export function linesAtStop(
  { routes = [], stopRoutes = {} }: StationBundle,
  stopId: string
): StopLine[] {
  const ids = new Set(
    Object.hasOwn(stopRoutes, stopId) ? stopRoutes[stopId] : []
  );
  return distinct(
    routes.filter(({ route_id }) => ids.has(route_id)).map(lineOfRoute)
  );
}

function pointFeature(
  coordinates: Position,
  properties: StopFeatureProperties
): StopFeatures['features'][number] {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties,
  };
}

/** Every station with a position, under its dataset id as `stop_id`. */
export function stationFeatures(
  stations: readonly StationEntry[]
): StopFeatures {
  const lines = new Map<string, StopLine>();
  const keyed = stations.map(({ lines: own = [] }) =>
    own.map((line) => {
      const key = JSON.stringify(line);
      if (!lines.has(key)) {
        lines.set(key, lineOf(line));
      }
      return key;
    })
  );
  const markers = new StopMarkerKeys(lines);
  return {
    type: 'FeatureCollection',
    features: stations.flatMap(({ id, name, lat, lon }, i) =>
      lat === null || lon === null
        ? []
        : [
            pointFeature([lon, lat], {
              stop_id: id,
              ...(name ? { name } : {}),
              ...markers.marker(1, false, keyed[i]),
            }),
          ]
    ),
  };
}

function columnsOf(stops: readonly StopRow[]) {
  return {
    ids: stops.map(({ stop_id }) => stop_id),
    types: stops.map(({ location_type }) => Number(location_type || 0)),
    parents: stops.map(({ parent_station }) => parent_station ?? ''),
  };
}

function markersOf({ stops, routes = [], stopRoutes = {} }: StationBundle) {
  const calls = new Map(Object.entries(stopRoutes));
  return stopMarkers(
    columnsOf(stops),
    routes.map((route) => [route.route_id, lineOfRoute(route)] as const),
    (id) => calls.get(id)
  );
}

/** The colours around the station's marker, whose row is the first. */
export function stationLook(bundle: StationBundle): {
  ring: string[];
  badges: string | undefined;
} {
  const [marker] = markersOf(bundle);
  return { ring: ringColors(marker), badges: marker.badges };
}

/** The stops of an open station that `resolve` finds a place for. */
export function stopFeatures(
  bundle: StationBundle,
  resolve: (stopId: string) => Position | null | undefined
): StopFeatures {
  const { stops } = bundle;
  const names = stopNames(
    columnsOf(stops),
    stops.map(({ stop_name }) => stop_name),
    stops.map(({ platform_code }) => platform_code)
  );
  const markers = markersOf(bundle);
  return {
    type: 'FeatureCollection',
    features: stops.flatMap((stop, i) => {
      const at = resolve(stop.stop_id);
      return at
        ? [
            pointFeature(at, {
              stop_id: stop.stop_id,
              ...(names[i] ? { name: names[i] } : {}),
              ...markers[i],
              ...(hasValidCoords(stop) ? {} : { unlocated: true as const }),
            }),
          ]
        : [];
    }),
  };
}
