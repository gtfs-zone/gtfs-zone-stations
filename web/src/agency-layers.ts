/**
 * The dots of the agencies: web-common's stop markers held at one size, since
 * their own sizes are for the zooms at which one sees stations.
 */

import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import {
  stopLayerId,
  stopMarkerLayers,
  type StopMarkerStacks,
} from 'gtfs-zone-web-common/map/stop-marker-style';
import type { MapGround } from 'gtfs-zone-web-common/marks/tokens';

export const AGENCIES_SOURCE = 'agencies';
const PREFIX = 'agencies';
export const AGENCIES_CLICK_LAYER = stopLayerId(PREFIX, 'clickarea');

/** From here the stations show, and the dots fade over them. */
export const STATIONS_FROM_ZOOM = 7;
/** By here the dots are gone. */
export const AGENCIES_UNTIL_ZOOM = 7.25;

/** The zoom whose stop markers the dots look like. */
const LOOK_ZOOM = 13;

/** What fades of the layers drawn; the others are never seen. */
const OPACITIES: Record<string, readonly string[]> = {
  [stopLayerId(PREFIX, 'rim')]: ['circle-opacity'],
  [stopLayerId(PREFIX, 'marker')]: ['circle-opacity', 'circle-stroke-opacity'],
  [stopLayerId(PREFIX, 'rings')]: ['icon-opacity'],
  [stopLayerId(PREFIX, 'names')]: ['text-opacity'],
  [stopLayerId(PREFIX, 'room')]: [],
  [AGENCIES_CLICK_LAYER]: [],
};

// It reads nothing but the zoom: MapLibre would otherwise stretch it to 8.
const FADE: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  STATIONS_FROM_ZOOM,
  1,
  AGENCIES_UNTIL_ZOOM,
  0,
];

function atLookZoom(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.length === 1 && value[0] === 'zoom'
      ? // A bare number would make a filter one of the old syntax.
        ['literal', LOOK_ZOOM]
      : value.map(atLookZoom);
  }
  return value && typeof value === 'object'
    ? Object.fromEntries(
        Object.entries(value).map(([key, part]) => [key, atLookZoom(part)])
      )
    : value;
}

function held(layer: LayerSpecification): LayerSpecification {
  const { paint, ...rest } = atLookZoom(layer) as LayerSpecification;
  const fades = OPACITIES[layer.id].map((name) => [name, FADE]);
  return {
    ...rest,
    minzoom: 0,
    maxzoom: AGENCIES_UNTIL_ZOOM,
    paint: { ...paint, ...Object.fromEntries(fades) },
  } as LayerSpecification;
}

export function agencyLayers(ground: MapGround): StopMarkerStacks {
  const { markers, labels } = stopMarkerLayers({
    prefix: PREFIX,
    source: AGENCIES_SOURCE,
    ground,
    // Of the halo, which the dots do without.
    accent: 'transparent',
    fade: 'insides',
    dimmed: false,
    focused: null,
    filter: null,
  });
  const drawn = (layers: LayerSpecification[]) =>
    layers.filter(({ id }) => id in OPACITIES).map(held);
  return { markers: drawn(markers), labels: drawn(labels) };
}
