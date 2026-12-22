/**
 * Facts are counts of the published rows. Only the drawing leaves a row out:
 * the way back of a pathway published once per direction.
 */

import { expect, test } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import type { StationBundle } from './station-catalog';
import {
  drawnPathways,
  levelFacts,
  pathwaysByMode,
  webUrl,
} from './station-facts';

const bundle = deep as unknown as StationBundle;

test('levels are listed from the top, each with its stops', () => {
  const levels = levelFacts(bundle);
  const heights = levels.map(({ index }) => Number(index));
  expect(heights).toEqual([...heights].sort((a, b) => b - a));
  expect(levels).toHaveLength(bundle.counts.levels);
  expect(levels.reduce((sum, { stops }) => sum + stops, 0)).toBe(
    bundle.stops.filter((stop) => stop.level_id).length
  );
});

test('a level without a number goes last and keeps its id as name', () => {
  const levels = [
    { level_id: 'x', level_index: '', level_name: '' },
    { level_id: 'y', level_index: '-3', level_name: 'Deep' },
  ];
  expect(levelFacts({ ...bundle, levels })).toMatchObject([
    { name: 'Deep' },
    { name: 'x', index: '' },
  ]);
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

const way = (from: string, to: string, mode = '1', both = '0') => ({
  from_stop_id: from,
  to_stop_id: to,
  pathway_mode: mode,
  is_bidirectional: both,
});

test('two one-way rows of a mode are one line', () => {
  const there = way('a', 'b');
  expect(drawnPathways([there, way('b', 'a')])).toEqual([there]);
});

test('other pathways are all drawn', () => {
  const rows = [
    way('a', 'b'),
    way('a', 'b'),
    way('b', 'a', '2'),
    way('b', 'a', '1', '1'),
    way('c', 'c'),
    way('c', 'c'),
  ];
  expect(drawnPathways(rows)).toEqual(rows);
});

test('only web pages become links', () => {
  expect(webUrl('https://example.org/a')).toBe('https://example.org/a');
  expect(webUrl('javascript:alert(1)')).toBeNull();
  expect(webUrl('see the website')).toBeNull();
});
