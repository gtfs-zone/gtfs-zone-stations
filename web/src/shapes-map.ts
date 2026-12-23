/**
 * The OSM shapes on the map, as quiet layers under the station's nodes and
 * pathways. No layer of theirs answers a click.
 */

import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
} from 'maplibre-gl';
import { buildingsBefore } from './buildings';
import {
  CORRIDOR_DASH,
  MARK_PX,
  OSM_CREDIT,
  SHAPE_LOOKS,
  shapeColor,
} from './shape-look';
import {
  SHAPE_KINDS,
  type ShapeForm,
  type ShapeKind,
  type StationShapes,
} from './station-shapes';

const SOURCE = 'osm-shapes';
/** The lowest of the layers. */
export const SHAPES_FILL_LAYER = 'osm-shapes-fill';
const HATCH_LAYER = 'osm-shapes-hatch';
const LINE_LAYER = 'osm-shapes-line';
const PATH_LAYER = 'osm-shapes-path';
const STAIRS_LAYER = 'osm-shapes-stairs';
const MARK_LAYER = 'osm-shapes-mark';

const FROM_ZOOM = 14;
const MARKS_FROM_ZOOM = 16;
/** What a shape on another floor than the focused one keeps of its opacity. */
const FADED = 0.12;

/** What the ground is like that the shapes lie on. */
export type Ground = 'light' | 'dark' | 'image';

const floorKey = (level: number) => `|${level}|`;

/**
 * The floors are one string, `|-1||0|`: a list in a property is text by the
 * time some parts of MapLibre read it.
 */
export function shapeFeatures({
  shapes,
}: StationShapes): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: shapes.map(({ kind, form, levels, geometry }) => ({
      type: 'Feature',
      geometry,
      properties: { kind, form, floors: levels.map(floorKey).join('') },
    })),
  };
}

const byKind = (value: (kind: ShapeKind) => string | number) =>
  [
    'match',
    ['get', 'kind'],
    ...SHAPE_KINDS.flatMap((kind) => [kind, value(kind)]),
    value('room'),
  ] as unknown as ExpressionSpecification;

/** Shapes of the floor and those without any stay; the others fade. */
function onFloor(
  opacity: number | ExpressionSpecification,
  level: number | null
): number | ExpressionSpecification {
  return level === null
    ? opacity
    : ([
        '*',
        opacity,
        [
          'case',
          [
            'any',
            ['==', ['get', 'floors'], ''],
            ['in', floorKey(level), ['get', 'floors']],
          ],
          1,
          FADED,
        ],
      ] as unknown as ExpressionSpecification);
}

/** The opacity of each layer, which is all that a focus changes. */
export function shapeOpacities(
  level: number | null
): Array<
  [
    layer: string,
    property: 'fill-opacity' | 'line-opacity' | 'icon-opacity',
    value: number | ExpressionSpecification,
  ]
> {
  const { line } = SHAPE_LOOKS.stairs;
  return [
    [
      SHAPES_FILL_LAYER,
      'fill-opacity',
      onFloor(
        byKind((kind) => SHAPE_LOOKS[kind].fill),
        level
      ),
    ],
    [HATCH_LAYER, 'fill-opacity', onFloor(line, level)],
    [
      LINE_LAYER,
      'line-opacity',
      onFloor(
        byKind((kind) => SHAPE_LOOKS[kind].line),
        level
      ),
    ],
    [PATH_LAYER, 'line-opacity', onFloor(SHAPE_LOOKS.corridor.line, level)],
    [STAIRS_LAYER, 'line-opacity', onFloor(line, level)],
    [MARK_LAYER, 'icon-opacity', onFloor(1, level)],
  ];
}

const isForm = (form: ShapeForm) => ['==', ['get', 'form'], form];
const isKind = (kind: ShapeKind) => ['==', ['get', 'kind'], kind];
const all = (...tests: unknown[]) => ['all', ...tests] as FilterSpecification;

const imageName = (what: string, ground: Ground) =>
  `osm-shapes-${what}-${ground}`;

/** The lowest first. */
export function shapeLayers(
  ground: Ground,
  level: number | null
): LayerSpecification[] {
  const color = byKind((kind) => shapeColor(kind, ground === 'image'));
  // Metres on the ground, so that a stair is as wide at every zoom.
  const stairWidth = [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    16,
    2,
    20,
    32,
  ] as unknown as ExpressionSpecification;
  const layers: LayerSpecification[] = [
    {
      id: SHAPES_FILL_LAYER,
      type: 'fill',
      source: SOURCE,
      filter: all(isForm('area')),
      paint: { 'fill-color': color },
    },
    {
      id: HATCH_LAYER,
      type: 'fill',
      source: SOURCE,
      filter: all(isForm('area'), isKind('stairs')),
      paint: { 'fill-pattern': imageName('hatch', ground) },
    },
    {
      id: LINE_LAYER,
      type: 'line',
      source: SOURCE,
      filter: [
        'any',
        isForm('area'),
        all(
          isForm('line'),
          ['!=', ['get', 'kind'], 'corridor'],
          ['!=', ['get', 'kind'], 'stairs']
        ),
      ] as unknown as FilterSpecification,
      paint: {
        'line-color': color,
        'line-width': byKind((kind) => SHAPE_LOOKS[kind].width),
      },
    },
    {
      id: PATH_LAYER,
      type: 'line',
      source: SOURCE,
      filter: all(isForm('line'), isKind('corridor')),
      paint: {
        'line-color': color,
        'line-width': SHAPE_LOOKS.corridor.width,
        'line-dasharray': CORRIDOR_DASH,
      },
    },
    {
      id: STAIRS_LAYER,
      type: 'line',
      source: SOURCE,
      filter: all(isForm('line'), isKind('stairs')),
      paint: {
        'line-color': color,
        'line-width': stairWidth,
        // In widths of the line: treads across it.
        'line-dasharray': [0.18, 0.18],
      },
    },
    {
      id: MARK_LAYER,
      type: 'symbol',
      source: SOURCE,
      filter: all(isForm('point')),
      minzoom: MARKS_FROM_ZOOM,
      layout: {
        'icon-image': [
          'match',
          ['get', 'kind'],
          'elevator',
          imageName('elevator', ground),
          imageName('entrance', ground),
        ],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
  ];
  const opacities = shapeOpacities(level);
  return layers.map(
    (layer) =>
      ({
        minzoom: FROM_ZOOM,
        ...layer,
        paint: {
          ...layer.paint,
          ...Object.fromEntries(
            opacities
              .filter(([id]) => id === layer.id)
              .map(([, property, value]) => [property, value])
          ),
        },
      }) as LayerSpecification
  );
}

interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

const PIXEL_RATIO = 2;

type Rgba = [number, number, number, number];

const rgba = (hex: string): Rgba => [
  ...([1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ]),
  255,
];

function picture(size: number, colorAt: (x: number, y: number) => Rgba) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data.set(colorAt(x, y), (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data } satisfies Picture;
}

/** The marks and the hatch, by the names the layers ask for. */
export function shapeImages(ground: Ground): Array<[string, Picture]> {
  const bright = ground === 'image';
  const [entrance, elevator, stairs] = (
    ['entrance', 'elevator', 'stairs'] as const
  ).map((kind) => rgba(shapeColor(kind, bright)));
  const inside = rgba(ground === 'light' ? '#ffffff' : '#1d232a');
  const size = MARK_PX * PIXEL_RATIO;
  const square = (rim: Rgba, core: Rgba) =>
    picture(size, (x, y) =>
      Math.min(x, y, size - 1 - x, size - 1 - y) < 3 ? rim : core
    );
  return [
    [imageName('entrance', ground), square(entrance, inside)],
    [imageName('elevator', ground), square(inside, elevator)],
    [
      imageName('hatch', ground),
      picture(8, (x, y) => ((x + y) % 8 < 3 ? stairs : [0, 0, 0, 0])),
    ],
  ];
}

const layerIds = shapeOpacities(null).map(([id]) => id);

/** Adds the layers to the style that is loaded, hidden without shapes. */
export function addShapes(
  map: MapLibreMap,
  ownLayer: string,
  ground: Ground
): void {
  if (map.getSource(SOURCE)) {
    return;
  }
  map.addSource(SOURCE, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    attribution: OSM_CREDIT,
  });
  for (const [name, image] of shapeImages(ground)) {
    if (!map.hasImage(name)) {
      map.addImage(name, image, { pixelRatio: PIXEL_RATIO });
    }
  }
  const before = buildingsBefore(map.getStyle(), ownLayer);
  for (const layer of shapeLayers(ground, null)) {
    map.addLayer(
      { ...layer, layout: { ...layer.layout, visibility: 'none' } } as never,
      before
    );
  }
}

/** Fills the layers with a station's shapes, or hides them. */
export function setShapes(
  map: MapLibreMap,
  shapes: StationShapes | null
): void {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (!source) {
    return;
  }
  if (shapes) {
    source.setData(shapeFeatures(shapes));
  }
  // A hidden layer also takes the credit off the map.
  for (const id of layerIds) {
    map.setLayoutProperty(id, 'visibility', shapes ? 'visible' : 'none');
  }
}

export function setShapesFloor(map: MapLibreMap, level: number | null): void {
  for (const [layer, property, value] of shapeOpacities(level)) {
    if (map.getLayer(layer)) {
      map.setPaintProperty(layer, property, value);
    }
  }
}
