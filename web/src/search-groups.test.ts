/** Stations are found by name and by stop_id, nodes only in their station. */

import { expect, test } from 'vitest';
import type {
  StationBundle,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import { searchGroups, stationEntries } from './search-groups';
import { publishedGraph } from './published-station';

const entries = stationEntries(index.stations as StationEntry[]);

test('a station is matched on its name, with and without accents, and its id', () => {
  const market = entries.find(({ haystack }) => haystack.includes('Market'))!;
  expect(market.haystack).toContain('Market/Süd 1.0');
  expect(market.haystack).toContain('market/sud 1.0');
});

test('the nodes of the focused station come first, and are built once', () => {
  expect(searchGroups(entries, null)).toHaveLength(1);
  const graph = publishedGraph(deep as unknown as StationBundle);
  const [nodes, stations] = searchGroups(entries, graph);
  expect(nodes.entries).toHaveLength(deep.stops.length - 1);
  expect(nodes.entries[0].haystack).toContain('deep-entrance');
  expect(stations.entries).toBe(entries);
  expect(searchGroups(entries, graph)[0].entries).toBe(nodes.entries);
});
