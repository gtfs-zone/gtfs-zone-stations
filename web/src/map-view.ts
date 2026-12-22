/**
 * How the focus is shown, in the URL hash: the drawing as `view`, which is
 * absent for the map, and where the map is as `map`.
 */

export interface MapView {
  zoom: number;
  lat: number;
  lon: number;
}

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
  if (parts.length !== 3 || parts.some((part) => part.trim() === '')) {
    return null;
  }
  const [zoom, lat, lon] = parts.map(Number);
  const valid =
    zoom >= 0 && zoom <= 24 && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return valid ? { zoom, lat, lon } : null;
}

export function viewParams(
  view: MapView | null,
  kind: ViewKind = 'map'
): Record<string, string> {
  const params: Record<string, string> = {};
  if (view) {
    // Five decimals of a degree are about a metre.
    const { zoom, lat, lon } = view;
    params[PARAM] = [zoom.toFixed(2), lat.toFixed(5), lon.toFixed(5)].join('/');
  }
  if (kind !== 'map') {
    params[KIND_PARAM] = kind;
  }
  return params;
}
