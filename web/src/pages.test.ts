/**
 * The panel shows the published rows: text from a feed stays text, a missing
 * value is left out, and every row can be focused.
 */

import { expect, test } from 'vitest';
import centralFile from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import { moveShapes } from 'gtfs-zone-web-common/gtfs/station/floor-match';
import type {
  StationBundle,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { centralOsm } from './osm-fixture';
import { ACTIONS, SHAPES_FILE, stationPage, thingPage } from './pages';
import type { PageState } from './page-state';
import {
  publishedGraph,
  publishedShapes,
  shapesFile,
} from './published-station';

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
  const graph = publishedGraph({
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
  const graph = publishedGraph({ ...bundle, pathways });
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

test('a way with a row per direction switches between them, a single one not', () => {
  const [one] = bundle.pathways;
  const row = { ...one, pathway_mode: '1', is_bidirectional: '0' };
  const there = { ...row, pathway_id: 'there' };
  const back = {
    ...row,
    pathway_id: 'back',
    from_stop_id: row.to_stop_id,
    to_stop_id: row.from_stop_id,
  };
  const html = (pathways: (typeof one)[]) =>
    markup(
      thingPage(publishedGraph({ ...bundle, pathways }), href, {
        type: 'pathway',
        station,
        pathway_id: 'there',
      })
    );
  const opens = (pathway_id: string) =>
    focusOf({ type: 'pathway', station, pathway_id });
  const both = html([there, back]);
  expect(both).toContain('Two-way, one row for each direction');
  expect(both).toContain(opens('back'));
  expect(both).not.toContain(opens('there'));
  expect(html([there])).toContain('One-way');
  expect(html([there])).not.toContain('aria-pressed');
  expect(html([{ ...there, is_bidirectional: '1' }])).toContain('Two-way');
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
        publishedGraph({ ...bundle, pathways: [{ ...row, is_bidirectional }] }),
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
    thingPage(publishedGraph(bundle), href, {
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
  const shapes = publishedShapes(central, mapped);
  const graph = publishedGraph(bundle);
  const html = markup(stationPage(entry, 'x.json', graph, href, { shapes }));
  expect(html).toContain(`data-arg="${SHAPES_FILE}"`);
  expect(html).toContain(
    'href="https://opendatacommons.org/licenses/odbl/1-0/"'
  );
  expect(html).toContain('ODbL-1.0');
  expect(html).toContain('https://www.openstreetmap.org/copyright');
  const without = markup(stationPage(entry, 'x.json', graph, href));
  expect(without).not.toMatch(/ODbL|openstreetmap/i);
  const file = shapesFile(shapes);
  expect(file.license.spdxIds).toEqual(['ODbL-1.0']);
  expect(file.attribution).toContain('OpenStreetMap');
  const ids = file.features.map(({ id }) => id);
  expect(ids.sort()).toEqual(shapes.shapes.map(({ id }) => id).sort());
  for (const { id, properties } of file.features) {
    expect(properties).toEqual(
      mapped.features.find((each) => each.id === id)?.properties
    );
  }
});

test('a station and its platforms list their lines, neutral without a color', () => {
  const graph = publishedGraph(centralFile as unknown as StationBundle);
  const { id } = graph.bundle;
  const own = index.stations.find((each) => each.id === id) as StationEntry;
  const pages = [
    stationPage(own, 'x.json', graph, href),
    thingPage(graph, href, { type: 'node', station: id, stop_id: 'central-1' }),
  ];
  for (const html of pages.map(markup)) {
    expect(html).toContain('style="background:#DA291C;color:#FFFFFF">R<');
    expect(html).toMatch(/ring-base-content\/20">X2</);
  }
  const lines = [{ label: hostile, type: '3' }];
  const listed = (entry: StationEntry) =>
    markup(stationPage(entry, 'x.json', publishedGraph(bundle), href));
  expect(listed({ ...own, lines })).toContain('&lt;img');
  expect(listed({ ...own, lines: [] })).toContain('no line that calls here');
  expect(listed({ ...own, lines: undefined })).not.toContain('no line');
});

const central = publishedGraph(centralFile as unknown as StationBundle);
const mapped = centralOsm;

test('a shape links the levels with its number and the nodes within it', () => {
  const page = thingPage(
    central,
    href,
    { type: 'shape', station: central.bundle.id, shape_id: 'relation/201' },
    publishedShapes(central, mapped)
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
  const shapes = publishedShapes(central, mapped);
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

test('a moved floor links its level, while OSM keeps its own number', () => {
  const station = central.bundle.id;
  const published = publishedShapes(central, mapped);
  const shape: PageState = { type: 'shape', station, shape_id: 'relation/201' };
  const { osmLevels } = published.shapes.find(
    ({ id }) => id === shape.shape_id
  )!;
  const [platforms, street] = ['central-platforms', 'central-street'].map(
    (level_id) => central.levels.get(level_id)!
  );
  const to = Number(street.level_index);
  const landing = (chosen: boolean) =>
    moveShapes(published, new Map([[osmLevels[0], { to, chosen }]]));
  const show = (state: PageState, chosen = false) =>
    markup(thingPage(central, href, state, landing(chosen)));
  const mark = `OSM ${osmLevels[0]}`;
  const moved = show(shape);
  expect(moved).toContain(`${mark} (guess)`);
  expect(show(shape, true)).toContain(`${mark} (by hand)`);
  expect(moved).toContain('central-street');
  expect(moved).not.toContain('central-platforms');
  // What a shape says of its levels is what the levels say of the shape.
  for (const { level_id } of [platforms, street]) {
    const level: PageState = { type: 'level', station, level_id };
    const html = show(level);
    expect(html.includes('title="relation/201"')).toBe(
      moved.includes(level_id)
    );
    expect(html.includes(`selected>${mark} (guess)`)).toBe(
      level_id === street.level_id
    );
  }
});

test('a platform that names a stop links the level of that stop, and says why', () => {
  const station = central.bundle.id;
  const id = 'relation/201';
  const page = (tags: Record<string, string>) => {
    const features = mapped.features
      .filter((each) => each.id === id)
      .map((each) => ({ ...each, properties: tags }));
    const shapes = publishedShapes(central, { ...mapped, features });
    const moved = moveShapes(shapes, new Map([[0, { to: 0, chosen: false }]]));
    return markup(
      thingPage(central, href, { type: 'shape', station, shape_id: id }, moved)
    );
  };
  const platform = { railway: 'platform', ref: 'central-1' };
  const unnumbered = page(platform);
  expect(unnumbered).toContain('central-platforms');
  expect(unnumbered).toContain(
    'The number is that of the stop that its ref names.'
  );
  expect(unnumbered).toContain('No level in OpenStreetMap');
  expect(unnumbered).toContain('title="central-1"');
  const numbered = page({ ...platform, level: '0' });
  expect(numbered).toContain('central-platforms');
  expect(numbered).not.toContain('central-street');
  expect(numbered).toContain('OSM level 0');
});

test('each level says which OSM floor is on it, and how that came', () => {
  const published = publishedShapes(central, mapped);
  const [first, second] = central.bundle.levels.map(({ level_index }) =>
    Number(level_index)
  );
  const list = (...landings: Array<[number, number | null, boolean]>) => {
    const floors = new Map(
      landings.map(([floor, to, chosen]) => [floor, { to, chosen }])
    );
    const shapes = moveShapes(published, floors);
    return markup(stationPage(entry, 'x', central, href, { shapes }));
  };
  const selected = (html: string) =>
    [...html.matchAll(/ selected>([^<]*)</g)].map(([, text]) => text);

  const same = list([first, first, false], [second, second, false]);
  expect(selected(same)).toContain(`OSM ${first}`);
  expect(selected(same)).toContain(`OSM ${second}`);
  expect(same).not.toContain('guess');
  expect(same).not.toContain(ACTIONS.floorsAuto);
  expect(same).not.toContain('On no level');

  const moved = list([7, first, false], [8, second, true], [9, null, true]);
  expect(selected(moved)).toContain('OSM 7 (guess)');
  expect(selected(moved)).toContain('OSM 8 (by hand)');
  expect(moved).toContain('On no level: OSM 9');
  expect(moved).toContain(ACTIONS.floorsAuto);

  const shared = list([7, first, false], [8, first, false]);
  expect(selected(shared)).toContain('OSM 7, 8 (guess)');
  expect(selected(shared)).toContain('No OSM floor');

  const without = markup(stationPage(entry, 'x', central, href));
  expect(without).not.toContain('<select');
});

test('the tags of a shape stay text', () => {
  const [feature] = mapped.features;
  const shapes = publishedShapes(central, {
    ...mapped,
    features: [
      {
        ...feature,
        id: `way/1${hostile}`,
        properties: { ...feature.properties, name: hostile, ref: hostile },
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
