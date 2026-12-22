/** What a link to the explorer says, to and from the URL hash. */

import {
  NO_FILTERS,
  UNKNOWN_COUNTRY,
  type StationFilters,
} from './station-filter';

export interface MapView {
  zoom: number;
  lat: number;
  lon: number;
}

export interface ExplorerState {
  station: string | null;
  /** The `level_id` that is not dimmed; null shows every level alike. */
  level: string | null;
  filters: StationFilters;
  /** Null leaves the map where the selection puts it. */
  view: MapView | null;
}

function parseView(value: string | null): MapView | null {
  const parts = value?.split('/') ?? [];
  if (parts.length !== 3 || parts.some((part) => part.trim() === '')) {
    return null;
  }
  const [zoom, lat, lon] = parts.map(Number);
  const valid =
    zoom >= 0 && zoom <= 24 && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return valid ? { zoom, lat, lon } : null;
}

/** Reads a hash, with or without its `#`; what it cannot read is left out. */
export function parseHash(hash: string): ExplorerState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const source = params.get('source');
  const country = params.get('country') ?? '';
  const station = params.get('station') || null;
  return {
    station,
    level: (station && params.get('level')) || null,
    filters: {
      ...NO_FILTERS,
      query: params.get('q') ?? '',
      source: source === 'gtfs' || source === 'osm' ? source : null,
      country:
        /^[A-Z]{2}$/.test(country) || country === UNKNOWN_COUNTRY
          ? country
          : null,
      hasPathways: params.get('pathways') === '1',
    },
    view: parseView(params.get('map')),
  };
}

/** The hash of a state, `#` included; empty when there is nothing to say. */
export function formatHash(state: ExplorerState): string {
  const { station, level, filters, view } = state;
  const params = new URLSearchParams();
  if (station) {
    params.set('station', station);
    if (level) {
      params.set('level', level);
    }
  }
  if (filters.query) {
    params.set('q', filters.query);
  }
  if (filters.source) {
    params.set('source', filters.source);
  }
  if (filters.country) {
    params.set('country', filters.country);
  }
  if (filters.hasPathways) {
    params.set('pathways', '1');
  }
  if (view) {
    // Five decimals of a degree are about a metre.
    const place = [
      view.zoom.toFixed(2),
      view.lat.toFixed(5),
      view.lon.toFixed(5),
    ];
    params.set('map', place.join('/'));
  }
  // The slashes and colons of ids and views are legal in a fragment.
  const text = params.toString().replace(/%3A/g, ':').replace(/%2F/g, '/');
  return text ? `#${text}` : '';
}
