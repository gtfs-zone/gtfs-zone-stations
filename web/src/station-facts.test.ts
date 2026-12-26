/** Facts are counts of the published rows. */

import { expect, test } from 'vitest';
import type {
  StationBundle,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import {
  levelFacts,
  pathwaysByMode,
  stopsByKind,
  totalsOf,
  webUrl,
} from './station-facts';

const bundle = deep as unknown as StationBundle;

test('levels are listed from the top, each with its stops', () => {
  const levels = levelFacts(bundle);
  const heights = levels.map(({ level }) => Number(level.level_index));
  expect(heights).toEqual([...heights].sort((a, b) => b - a));
  expect(levels).toHaveLength(bundle.counts.levels);
  expect(levels.reduce((sum, { stops }) => sum + stops, 0)).toBe(
    bundle.stops.filter((stop) => stop.level_id).length
  );
});

test('a level without a number goes last', () => {
  const levels = [
    { level_id: 'x', level_index: '', level_name: '' },
    { level_id: 'y', level_index: '-3', level_name: 'Deep' },
  ];
  const ids = levelFacts({ ...bundle, levels }).map(
    ({ level }) => level.level_id
  );
  expect(ids).toEqual(['y', 'x']);
});

test('every stop is of one kind, an unknown location_type included', () => {
  const stops = ['', '0', '2', '3', '4', '9'].map((location_type) => ({
    stop_id: `stop-${location_type}`,
    location_type,
  }));
  const kinds = stopsByKind(stops);
  expect(kinds.platforms).toHaveLength(2);
  expect(kinds.others).toEqual([{ stop_id: 'stop-9', location_type: '9' }]);
  expect(Object.values(kinds).flat()).toHaveLength(stops.length);
});

test('the totals are sums over the index', () => {
  const stations = index.stations as StationEntry[];
  const totals = totalsOf(stations);
  expect(totals.stations).toBe(stations.length);
  expect(totals.feeds).toBe(2);
  expect(totals.pathways).toBe(
    stations.reduce((sum, { counts }) => sum + counts.pathways, 0)
  );
});

test('every pathway row is counted under its published mode', () => {
  const rows = ['1', '7', '1', '', '9', '10'].map((pathway_mode) => ({
    pathway_mode,
  }));
  expect(pathwaysByMode([...rows, {}])).toEqual([
    ['', 2],
    ['1', 2],
    ['7', 1],
    ['9', 1],
    ['10', 1],
  ]);
});

test('only web pages become links', () => {
  expect(webUrl('https://example.org/a')).toBe('https://example.org/a');
  expect(webUrl('javascript:alert(1)')).toBeNull();
  expect(webUrl('see the website')).toBeNull();
});
