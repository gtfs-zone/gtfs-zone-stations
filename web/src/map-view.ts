/** Where the map is, as the `map` parameter of the URL hash. */

export interface MapView {
  zoom: number;
  lat: number;
  lon: number;
}

const PARAM = 'map';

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

export function viewParams(view: MapView | null): Record<string, string> {
  if (!view) {
    return {};
  }
  // Five decimals of a degree are about a metre.
  const { zoom, lat, lon } = view;
  return {
    [PARAM]: [zoom.toFixed(2), lat.toFixed(5), lon.toFixed(5)].join('/'),
  };
}
