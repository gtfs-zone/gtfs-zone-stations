/**
 * One whole number moves OSM's floors to the feed's: the one that puts most
 * platforms on a floor with a stop beside them (docs/adr/0006).
 */

import { expect, test } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import { bestShift, shiftShapes, shiftVotes } from './floor-shift';
import { layoutStation } from './diagram-layout';
import { shapesOnPlates } from './plate-shapes';
import type { LevelRow, StationBundle, StopRow } from './station-catalog';
import { buildGraph } from './station-graph';
import type { StationShape, StationShapes } from './station-shapes';

const [LAT, LON] = [52, 13];
const NORTH = 1 / 111_320;
const EAST = NORTH / Math.cos((LAT / 180) * Math.PI);

/** Platforms are 10 m wide and stand 100 m apart, one for each `at`. */
const platform = (
  at: number,
  osmLevels: number[],
  tags: Record<string, string> = { railway: 'platform' }
): StationShape => ({
  id: `way/${at}`,
  kind: 'platform',
  form: 'area',
  osmLevels,
  levels: osmLevels,
  tags,
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ].map(([x, y]) => [LON + (at * 100 + x) * EAST, LAT + y * NORTH]),
    ],
  },
});

const stop = (at: number, level: string, x = 5, location_type = '0') =>
  ({
    stop_id: `${at} ${level} ${x}`,
    location_type,
    level_id: level,
    parent_station: 'S',
    stop_lon: String(LON + (at * 100 + x) * EAST),
    stop_lat: String(LAT + 5 * NORTH),
  }) as StopRow;

const graphOf = (...stops: StopRow[]) =>
  buildGraph({
    ...(deep as unknown as StationBundle),
    stops: [
      { stop_id: 'S', location_type: '1' } as unknown as StopRow,
      ...stops,
    ],
    levels: ['-3', '-2', '-1', '0', '0.5', '1', '2'].map(
      (index) => ({ level_id: index, level_index: index }) as LevelRow
    ),
    pathways: [],
  });

const setOf = (...shapes: StationShape[]): StationShapes => ({
  id: 'S',
  shapes,
  kinds: ['platform'],
  shift: 0,
  license: { urls: [], spdxIds: [], flags: {} },
});

const shiftOf = (stops: StopRow[], ...shapes: StationShape[]) =>
  bestShift(shiftVotes(graphOf(...stops), setOf(...shapes)));

test('most platforms win', () => {
  const stops = [stop(0, '-3'), stop(1, '-1'), stop(2, '2')];
  const shapes = [platform(0, [-2]), platform(1, [0]), platform(2, [2])];
  expect(shiftOf(stops, ...shapes)).toBe(-1);
});

test('a platform votes once for a shift, however many stops it has', () => {
  const stops = [
    ...[1, 3, 5, 7].map((x) => stop(0, '2', x)),
    stop(1, '0'),
    stop(2, '0'),
  ];
  const shapes = [platform(0, [0]), platform(1, [1]), platform(2, [1])];
  expect(shiftOf(stops, ...shapes)).toBe(-1);
  const votes = shiftVotes(
    graphOf(stop(0, '-1'), stop(0, '0')),
    setOf(platform(0, [0, 1]))
  );
  expect(Object.fromEntries(votes)).toEqual({ '-2': 1, '-1': 1, '0': 1 });
});

test('a tie goes to the smallest move, and then down', () => {
  const [near, far] = [platform(0, [0]), platform(1, [0])];
  expect(shiftOf([stop(0, '1'), stop(1, '-2')], near, far)).toBe(1);
  expect(shiftOf([stop(0, '2'), stop(1, '0')], near, far)).toBe(0);
  for (const stops of [
    [stop(0, '1'), stop(1, '-1')],
    [stop(0, '-1'), stop(1, '1')],
  ]) {
    expect(shiftOf(stops, near, far)).toBe(-1);
  }
});

test('only stops where trains board, within 8 m, are compared', () => {
  const shape = platform(0, [0]);
  expect(shiftOf([stop(0, '1', 17.9)], shape)).toBe(1);
  expect(shiftOf([stop(0, '1', 18.1)], shape)).toBe(0);
  for (const [type, shift] of [
    ['', 1],
    ['4', 1],
    ['2', 0],
    ['3', 0],
  ] as const) {
    expect(shiftOf([stop(0, '1', 5, type)], shape)).toBe(shift);
  }
});

test('nothing to compare moves nothing', () => {
  const stops = [stop(0, '1')];
  expect(shiftOf(stops)).toBe(0);
  expect(shiftOf(stops, platform(0, []))).toBe(0);
  expect(shiftOf(stops, platform(0, [0], { indoor: 'room' }))).toBe(0);
  expect(shiftOf(stops, platform(0, [0], { railway: 'platform_edge' }))).toBe(
    0
  );
  expect(shiftOf([{ ...stops[0], stop_lat: '' }], platform(0, [0]))).toBe(0);
  expect(shiftOf([stop(0, 'unknown')], platform(0, [0]))).toBe(0);
  // Half a floor is no whole number.
  expect(shiftOf([stop(0, '0.5')], platform(0, [0]))).toBe(0);
});

test('every shape moves, both ends of a flight too, and what OSM says stays', () => {
  const stairs: StationShape = {
    ...platform(1, [-1, 0]),
    kind: 'stairs',
    form: 'line',
    ends: [-1, 0],
    geometry: {
      type: 'LineString',
      coordinates: [
        [LON, LAT],
        [LON + 10 * EAST, LAT],
      ],
    },
  };
  const all = setOf(platform(0, [0]), stairs);
  expect(shiftShapes(all, 0)).toBe(all);
  const moved = shiftShapes(all, -1);
  expect(moved.shift).toBe(-1);
  expect(moved.shapes.map(({ levels }) => levels)).toEqual([[-1], [-2, -1]]);
  expect(moved.shapes[1].ends).toEqual([-2, -1]);
  expect(moved.shapes.map(({ osmLevels }) => osmLevels)).toEqual([
    [0],
    [-1, 0],
  ]);
  expect(shiftShapes(moved, 2).shapes[0].levels).toEqual([2]);

  const layout = layoutStation(graphOf(stop(0, '-1'), stop(0, '-2')));
  const { plates, flights } = shapesOnPlates(layout, moved);
  expect(plates.map(({ hits }) => hits.length)).toEqual([1, 0]);
  expect(flights.map(({ rows }) => rows)).toEqual([[1, 0]]);
});
