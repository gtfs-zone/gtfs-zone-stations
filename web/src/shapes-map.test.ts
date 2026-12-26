/**
 * The OSM shapes are layers MapLibre accepts on any ground; a focused floor
 * fades the shapes of other floors and no others, a focused shape all others; and they lie over the 3D
 * buildings and under names and the station (docs/adr/0006).
 */

import {
  createPropertyExpression,
  latest,
  validateStyleMin,
  type LayerSpecification,
  type StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import { expect, test } from 'vitest';
import type { OsmShapes } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { FADED, type MapGround } from 'gtfs-zone-web-common/marks/tokens';
import central from '../../fixtures/published/osm-shapes/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import { buildingsBefore } from './buildings';
import {
  shapeFeatures,
  shapeImages,
  shapeLayers,
  shapeOpacities,
  SHAPES_FILL_LAYER,
} from './shapes-map';
import { publishedShapes } from './published-station';

const shapes = publishedShapes(central as unknown as OsmShapes);
const grounds: MapGround[] = ['light', 'dark', 'satellite'];

test.each(grounds)('the layers are valid on %s ground', (ground) => {
  const names = shapeImages(ground).map(([name]) => name);
  for (const level of [null, -1, 0, -0.5]) {
    const style: StyleSpecification = {
      version: 8,
      sources: {
        'osm-shapes': { type: 'geojson', data: shapeFeatures(shapes) },
      },
      layers: shapeLayers(ground, level, '#3b82f6') as LayerSpecification[],
    };
    expect(validateStyleMin(style)).toEqual([]);
    const used = JSON.stringify(style.layers).match(
      /osm-shapes-\w+-(light|dark|satellite)/g
    )!;
    expect(new Set(used)).toEqual(new Set(names));
  }
  for (const [, { width, height, data }] of shapeImages(ground)) {
    expect(data).toHaveLength(width * height * 4);
  }
});

function opacityAt(
  level: number | null,
  levels: number[],
  focused: string | null = null
): number {
  const [, , value] = shapeOpacities(level, focused).find(
    ([layer]) => layer === SHAPES_FILL_LAYER
  )!;
  const { features } = shapeFeatures({
    ...shapes,
    shapes: [
      {
        id: 'way/1',
        tags: {},
        kind: 'platform',
        form: 'point',
        osmLevels: levels,
        levels,
        geometry: { type: 'Point', coordinates: [0, 0] },
      },
    ],
  });
  const made = createPropertyExpression(
    value as never,
    'fill-opacity',
    latest.paint_fill['fill-opacity'] as never
  );
  if (made.result === 'error') {
    throw new Error(JSON.stringify(made.value));
  }
  return made.value.evaluate({ zoom: 17 }, {
    type: 'Polygon',
    properties: features[0].properties,
  } as never) as number;
}

test('a focused floor fades the shapes of other floors only', () => {
  const full = opacityAt(null, [-1]);
  expect(opacityAt(-1, [-1])).toBe(full);
  expect(opacityAt(-1, [-2, -1])).toBe(full);
  expect(opacityAt(-1, [])).toBe(full);
  for (const others of [[1], [-1.5], [-11], [0, 2]]) {
    expect(opacityAt(-1, others)).toBeCloseTo(full * FADED);
  }
});

test('a focused shape fades every other, on any floor', () => {
  const full = opacityAt(null, [-1]);
  expect(opacityAt(null, [-1], 'way/1')).toBe(full);
  expect(opacityAt(null, [-1], 'way/2')).toBeCloseTo(full * FADED);
  expect(opacityAt(null, [], 'way/2')).toBeCloseTo(full * FADED);
});

test('no text of a tag reaches the map', () => {
  const [feature] = central.features;
  const evil = '<img src=x onerror=alert(1)>';
  const hostile = {
    ...feature,
    properties: { levels: [], tags: { entrance: evil, name: evil } },
  };
  const read = publishedShapes({
    ...central,
    features: [hostile],
  } as unknown as OsmShapes);
  expect(read.kinds).toEqual(['entrance']);
  expect(JSON.stringify(shapeFeatures(read))).not.toContain('img');
});

test('buildings that are turned on later go under the shapes', () => {
  const layer = (id: string, type: string, layout = {}) =>
    ({ id, type, source: 's', layout }) as LayerSpecification;
  const names = layer('names', 'symbol', { 'text-field': 'x' });
  const style = [
    layer('road', 'line'),
    ...(shapeLayers('light', null, '#3b82f6') as LayerSpecification[]),
    names,
    layer('station-points', 'circle'),
  ];
  expect(buildingsBefore({ layers: style }, SHAPES_FILL_LAYER)).toBe(
    SHAPES_FILL_LAYER
  );
});
