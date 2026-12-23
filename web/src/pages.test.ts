/**
 * The panel shows the published rows: text from a feed stays text, a missing
 * value is left out, and every row can be focused.
 */

import { expect, test } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import shapesFile from '../../fixtures/published/osm-shapes/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import { stationPage, thingPage } from './pages';
import type { PageState } from './page-state';
import type { OsmShapes, StationBundle, StationEntry } from './station-catalog';
import { buildGraph } from './station-graph';
import { readShapes } from './station-shapes';

const entry = index.stations.find(({ id }) => id === deep.id) as StationEntry;
const bundle = deep as unknown as StationBundle;
const station = deep.id;
const href = (state: PageState) => `#${state.type}`;

/** The page's markup, with every row of its lists. */
function markup(page: ReturnType<typeof thingPage>): string {
  return (page?.sections ?? [])
    .flatMap(({ body, list }) => [
      body ?? '',
      ...((list?.items as unknown[]) ?? []).map((item, i) =>
        list!.row(item, i)
      ),
    ])
    .join('');
}

const focusOf = (state: PageState) =>
  `data-nav="${JSON.stringify(state).replace(/"/g, '&quot;')}"`;

const hostile = '<img src=x onerror=alert(1)>';
const unknown = { urls: [], spdxIds: [], flags: {} };

test('markup in a feed stays text', () => {
  const graph = buildGraph({
    ...bundle,
    stops: bundle.stops.map((stop) => ({
      ...stop,
      stop_name: hostile,
      stop_desc: hostile,
      platform_code: hostile,
      stop_url: 'javascript:alert(1)',
    })),
    levels: bundle.levels.map((level) => ({ ...level, level_name: hostile })),
    pathways: bundle.pathways.map((row) => ({
      ...row,
      pathway_mode: hostile,
      signposted_as: hostile,
    })),
  });
  const license = { ...unknown, urls: ['javascript:alert(1)', hostile] };
  const html = [
    stationPage({ ...entry, license }, 'x.json', graph, href),
    thingPage(graph, href, { type: 'node', station, stop_id: 'deep-hall' }),
    thingPage(graph, href, { type: 'pathway', station, pathway_id: 'deep-p1' }),
    thingPage(graph, href, { type: 'level', station, level_id: 'deep-0' }),
  ]
    .map(markup)
    .join('');
  expect(html).toContain('&lt;img');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('href="javascript');
});

test('a station without a license says it is unknown', () => {
  const page = stationPage(
    { ...entry, license: unknown },
    'x.json',
    null,
    href
  );
  expect(markup(page)).toContain('Unknown: the source states no license.');
});

test('a node row focuses its neighbour, and its buttons both rows of a pair', () => {
  const pathways = [
    {
      pathway_id: 'down',
      from_stop_id: 'deep-hall',
      to_stop_id: 'deep-red',
      pathway_mode: '2',
      stair_count: '-32',
      traversal_time: '30',
      length: '',
    },
    {
      pathway_id: 'up',
      from_stop_id: 'deep-red',
      to_stop_id: 'deep-hall',
      pathway_mode: '2',
      stair_count: '32',
      traversal_time: '45',
      length: '',
    },
  ];
  const graph = buildGraph({ ...bundle, pathways });
  const html = markup(
    thingPage(graph, href, { type: 'node', station, stop_id: 'deep-red' })
  );
  expect(html).toContain(
    focusOf({ type: 'node', station, stop_id: 'deep-hall' })
  );
  for (const pathway_id of ['down', 'up']) {
    expect(html).toContain(focusOf({ type: 'pathway', station, pathway_id }));
  }
  expect(html).toContain('out: 45 s · 32 steps up · in: 30 s · 32 steps down');
  expect(html).not.toContain(' m ·');
});

test('steps are up or down on the way the pathway is walked', () => {
  const row = {
    pathway_id: 'p',
    from_stop_id: 'deep-hall',
    to_stop_id: 'deep-red',
    pathway_mode: '2',
    stair_count: '-32',
  };
  const seenFrom = (stop_id: string, is_bidirectional: string) =>
    markup(
      thingPage(
        buildGraph({ ...bundle, pathways: [{ ...row, is_bidirectional }] }),
        href,
        { type: 'node', station, stop_id }
      )
    );
  expect(seenFrom('deep-hall', '1')).toContain('32 steps down');
  expect(seenFrom('deep-red', '1')).toContain('32 steps up');
  expect(seenFrom('deep-red', '0')).toContain('32 steps down');
});

test('a pathway shows its published values and leaves empty ones out', () => {
  const html = markup(
    thingPage(buildGraph(bundle), href, {
      type: 'pathway',
      station,
      pathway_id: 'deep-p4',
    })
  );
  expect(html).toContain('stair_count</code></dt>');
  expect(html).toContain('>-32<');
  expect(html).not.toContain('example_surface');
});

test('shapes come with their license, their credit and a download', () => {
  const read = readShapes(shapesFile as unknown as OsmShapes);
  const shapes = { ...read, url: 'osm-shapes/x.json' };
  const graph = buildGraph(bundle);
  const html = markup(stationPage(entry, 'x.json', graph, href, { shapes }));
  expect(html).toContain('href="osm-shapes/x.json"');
  expect(html).toContain(
    'href="https://opendatacommons.org/licenses/odbl/1-0/"'
  );
  expect(html).toContain('ODbL-1.0');
  expect(html).toContain('https://www.openstreetmap.org/copyright');
  const without = markup(stationPage(entry, 'x.json', graph, href));
  expect(without).not.toMatch(/ODbL|openstreetmap/i);
});
