/**
 * How the focus is shown, in the URL hash: the drawing as `view`, which is
 * absent for the map, the OSM shapes as `shapes`, which is absent while they
 * are shown, the levels that the reader puts OSM's floors on as `floors`,
 * which is absent while all of that is worked out, and where the map is as
 * `map`: zoom/lat/lon, with /bearing/pitch after it (MapLibre's own order)
 * while it is in 3D.
 */

import type { FloorChoices } from 'gtfs-zone-web-common/gtfs/station/floor-match';

export interface MapView {
  zoom: number;
  lat: number;
  lon: number;
  /** Where the camera looks, while the 3D buildings are on. */
  tilt?: Tilt;
}

export interface Tilt {
  bearing: number;
  pitch: number;
}

/** MapLibre's own limit unless it is raised. */
const MAX_PITCH = 60;

const PARAM = 'map';
const KIND_PARAM = 'view';

export const VIEW_KINDS = ['map', 'layers', 'graph'] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];

export function readKind(params: URLSearchParams): ViewKind {
  const named = params.get(KIND_PARAM);
  return VIEW_KINDS.find((kind) => kind === named) ?? 'map';
}

/** Reads the parameter; null when it is missing or not a place. */
export function readView(params: URLSearchParams): MapView | null {
  const parts = params.get(PARAM)?.split('/') ?? [];
  if (
    (parts.length !== 3 && parts.length !== 5) ||
    parts.some((part) => part.trim() === '')
  ) {
    return null;
  }
  const [zoom, lat, lon, bearing, pitch] = parts.map(Number);
  const valid =
    zoom >= 0 && zoom <= 24 && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  if (!valid) {
    return null;
  }
  if (parts.length === 3) {
    return { zoom, lat, lon };
  }
  return Math.abs(bearing) <= 180 && pitch >= 0 && pitch <= MAX_PITCH
    ? { zoom, lat, lon, tilt: { bearing, pitch } }
    : null;
}

const SHAPES_PARAM = 'shapes';
const SHAPES_OFF = 'off';

/** Shown unless the link says otherwise. */
export const readShapesShown = (params: URLSearchParams): boolean =>
  params.get(SHAPES_PARAM) !== SHAPES_OFF;

const FLOORS_PARAM = 'floors';
const NO_FLOOR = 'none';
const FLOOR_CHOICE = /^(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?|none)$/;

/** OSM's floor, a colon and the feed's level, as -2:-3,1:2,3:none. */
export function readFloors(params: URLSearchParams): FloorChoices {
  const parts = params.get(FLOORS_PARAM)?.split(',') ?? [];
  return new Map(
    parts.flatMap((part): Array<[number, number | null]> => {
      const [, floor, level] = FLOOR_CHOICE.exec(part) ?? [];
      // Adding 0 makes 0 of -0.
      return floor === undefined
        ? []
        : [[Number(floor) + 0, level === NO_FLOOR ? null : Number(level) + 0]];
    })
  );
}

export const floorsParam = (floors: FloorChoices): string =>
  [...floors]
    .sort(([a], [b]) => a - b)
    .map(([floor, level]) => `${floor}:${level ?? NO_FLOOR}`)
    .join(',');

const tenths = (degrees: number) => String(Math.round(degrees * 10) / 10);

export function viewParams(
  view: MapView | null,
  kind: ViewKind = 'map',
  shapesShown = true,
  floors: FloorChoices = new Map()
): Record<string, string> {
  const params: Record<string, string> = {};
  if (view) {
    // Five decimals of a degree are about a metre.
    const { zoom, lat, lon, tilt } = view;
    params[PARAM] = [
      zoom.toFixed(2),
      lat.toFixed(5),
      lon.toFixed(5),
      ...(tilt ? [tenths(tilt.bearing), tenths(tilt.pitch)] : []),
    ].join('/');
  }
  if (kind !== 'map') {
    params[KIND_PARAM] = kind;
  }
  if (!shapesShown) {
    params[SHAPES_PARAM] = SHAPES_OFF;
  }
  if (floors.size) {
    params[FLOORS_PARAM] = floorsParam(floors);
  }
  return params;
}
