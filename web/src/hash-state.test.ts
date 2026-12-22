/** A link opens what it was copied from, and bad values in one are left out. */

import { expect, test } from 'vitest';
import { formatHash, parseHash, type ExplorerState } from './hash-state';
import { NO_FILTERS } from './station-filter';

const HOME: ExplorerState = {
  station: null,
  level: null,
  filters: NO_FILTERS,
  view: null,
};

test('a full state survives the round trip', () => {
  const state: ExplorerState = {
    station: 'gtfs:f-0000000001:Market/Süd 1.0&level=x#+%2F',
    level: 'L 1/2',
    filters: {
      query: 'süd & west',
      source: 'gtfs',
      country: 'unknown',
      hasPathways: true,
    },
    view: { zoom: 16.25, lat: -33.45, lon: -70.66667 },
  };
  expect(parseHash(formatHash(state))).toEqual(state);
});

test('nothing to say is an empty hash', () => {
  expect(formatHash(HOME)).toBe('');
  expect(parseHash('')).toEqual(HOME);
});

test.each([
  '#source=x&country=germany&pathways=yes',
  '#level=1',
  '#map=1/2',
  '#map=5/91/0',
  '#map=//',
  '#map=a/b/c',
])('%s says nothing', (hash) => {
  expect(parseHash(hash)).toEqual(HOME);
});
