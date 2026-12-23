/**
 * The panel shows the published rows: text from a feed stays text, a missing
 * value is left out, and every row can be focused.
 */

import { expect, test } from 'vitest';
import centralFile from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import shapesFile from '../../fixtures/published/osm-shapes/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import { stationPage, thingPage } from './pages';
import type { PageState } from './page-state';
import type { OsmShapes, StationBundle, StationEntry } from './station-catalog';
import { buildGraph } from './station-graph';
import { shiftShapes } from './floor-shift';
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

const central = buildGraph(centralFile as unknown as StationBundle);
const mapped = shapesFile as unknown as OsmShapes;

test('a shape links the levels with its number and the nodes within it', () => {
  const page = thingPage(
    central,
    href,
    { type: 'shape', station: central.bundle.id, shape_id: 'relation/201' },
    readShapes(mapped)
  );
  const html = markup(page);
  expect(page?.title).toBe('Platform 1');
  expect(html).toContain('central-platforms');
  expect(html).not.toContain('central-street');
  expect(html).toContain('title="central-1"');
  expect(html).not.toContain('title="central-2"');
  // Its edge is a line of its own, along the same corners.
  expect(html).toContain('title="way/105"');
  expect(html).toContain('href="https://www.openstreetmap.org/relation/201"');
  expect(html).toContain('ODbL-1.0');
  expect(html).toContain('That does not make them the same thing');
});

test('a station lists all its shapes, a level those with its number', () => {
  const station = central.bundle.id;
  const shapes = { ...readShapes(mapped), url: 'x.json' };
  const count = (html: string) => html.match(/title="(way|node|rel)/g)?.length;
  expect(
    count(markup(stationPage(entry, 'x.json', central, href, { shapes })))
  ).toBe(shapes.shapes.length);
  const level: PageState = {
    type: 'level',
    station,
    level_id: 'central-platforms',
  };
  // The room is there by its repeat_on.
  expect(count(markup(thingPage(central, href, level, shapes)))).toBe(4);
});

test('moved floors link other levels, while OSM keeps its own number', () => {
  const station = central.bundle.id;
  const published = readShapes(mapped);
  const shape: PageState = { type: 'shape', station, shape_id: 'relation/201' };
  const { osmLevels } = published.shapes.find(
    ({ id }) => id === shape.shape_id
  )!;
  const show = (state: PageState, by: number) =>
    markup(thingPage(central, href, state, shiftShapes(published, by)));
  const [platforms, street] = ['central-platforms', 'central-street'].map(
    (level_id) => central.levels.get(level_id)!
  );
  const by = Number(street.level_index) - Number(platforms.level_index);
  const moved = show(shape, by);
  expect(moved).toContain(`OSM level ${osmLevels[0]}`);
  expect(moved).toContain('central-street');
  expect(moved).not.toContain('central-platforms');
  expect(moved).toContain(`moved by ${by}`);
  expect(show(shape, 0)).not.toContain('moved by');
  // What a shape says of its levels is what the levels say of the shape.
  for (const { level_id } of [platforms, street]) {
    const level: PageState = { type: 'level', station, level_id };
    expect(show(level, by).includes('title="relation/201"')).toBe(
      moved.includes(level_id)
    );
  }
});

test('the tags of a shape stay text', () => {
  const [feature] = mapped.features;
  const shapes = readShapes({
    ...mapped,
    features: [
      {
        ...feature,
        id: `way/1${hostile}`,
        properties: { levels: [], tags: { name: hostile, ref: hostile } },
      },
    ],
  });
  const html = markup(
    thingPage(
      central,
      href,
      { type: 'shape', station: '', shape_id: `way/1${hostile}` },
      shapes
    )
  );
  expect(html).toContain('&lt;img');
  expect(html).not.toContain('<img');
});
