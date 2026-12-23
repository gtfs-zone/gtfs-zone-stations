/** The map lights the focus and what it is directly joined to, nothing more. */

import { expect, test } from 'vitest';
import centralFile from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import shapesFile from '../../fixtures/published/osm-shapes/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import { focusedShape } from './page-state';
import type { OsmShapes, StationBundle } from './station-catalog';
import { buildGraph } from './station-graph';
import { spotlightOf } from './spotlight';
import { readShapes } from './station-shapes';

const station = deep.id;
const graph = buildGraph(deep as unknown as StationBundle);

test('a station dims nothing', () => {
  expect(spotlightOf(graph, { type: 'station', station })).toEqual({
    node: 'deep',
    pathway: null,
    shape: null,
    lit: null,
  });
});

test('a node lights its neighbours and the pathways to them', () => {
  expect(
    spotlightOf(graph, { type: 'node', station, stop_id: 'deep-hall' })
  ).toEqual({
    node: 'deep-hall',
    pathway: null,
    shape: null,
    lit: {
      nodes: new Set([
        'deep-hall',
        'deep-entrance',
        'deep-mezzanine',
        'deep-blue',
      ]),
      pathways: new Set(['deep-p1', 'deep-p2', 'deep-p6']),
    },
  });
});

test('a row that is not drawn lights the line of its pair', () => {
  const pathways = [
    { pathway_id: 'there', from_stop_id: 'deep-hall', to_stop_id: 'deep-red' },
    { pathway_id: 'back', from_stop_id: 'deep-red', to_stop_id: 'deep-hall' },
  ];
  const paired = buildGraph({
    ...(deep as unknown as StationBundle),
    pathways,
  });
  expect(
    spotlightOf(paired, { type: 'pathway', station, pathway_id: 'back' })
  ).toEqual({
    node: null,
    pathway: 'there',
    shape: null,
    lit: {
      nodes: new Set(['deep-hall', 'deep-red']),
      pathways: new Set(['there']),
    },
  });
});

test('a shape lights the nodes within it, and nothing before it is loaded', () => {
  const central = buildGraph(centralFile as unknown as StationBundle);
  const state = {
    type: 'shape',
    station: central.bundle.id,
    shape_id: 'relation/201',
  } as const;
  const shape = focusedShape(
    state,
    readShapes(shapesFile as unknown as OsmShapes)
  );
  expect(spotlightOf(central, state, shape)).toEqual({
    node: null,
    pathway: null,
    shape: 'relation/201',
    lit: { nodes: new Set(['central-1']), pathways: new Set() },
  });
  expect(spotlightOf(central, state).lit).toBeNull();
});

test('a level lights its nodes and every pathway with an end on it', () => {
  expect(
    spotlightOf(graph, { type: 'level', station, level_id: 'deep-1' }).lit
  ).toEqual({
    nodes: new Set(['deep-mezzanine', 'deep-passage']),
    pathways: new Set(['deep-p2', 'deep-p3', 'deep-p4', 'deep-p5']),
  });
});
