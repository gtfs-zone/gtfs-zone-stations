/**
 * The 3D buildings are a layer MapLibre accepts, on the basemap's own tiles
 * where it has them, and under every name and every part of the station.
 */

import {
  validateStyleMin,
  type LayerSpecification,
  type StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import { expect, test } from 'vitest';
import {
  shapeLayers,
  SHAPES_FILL_LAYER,
} from 'gtfs-zone-web-common/map/osm-shape-layers';
import {
  buildingsBefore,
  buildingSource,
  buildingsLayer,
  buildingsOpacity,
} from './buildings';

const vector: LayerSpecification[] = [
  {
    id: 'building',
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': 'building',
  },
  {
    id: 'oneway',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    layout: { 'icon-image': 'arrow' },
  },
  {
    id: 'rail',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
  },
  {
    id: 'street-names',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'transportation_name',
    layout: { 'text-field': ['get', 'name'] },
  },
];
const raster: LayerSpecification[] = [
  { id: 'osm', type: 'raster', source: 'osm' },
];
const own: LayerSpecification = {
  id: 'station-points',
  type: 'circle',
  source: 'stations',
};

test.each([true, false])('the layer is valid, dark %s', (dark) => {
  for (const focused of [true, false]) {
    const style: StyleSpecification = {
      version: 8,
      sources: {
        tiles: { type: 'vector', url: 'https://tiles.example/planet' },
      },
      layers: [buildingsLayer('tiles', dark, focused) as LayerSpecification],
    };
    expect(validateStyleMin(style)).toEqual([]);
  }
});

test('the tiles are those of the basemap, and an image basemap has none', () => {
  expect(buildingSource({ layers: [...vector, own] })).toBe('openmaptiles');
  expect(buildingSource({ layers: [...raster, own] })).toBeNull();
  const added = buildingsLayer('buildings', false, false);
  expect(buildingSource({ layers: [...raster, added, own] })).toBeNull();
});

test('names and the station stay above the buildings', () => {
  const before = (layers: LayerSpecification[]) =>
    buildingsBefore({ layers }, own.id);
  expect(before([...vector, own])).toBe('street-names');
  expect(before([...raster, own])).toBe(own.id);
});

test('buildings that are turned on later go under the shapes', () => {
  const shapes = shapeLayers('light', null, '#3b82f6') as LayerSpecification[];
  const names = vector.slice(-1);
  const layers = [...vector.slice(0, -1), ...shapes, ...names, own];
  expect(buildingsBefore({ layers }, SHAPES_FILL_LAYER)).toBe(
    SHAPES_FILL_LAYER
  );
});

test('buildings are see-through, more so behind a focused station', () => {
  expect(buildingsOpacity(true)).toBeLessThan(buildingsOpacity(false));
  expect(buildingsOpacity(false)).toBeLessThan(1);
});
