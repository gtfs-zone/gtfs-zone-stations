/**
 * A link names one focus and opens it again; one that names something that
 * does not exist opens the nearest parent that does.
 */

import { expect, test } from 'vitest';
import central from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import type { StationBundle } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import type { StationShapes } from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import {
  focusIn,
  stateAbove,
  stateOf,
  pageStateCodec,
  resolveState,
  type PageState,
} from './page-state';
import { centralOsm } from './osm-fixture';
import { publishedGraph, publishedShapes } from './published-station';

const station = deep.id;
const graph = publishedGraph(deep as unknown as StationBundle);
const read = (hash: string) =>
  pageStateCodec.fromParams(new URLSearchParams(hash));

const awkward = 'gtfs:f-0000000001:Market/Süd 1.0&level=x#+%2F';

test.each<PageState>([
  { type: 'home' },
  { type: 'shape', station: awkward, shape_id: 'way/123' },
  { type: 'station', station: awkward },
  { type: 'node', station: awkward, stop_id: 'a&stop=b/ü' },
  { type: 'pathway', station: awkward, pathway_id: 'p+1' },
  { type: 'level', station: awkward, level_id: 'L 1/2' },
])('$type survives the round trip', (state) => {
  expect(read(pageStateCodec.toParams(state).toString())).toEqual(state);
});

test('a link without a type opens what its parameters name', () => {
  expect(read('station=S')).toEqual({ type: 'station', station: 'S' });
  expect(read('station=S&level=L')).toEqual({
    type: 'level',
    station: 'S',
    level_id: 'L',
  });
});

test.each(['', 'type=node&station=S', 'type=other&station=S', 'stop=a'])(
  '"%s" names nothing whole',
  (hash) => {
    expect(read(hash)).toEqual({ type: 'home' });
  }
);

const resolve = (state: PageState, loaded = true) =>
  resolveState(state, (id) => id === station, loaded ? graph : null);

test.each<PageState>([
  { type: 'home' },
  { type: 'station', station },
  { type: 'node', station, stop_id: 'deep-hall' },
  { type: 'pathway', station, pathway_id: 'deep-p1' },
  { type: 'level', station, level_id: 'deep-0' },
])('$type that exists stays', (state) => {
  expect(resolve(state)).toEqual({ state, missing: null });
});

test.each<PageState>([
  { type: 'node', station, stop_id: 'gone' },
  { type: 'pathway', station, pathway_id: 'gone' },
  { type: 'level', station, level_id: 'gone' },
])('$type that is gone falls back to its station', (state) => {
  expect(resolve(state)).toEqual({
    state: { type: 'station', station },
    missing: 'gone',
  });
  expect(resolve(state, false)).toEqual({ state, missing: null });
});

test('a shape is taken at its word until the shapes are known', () => {
  const read = publishedShapes(
    publishedGraph(central as unknown as StationBundle),
    centralOsm
  );
  const at = (shape_id: string, shapes?: StationShapes | null) =>
    resolveState(
      { type: 'shape', station, shape_id },
      () => true,
      graph,
      shapes
    );
  const kept = (shape_id: string) => ({
    state: { type: 'shape', station, shape_id },
    missing: null,
  });
  const fallen = (missing: string) => ({
    state: { type: 'station', station },
    missing,
  });
  expect(at('way/9')).toEqual(kept('way/9'));
  expect(at('relation/201', read)).toEqual(kept('relation/201'));
  expect(at('way/9', read)).toEqual(fallen('way/9'));
  expect(at('relation/201', null)).toEqual(fallen('relation/201'));
  // A building part is in the file and is not drawn.
  expect(at('way/102', read)).toEqual(fallen('way/102'));
});

test('anything in a station that is gone falls back to home', () => {
  expect(
    resolve({ type: 'node', station: 'gone', stop_id: 'deep-hall' })
  ).toEqual({ state: { type: 'home' }, missing: 'gone' });
});

test("the station's own row is the station, not a node in it", () => {
  expect(resolve({ type: 'node', station, stop_id: 'deep' })).toEqual({
    state: { type: 'station', station },
    missing: null,
  });
});

test('a click on empty space goes up one step, from anything', () => {
  const station = 'gtfs:f:S';
  const home: PageState = { type: 'home' };
  const whole: PageState = { type: 'station', station };
  expect(stateAbove({ type: 'node', station, stop_id: 'a' })).toEqual(whole);
  expect(stateAbove({ type: 'level', station, level_id: 'a' })).toEqual(whole);
  expect(stateAbove({ type: 'pathway', station, pathway_id: 'a' })).toEqual(
    whole
  );
  expect(stateAbove({ type: 'shape', station, shape_id: 'way/1' })).toEqual(
    whole
  );
  expect(stateAbove(whole)).toEqual(home);
  expect(stateAbove(home)).toEqual(home);
});

test('what is in focus in a station leads back to the same state', () => {
  const states: PageState[] = [
    { type: 'station', station },
    { type: 'node', station, stop_id: 'deep-hall' },
    { type: 'pathway', station, pathway_id: 'deep-p1' },
    { type: 'level', station, level_id: 'deep-0' },
    { type: 'shape', station, shape_id: 'way/1' },
  ];
  for (const state of states) {
    expect(stateOf(station, focusIn(state)!)).toEqual(state);
  }
  expect(focusIn({ type: 'home' })).toBeNull();
});
