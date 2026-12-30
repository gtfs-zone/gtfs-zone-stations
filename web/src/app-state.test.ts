/**
 * One state drives the page: links, Back and clicks all end in it, and the
 * hash always names what is showing.
 */

import { beforeEach, expect, test, vi } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import central from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import { floorsOn } from 'gtfs-zone-web-common/gtfs/station/floor-match';
import type { OsmFeatures } from 'gtfs-zone-web-common/gtfs/station/osm-cells';
import type {
  StationBundle,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { AppState } from './app-state';
import { centralOsm } from './osm-fixture';
import type { PageState } from './page-state';

/** As much of a window as the page state manager uses. */
class FakeWindow extends EventTarget {
  entries = [''];
  at = 0;
  location = { hash: '', pathname: '/', search: '' };
  history = {
    state: null,
    pushState: (_state: unknown, _title: string, url: string) => {
      this.entries = [...this.entries.slice(0, ++this.at), url];
      this.location.hash = url.startsWith('#') ? url : '';
    },
    replaceState: (_state: unknown, _title: string, url: string) => {
      this.entries[this.at] = url;
      this.location.hash = url.startsWith('#') ? url : '';
    },
  };
  open(hash: string) {
    this.history.replaceState(null, '', hash);
  }
  go(steps: number) {
    this.at += steps;
    this.location.hash = this.entries[this.at].replace(/^\//, '');
    this.dispatchEvent(new Event('hashchange'));
  }
}

const station = deep.id;
const hall: PageState = { type: 'node', station, stop_id: 'deep-hall' };
const entries = new Map(
  (index.stations as StationEntry[]).map((entry) => [entry.id, entry])
);

let page: FakeWindow;
let shown: PageState[];
let missing: string[];
let missingFailed: boolean;
let shapesCame: number;

beforeEach(() => {
  page = new FakeWindow();
  vi.stubGlobal('window', page);
  shown = [];
  missing = [];
  shapesCame = 0;
});

const bundle = async () => deep as unknown as StationBundle;
/** The platforms of the two stations, central-1 and deep-red, are this far apart. */
const moveToDeep = (_: string, value: unknown) =>
  Array.isArray(value) && typeof value[0] === 'number'
    ? [value[0] - 0.006, value[1] - 0.003]
    : value;
const deepOsm: OsmFeatures = JSON.parse(JSON.stringify(centralOsm), moveToDeep);
const someShapes = async () => deepOsm;
const noShapes = async (): Promise<OsmFeatures> => ({
  ...deepOsm,
  features: [],
});
/** Around another station, in the same cell. */
const farShapes = async () => centralOsm;

function open(
  hash: string,
  load: () => Promise<StationBundle> = bundle,
  shapes: () => Promise<OsmFeatures> = noShapes
) {
  page.open(hash);
  const app = new AppState(
    { bundle: load, shapes },
    {
      onShapes: () => shapesCame++,
      onFocusChange: (state) => shown.push(state),
      onStateChange: () => {},
      onMissing: (id, _, failed) => {
        missing.push(id);
        missingFailed = failed;
      },
    }
  );
  app.start(entries);
  return app;
}

const settled = () => new Promise((resolve) => setTimeout(resolve));
const platform: PageState = {
  type: 'shape',
  station,
  shape_id: 'relation/201',
};
const linkTo = (params: Record<string, string>) =>
  `#${new URLSearchParams(params)}`;

test('a deep link opens its focus and keeps its view', async () => {
  const hash = linkTo({
    map: '17.00/46.94600/7.43400',
    type: 'node',
    station,
    stop: 'deep-hall',
  });
  const app = open(hash);
  expect(app.data(app.focus).status).toBe('loading');
  await settled();
  expect(app.graph(app.focus)).not.toBeNull();
  expect(app.focus).toEqual(hall);
  expect(app.cameraFollows).toBe(false);
  expect(page.location.hash).toBe(hash);
});

test('a link to a missing node opens the station, in the hash too', async () => {
  const app = open(linkTo({ type: 'node', station, stop: 'gone' }));
  await settled();
  expect(app.focus).toEqual({ type: 'station', station });
  expect(missing).toEqual(['gone']);
  expect(page.location.hash).toBe(linkTo({ type: 'station', station }));
  expect(page.entries).toHaveLength(1);
});

test('a link to a missing station opens home', () => {
  const app = open(linkTo({ type: 'station', station: 'gone' }));
  expect(app.focus).toEqual({ type: 'home' });
  expect(missing).toEqual(['gone']);
  expect(page.location.hash).toBe('');
});

test('Back returns to the focus before, and to where the map was', async () => {
  const app = open('');
  app.setFocus({ type: 'station', station });
  expect(app.cameraFollows).toBe(true);
  await settled();
  app.setView({ zoom: 17, lat: 46.946, lon: 7.434 });
  app.setFocus(hall);
  app.setView({ zoom: 18, lat: 46.947, lon: 7.434 });
  expect(page.entries).toHaveLength(3);

  page.go(-1);
  expect(app.focus).toEqual({ type: 'station', station });
  expect(app.cameraFollows).toBe(false);
  expect(page.location.hash).toContain('map=17.00');
  page.go(1);
  expect(app.focus).toEqual(hall);
  page.go(-2);
  expect(app.focus).toEqual({ type: 'home' });
});

test('a bundle that arrives late does not bring its station back', async () => {
  const app = open('');
  app.setFocus({ type: 'station', station });
  app.clearFocus();
  await settled();
  expect(app.focus).toEqual({ type: 'home' });
  expect(shown.at(-1)).toEqual({ type: 'home' });
});

test('a failed bundle keeps the focus, and a retry opens it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let fails = true;
  const app = open(
    linkTo({ type: 'node', station, stop: 'deep-hall' }),
    async () => {
      if (fails) {
        throw new Error('HTTP 503');
      }
      return deep as unknown as StationBundle;
    }
  );
  await settled();
  expect(app.data(app.focus)).toEqual({ status: 'failed', reason: 'HTTP 503' });
  expect(app.focus).toEqual(hall);
  fails = false;
  app.retry();
  await settled();
  expect(app.graph(app.focus)).not.toBeNull();
  expect(app.focus).toEqual(hall);
});

test('a link to a diagram opens it, and links to other things keep it', async () => {
  const hash = linkTo({
    map: '17.00/46.94600/7.43400',
    view: 'layers',
    type: 'node',
    station,
    stop: 'deep-hall',
  });
  const app = open(hash);
  await settled();
  expect(app.kind).toBe('layers');
  expect(app.focus).toEqual(hall);
  expect(page.location.hash).toBe(hash);
  expect(app.linkTo({ type: 'station', station })).toBe(
    linkTo({ view: 'layers', type: 'station', station })
  );
  expect(app.linkTo({ type: 'home' })).toBe('#');
});

test('the view is a step in the history, apart from the focus', async () => {
  const app = open('');
  app.setFocus({ type: 'station', station });
  await settled();
  app.setView({ zoom: 17, lat: 46.946, lon: 7.434 });
  expect(page.location.hash).not.toContain('view=');
  app.setKind('graph');
  expect(page.location.hash).toContain('view=graph');
  expect(page.location.hash).toContain('map=17.00');
  app.setView({ zoom: 18, lat: 46.946, lon: 7.434 });
  app.setFocus(hall);
  expect(app.kind).toBe('graph');
  expect(page.entries).toHaveLength(4);

  page.go(-2);
  expect(app.kind).toBe('map');
  expect(app.focus).toEqual({ type: 'station', station });
  page.go(1);
  expect(app.kind).toBe('graph');
  expect(app.focus).toEqual({ type: 'station', station });
});

test('home has the map, and Back from it returns to the diagram', async () => {
  const app = open(linkTo({ view: 'graph', type: 'station', station }));
  await settled();
  app.clearFocus();
  expect(app.kind).toBe('map');
  expect(page.location.hash).toBe('');
  app.setFocus({ type: 'station', station });
  expect(app.kind).toBe('map');
  page.go(-2);
  expect(app.kind).toBe('graph');
});

test('a diagram of a missing station leaves no view behind', () => {
  const app = open(linkTo({ view: 'graph', type: 'station', station: 'gone' }));
  expect(app.kind).toBe('map');
  expect(page.location.hash).toBe('');
});

test('shapes are asked for after the station is shown, and once', async () => {
  let arrive = (_: StationBundle) => {};
  const shapes = vi.fn(someShapes);
  const app = open(
    linkTo({ type: 'station', station }),
    () => new Promise((resolve) => (arrive = resolve)),
    shapes
  );
  await settled();
  expect(shapes).not.toHaveBeenCalled();
  arrive(deep as unknown as StationBundle);
  await settled();
  expect(app.shapes(app.focus)?.kinds).toContain('platform');
  expect(shapesCame).toBe(1);
  app.setFocus(hall);
  await settled();
  expect(shapes).toHaveBeenCalledTimes(1);
  expect(app.shapes(app.focus)).not.toBeNull();
  expect(app.shapes({ type: 'home' })).toBeNull();
});

test('a station without shapes, or whose shapes fail, is as it was', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const broken = async () => ({}) as OsmFeatures;
  const failing = async () => {
    throw new Error('HTTP 503');
  };
  for (const [shapes, warnings] of [
    [noShapes, 0],
    [farShapes, 0],
    [failing, 1],
    [broken, 2],
  ] as const) {
    const app = open(linkTo({ type: 'station', station }), bundle, shapes);
    await settled();
    expect(app.data(app.focus).status).toBe('loaded');
    expect(app.shapes(app.focus)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(warnings);
  }
  expect(shapesCame).toBe(0);
});

test('a link to a shape waits for the shapes, then shows it', async () => {
  let arrive = (_: OsmFeatures) => {};
  const hash = linkTo({ type: 'shape', station, shape: 'relation/201' });
  expect(hash).toContain('shape=relation%2F201');
  const app = open(
    hash,
    bundle,
    () => new Promise((resolve) => (arrive = resolve))
  );
  await settled();
  expect(app.focus).toEqual(platform);
  expect(app.shapes(app.focus)).toBeUndefined();
  const before = shown.length;
  arrive(deepOsm);
  await settled();
  expect(app.focus).toEqual(platform);
  expect(shown).toHaveLength(before + 1);
  expect(missing).toEqual([]);
  expect(page.location.hash).toBe(hash);
});

test('a shape that is not there opens the station', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const failing = async () => {
    throw new Error('HTTP 503');
  };
  for (const [shapes, shape, failed] of [
    [someShapes, 'way/9', false],
    [noShapes, 'relation/201', false],
    [failing, 'relation/201', true],
  ] as const) {
    missing = [];
    const app = open(linkTo({ type: 'shape', station, shape }), bundle, shapes);
    await settled();
    expect(app.focus).toEqual({ type: 'station', station });
    expect(missing).toEqual([shape]);
    expect(missingFailed).toBe(failed);
    expect(page.location.hash).toBe(linkTo({ type: 'station', station }));
    expect(page.entries).toHaveLength(1);
  }
});

test('hidden shapes are in the URL, shown ones are not', async () => {
  const app = open(
    linkTo({ view: 'layers', type: 'station', station }),
    bundle,
    someShapes
  );
  await settled();
  expect(app.shapesShown).toBe(true);
  app.setShapesShown(false);
  const hidden = { view: 'layers', shapes: 'off', type: 'station', station };
  expect(page.location.hash).toBe(linkTo(hidden));
  expect(page.entries).toHaveLength(1);
  app.setView({ zoom: 17, lat: 46.946, lon: 7.434 });
  app.setKind('map');
  app.setFocus(hall);
  expect(app.shapesShown).toBe(false);
  expect(app.linkTo({ type: 'station', station })).toContain('shapes=off');
  app.setShapesShown(true);
  expect(page.location.hash).not.toContain('shapes');
  page.go(-1);
  expect(app.shapesShown).toBe(false);

  const linked = open(linkTo({ shapes: 'off', type: 'station', station }));
  expect(linked.shapesShown).toBe(false);
  linked.clearFocus();
  expect(page.location.hash).toBe('');
});

test("the reader's floors are in the URL, and belong to their station", async () => {
  const app = open(
    linkTo({ view: 'layers', type: 'station', station }),
    bundle,
    someShapes
  );
  await settled();
  const auto = app.shapes(app.focus)!;
  const [floor] = auto.floors.keys();
  const guess = auto.floors.get(floor)!.to;
  const level = deep.levels
    .map(({ level_index }) => Number(level_index))
    .find((index) => index !== guess && !floorsOn(auto.floors, index).length)!;
  expect(level).toBeDefined();
  const text = `${floor}:${level}`;

  app.setFloor(level, floor);
  expect(page.location.hash).toBe(
    linkTo({ view: 'layers', floors: text, type: 'station', station })
  );
  const moved = app.shapes(app.focus)!;
  expect(moved.floors.get(floor)).toEqual({ to: level, chosen: true });
  const onFloor = moved.shapes.filter((each) => each.osmLevels.includes(floor));
  expect(onFloor.length).toBeGreaterThan(0);
  expect(onFloor.every((each) => each.levels.includes(level))).toBe(true);
  app.resetFloors();
  expect(page.location.hash).not.toContain('floors');
  // The drawings tell by the object whether anything changed.
  expect(app.shapes(app.focus)).toBe(auto);
  expect(page.entries).toHaveLength(1);

  app.setFloor(level, floor);
  app.setView({ zoom: 17, lat: 46.946, lon: 7.434 });
  app.setShapesShown(false);
  app.setKind('graph');
  app.setFocus(hall);
  const chosen = new Map([[floor, level]]);
  expect(app.floors).toEqual(chosen);
  expect(app.linkTo({ type: 'station', station })).toContain('floors=');
  const other: PageState = { type: 'station', station: central.id };
  expect(app.linkTo(other)).not.toContain('floors');
  app.setFocus(other);
  expect(app.floors.size).toBe(0);
  expect(page.location.hash).not.toContain('floors');
  page.go(-1);
  expect(app.focus).toEqual(hall);
  expect(app.floors).toEqual(chosen);

  app.clearFocus();
  expect(page.location.hash).not.toContain('floors');
  app.setFocus({ type: 'station', station });
  expect(app.floors.size).toBe(0);
});
