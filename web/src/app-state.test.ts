/**
 * One state drives the page: links, Back and clicks all end in it, and the
 * hash always names what is showing.
 */

import { beforeEach, expect, test, vi } from 'vitest';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import { AppState } from './app-state';
import type { PageState } from './page-state';
import type { StationBundle, StationEntry } from './station-catalog';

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

beforeEach(() => {
  page = new FakeWindow();
  vi.stubGlobal('window', page);
  shown = [];
  missing = [];
});

const bundle = async () => deep as unknown as StationBundle;

function open(hash: string, load: () => Promise<StationBundle> = bundle) {
  page.open(hash);
  const app = new AppState(load, {
    onFocusChange: (state) => shown.push(state),
    onStateChange: () => {},
    onMissing: (id) => missing.push(id),
  });
  app.start(entries);
  return app;
}

const settled = () => new Promise((resolve) => setTimeout(resolve));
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
