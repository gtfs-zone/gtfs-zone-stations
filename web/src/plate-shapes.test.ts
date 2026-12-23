/**
 * A shape is on the plate whose `level_index` equals one of its OSM levels and
 * on no other; the rest is counted, never shifted to a plate (docs/adr/0006).
 */

import { expect, test } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import { layersScene } from './diagram-layers';
import { layoutStation } from './diagram-layout';
import { shapesOnPlates } from './plate-shapes';
import type { LevelRow, StationBundle, StopRow } from './station-catalog';
import { buildGraph } from './station-graph';
import { kindOf, type ShapeKind, type StationShapes } from './station-shapes';

const LAT = 52;
const LON = 13;
/** Degrees that a metre takes there. */
const [EAST, NORTH] = [
  1 / (111_320 * Math.cos((LAT / 180) * Math.PI)),
  1 / 111_320,
];

const stop = (stop_id: string, level_id: string, x: number, y: number) =>
  ({
    stop_id,
    level_id,
    location_type: '3',
    parent_station: 'S',
    stop_lat: String(LAT + y * NORTH),
    stop_lon: String(LON + x * EAST),
  }) as StopRow;

const level = (level_id: string, level_index: string) =>
  ({ level_id, level_index, level_name: '' }) as LevelRow;

const graph = buildGraph({
  ...(deep as unknown as StationBundle),
  stops: [
    { stop_id: 'S', location_type: '1' } as unknown as StopRow,
    stop('a', 'street', -50, 0),
    stop('b', 'street', 50, 0),
    stop('c', 'low', -50, 0),
    stop('d', 'low', 50, 0),
    stop('e', 'none', 0, 0),
  ],
  levels: [level('street', '-0'), level('low', '-1.0'), level('none', '')],
  pathways: [],
});
const layout = layoutStation(graph);

function platform(
  levels: number[],
  half = 40,
  kind: ShapeKind = 'platform'
): StationShapes['shapes'][number] {
  const corners = [
    [-half, -3],
    [half, -3],
    [half, 3],
    [-half, 3],
    [-half, -3],
  ].map(([x, y]) => [LON + x * EAST, LAT + y * NORTH]);
  return {
    kind,
    form: 'area',
    levels,
    geometry: { type: 'Polygon', coordinates: [corners] },
  };
}

const setOf = (...shapes: StationShapes['shapes']): StationShapes => ({
  id: 'gtfs:f-1:S',
  shapes,
  kinds: [],
  license: { urls: [], spdxIds: [], flags: {} },
});

const on = (...shapes: StationShapes['shapes']) =>
  shapesOnPlates(layout, setOf(...shapes));
const filled = ({ plates }: ReturnType<typeof on>) =>
  plates.map(({ paths }) => paths.length > 0);

test('a shape is on every plate its levels name, and on no other', () => {
  expect(layout.rows.map(({ index }) => index)).toEqual([0, -1, null]);
  expect(filled(on(platform([-1])))).toEqual([false, true, false]);
  expect(filled(on(platform([-1, 0])))).toEqual([true, true, false]);
  expect(filled(on(platform([0, 7])))).toEqual([true, false, false]);
});

test('a level that no plate has and no level at all are counted apart', () => {
  const result = on(platform([-2]), platform([-0.5]), platform([]));
  expect(filled(result)).toEqual([false, false, false]);
  expect(result).toMatchObject({
    kinds: [],
    onOtherLevel: 2,
    withoutLevel: 1,
  });
});

test('a shape is in the metres of the nodes', () => {
  const [{ d }] = on(platform([0])).plates[0].paths;
  expect(d).toBe('M-40 -3L40 -3L40 3L-40 3Z');
});

test('a plate grows for a shape nearby, and a long one hangs over', () => {
  const widest = (result: ReturnType<typeof on>) =>
    Math.max(...result.plates[0].reached.map(({ x }) => x));
  const near = on(platform([0], 60));
  expect(widest(near)).toBeCloseTo(60, 0);
  expect(near.overhangs).toBe(false);
  const long = on(platform([0], 60), platform([0], 400));
  expect(widest(long)).toBeCloseTo(60, 0);
  expect(long.overhangs).toBe(true);
  expect(long.plates[0].paths[0].d).toContain('400');
});

test('the caption says what is not on a plate and that numbers may differ', () => {
  const draw = (shapes: ReturnType<typeof on> | null) =>
    layersScene(
      graph,
      layout,
      { type: 'station', station: 'S' },
      {
        width: 800,
        height: 600,
        top: 0,
        turns: 0,
        gap: 1,
        zoom: 1,
        shapes,
        palette: {
          surface: '#fff',
          ground: '#eee',
          text: '#000',
          accent: '#00f',
          onAccent: '#fff',
        },
      }
    );
  const { markup, notes } = draw(
    on(platform([0]), platform([0], 9, 'stairs'), platform([9]), platform([]))
  );
  const said = notes.join(' ');
  expect(said).toContain('the numbers may differ');
  expect(said).toContain('1 shape has no level');
  expect(said).toContain('1 shape is on an OSM level that no plate has');
  expect(markup).toContain('matrix(');
  expect(markup).not.toMatch(/NaN|Infinity|undefined/);
  expect(draw(null).notes).toHaveLength(1);
  // With nothing drawn there is nothing to explain but the count.
  expect(draw(on(platform([]))).notes).toHaveLength(2);
});

test.each([
  ['platform', { railway: 'platform' }, 'area'],
  ['platform', { public_transport: 'platform', indoor: 'room' }, 'area'],
  ['platform', { railway: 'platform_edge' }, 'line'],
  ['stairs', { highway: 'steps', conveying: 'forward' }, 'line'],
  ['stairs', { indoor: 'room', stairs: 'yes', conveying: 'no' }, 'area'],
  ['elevator', { highway: 'elevator', indoor: 'yes' }, 'point'],
  ['entrance', { railway: 'subway_entrance' }, 'point'],
  ['corridor', { highway: 'footway', indoor: 'yes' }, 'line'],
  ['wall', { indoor: 'wall' }, 'line'],
  ['room', { indoor: 'room' }, 'area'],
  ['area', { indoor: 'level' }, 'area'],
  ['building', { building: 'train_station', indoor: 'no' }, 'area'],
  [null, { 'building:part': 'yes' }, 'area'],
] as const)('%s is what %o is drawn as', (kind, tags, form) => {
  expect(kindOf(tags, form)).toBe(kind);
});
