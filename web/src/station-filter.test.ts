/** The list shows most pathways first, and every filter must match. */

import { expect, test } from 'vitest';
import index from '../../fixtures/published/index.json';
import type { StationEntry } from './station-catalog';
import { filterStations, NO_FILTERS, sortStations } from './station-filter';

const stations = index.stations as StationEntry[];
const ids = (filters: Partial<typeof NO_FILTERS>, from = stations) =>
  filterStations(from, { ...NO_FILTERS, ...filters }).map(({ id }) => id);

test('most pathways first, whatever the order given', () => {
  const sorted = sortStations(stations);
  const counts = sorted.map((entry) => entry.counts.pathways);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  expect(sortStations([...stations].reverse())).toEqual(sorted);
});

test('no filter keeps every station', () => {
  expect(ids({})).toHaveLength(stations.length);
});

test('search ignores case and accents and needs every word', () => {
  expect(ids({ query: 'market SUD' })).toEqual([
    'gtfs:f-0000000001:Market/Süd 1.0',
  ]);
  expect(ids({ query: 'market nowhere' })).toEqual([]);
});

test('filters by source, country and pathways', () => {
  expect(ids({ source: 'osm' })).toEqual(['osm:node/1001']);
  expect(ids({ country: 'FR' })).toEqual([]);
  const [first, ...rest] = stations;
  const mixed = [{ ...first, country: null }, ...rest];
  expect(ids({ country: 'unknown' }, mixed)).toEqual([first.id]);
  expect(ids({ hasPathways: true })).toEqual(
    stations.filter((s) => s.counts.pathways > 0).map((s) => s.id)
  );
});
