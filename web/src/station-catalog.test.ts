/**
 * The client reads what schema/ describes, by paths relative to the index, and
 * refuses a file of another version (docs/adr/0004).
 */

import { expect, test } from 'vitest';
import index from '../../fixtures/published/index.json';
import { StationCatalog } from './station-catalog';

const files = import.meta.glob<unknown>('../../fixtures/published/**/*.json', {
  eager: true,
  import: 'default',
});

const BASE = 'https://data.example/stations/';

const serve: typeof fetch = async (input) => {
  const path = String(input).replace(BASE, '../../fixtures/published/');
  return path in files
    ? Response.json(files[path])
    : new Response('', { status: 404 });
};

test('loads the index, then the bundle of every entry', async () => {
  const catalog = new StationCatalog(BASE.slice(0, -1), serve);
  const entries = await catalog.loadIndex();
  expect(entries).toEqual(index.stations);
  for (const entry of entries) {
    const bundle = await catalog.loadBundle(entry);
    expect(bundle.id).toBe(entry.id);
    expect(bundle.counts).toEqual(entry.counts);
  }
});

test('a missing file and another version are errors', async () => {
  const missing = new StationCatalog(`${BASE}none/`, serve);
  await expect(missing.loadIndex()).rejects.toThrow('HTTP 404');
  const newer = new StationCatalog(BASE, async () =>
    Response.json({ schemaVersion: 2, stations: [] })
  );
  await expect(newer.loadIndex()).rejects.toThrow('schemaVersion 2');
});

test('reads the list of shapes once, and only files that are there', async () => {
  const asked: string[] = [];
  const catalog = new StationCatalog(BASE, (input) => {
    asked.push(String(input).slice(BASE.length));
    return serve(input);
  });
  const found = [];
  for (const entry of index.stations) {
    const shapes = await catalog.loadShapes(entry);
    if (shapes) {
      expect(shapes.id).toBe(entry.id);
      expect(catalog.shapesUrl(entry)).toBe(`${BASE}osm-shapes/${entry.path}`);
      found.push(`osm-shapes/${entry.path}`);
    }
  }
  expect(found).toHaveLength(1);
  expect(asked).toEqual(['osm-shapes/index.json', ...found]);
});

test('a dataset without the list has no shapes; a failed list is read again', async () => {
  const [entry] = index.stations;
  const statuses = [503, 404, 200];
  const catalog = new StationCatalog(
    BASE,
    async () => new Response('', { status: statuses.shift() })
  );
  await expect(catalog.loadShapes(entry)).rejects.toThrow('HTTP 503');
  expect(await catalog.loadShapes(entry)).toBeNull();
  expect(await catalog.loadShapes(entry)).toBeNull();
  expect(statuses).toEqual([200]);
});
