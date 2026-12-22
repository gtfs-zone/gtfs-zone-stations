/**
 * The city's buildings in 3D, from OpenStreetMap through OpenFreeMap's
 * OpenMapTiles tiles. Building heights are above ground only, and so is the
 * drawing: MapLibre has no way to draw a station below its street.
 */

import type {
  ExpressionSpecification,
  FillExtrusionLayerSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from 'maplibre-gl';

export const BUILDINGS_LAYER = 'buildings-3d';

const SOURCE = 'buildings';
const SOURCE_LAYER = 'building';
/** The host the default basemap is from; its TileJSON names OpenStreetMap. */
const TILES = 'https://tiles.openfreemap.org/planet';

const RISE_FROM = 14;
const RISEN = 15;

/** Behind a focused station the buildings are only a hint. */
const OPACITY = 0.6;
const FOCUS_OPACITY = 0.3;

type Style = Pick<StyleSpecification, 'layers'>;

/** The source of the basemap's own buildings; an image basemap has none. */
export function buildingSource({ layers }: Style): string | null {
  for (const layer of layers) {
    if (
      'source-layer' in layer &&
      layer['source-layer'] === SOURCE_LAYER &&
      layer.id !== BUILDINGS_LAYER
    ) {
      return layer.source;
    }
  }
  return null;
}

/** Under the basemap's names and everything from `ownLayer` up. */
export function buildingsBefore(
  { layers }: Style,
  ownLayer: string
): string | undefined {
  return layers.find(
    (layer) =>
      layer.id === ownLayer ||
      (layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined)
  )?.id;
}

export function buildingsOpacity(focused: boolean): number {
  return focused ? FOCUS_OPACITY : OPACITY;
}

export function buildingsLayer(
  source: string,
  dark: boolean,
  focused: boolean
): FillExtrusionLayerSpecification {
  const rising = (property: string) =>
    [
      'interpolate',
      ['linear'],
      ['zoom'],
      RISE_FROM,
      0,
      RISEN,
      ['get', property],
    ] as ExpressionSpecification;
  return {
    id: BUILDINGS_LAYER,
    type: 'fill-extrusion',
    source,
    'source-layer': SOURCE_LAYER,
    minzoom: RISE_FROM,
    // An outline whose parts are mapped would swallow them.
    filter: ['!=', ['get', 'hide_3d'], true],
    paint: {
      'fill-extrusion-color': dark ? '#5b6470' : '#c2c7ce',
      'fill-extrusion-height': rising('render_height'),
      'fill-extrusion-base': rising('render_min_height'),
      'fill-extrusion-opacity': buildingsOpacity(focused),
    },
  };
}

/** Adds the layer to the style that is loaded, unless it is there. */
export function addBuildings(
  map: MapLibreMap,
  ownLayer: string,
  dark: boolean,
  focused: boolean
): void {
  if (map.getLayer(BUILDINGS_LAYER)) {
    return;
  }
  const style = map.getStyle();
  let source = buildingSource(style);
  if (source === null) {
    source = SOURCE;
    if (!map.getSource(SOURCE)) {
      map.addSource(SOURCE, { type: 'vector', url: TILES });
    }
  }
  map.addLayer(
    buildingsLayer(source, dark, focused),
    buildingsBefore(style, ownLayer)
  );
}

export function removeBuildings(map: MapLibreMap): void {
  if (map.getLayer(BUILDINGS_LAYER)) {
    map.removeLayer(BUILDINGS_LAYER);
  }
}
