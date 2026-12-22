/** The map lights the focus and what it is directly joined to, nothing more. */

import { expect, test } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import type { StationBundle } from './station-catalog';
import { buildGraph } from './station-graph';
import { spotlightOf } from './spotlight';

const station = deep.id;
const graph = buildGraph(deep as unknown as StationBundle);

test('a station dims nothing', () => {
  expect(spotlightOf(graph, { type: 'station', station })).toEqual({
    node: 'deep',
    pathway: null,
    lit: null,
  });
});

test('a node lights its neighbours and the pathways to them', () => {
  expect(
    spotlightOf(graph, { type: 'node', station, stop_id: 'deep-hall' })
  ).toEqual({
    node: 'deep-hall',
    pathway: null,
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
    lit: {
      nodes: new Set(['deep-hall', 'deep-red']),
      pathways: new Set(['there']),
    },
  });
});

test('a level lights its nodes and every pathway with an end on it', () => {
  expect(
    spotlightOf(graph, { type: 'level', station, level_id: 'deep-1' }).lit
  ).toEqual({
    nodes: new Set(['deep-mezzanine', 'deep-passage']),
    pathways: new Set(['deep-p2', 'deep-p3', 'deep-p4', 'deep-p5']),
  });
});
