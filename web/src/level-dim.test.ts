/**
 * Picking a level dims the pathways with no end on it and the other stops.
 * The expressions are evaluated by MapLibre's own style engine.
 */

import { expression, type Feature } from '@maplibre/maplibre-gl-style-spec';
import { expect, test } from 'vitest';
import {
  addPathwayLevels,
  pathwayOpacity,
  stopOpacity,
  type Opacity,
} from './level-dim';

function evaluate(opacity: Opacity, properties: object): unknown {
  const parsed = expression.createExpression(
    opacity,
    'layers[0].paint.line-opacity'
  );
  if (parsed.result === 'error') {
    throw new Error(JSON.stringify(parsed.value));
  }
  return parsed.value.evaluate({ zoom: 16 }, {
    type: 'Point',
    properties,
  } as unknown as Feature);
}

const levels = new Map([
  ['a', 'top'],
  ['b', 'low'],
]);

function pathway(from_stop_id: string, to_stop_id: string): object {
  const { features } = addPathwayLevels(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [] },
          properties: { from_stop_id, to_stop_id },
        },
      ],
    },
    levels
  );
  return features[0].properties!;
}

test('a pathway is lit when either end is on the level', () => {
  const opacity = pathwayOpacity('low', 0.8);
  expect(evaluate(opacity, pathway('a', 'b'))).toBe(0.8);
  expect(evaluate(opacity, pathway('a', 'a'))).toBeLessThan(0.2);
  expect(evaluate(opacity, pathway('a', 'no level'))).toBeLessThan(0.2);
});

test('stops of other levels are dimmed, the station is not', () => {
  const opacity = stopOpacity('low');
  const stop = { location_type: 0, level_id: 'low' };
  expect(evaluate(opacity, stop)).toBe(1);
  expect(evaluate(opacity, { ...stop, level_id: 'top' })).toBeLessThan(0.2);
  expect(evaluate(opacity, { location_type: 1, level_id: '' })).toBe(1);
});

test('no level dims nothing', () => {
  expect(pathwayOpacity(null, 0.8)).toBe(0.8);
  expect(stopOpacity(null)).toBe(1);
});
