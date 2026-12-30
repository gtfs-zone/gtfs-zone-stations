/**
 * One dot stands for all stations of an agency, among them and in the colours
 * of its lines; and where the dots end the stations begin, so that every
 * station is on the map at any zoom (AGENTS.md, web/src/agencies.ts).
 */

import {
  createExpression,
  validateStyleMin,
  type LayerSpecification,
  type StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import type {
  StationEntry,
  StationLine,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { STOP_KIND } from 'gtfs-zone-web-common/gtfs/stop-markers';
import { expect, test } from 'vitest';
import index from '../../fixtures/published/index.json';
import { agencyFeatures, groupByAgency } from './agencies';
import {
  AGENCIES_CLICK_LAYER,
  AGENCIES_SOURCE,
  AGENCIES_UNTIL_ZOOM,
  agencyLayers,
  STATIONS_FROM_ZOOM,
} from './agency-layers';

const published = index.stations as StationEntry[];

function station(
  lon: number | null,
  lat: number | null,
  lines?: StationLine[],
  feedId: string | null = 'f'
): StationEntry {
  const id = `${feedId}:${lon}:${lat}`;
  return { ...published[0], id, feedId, feedName: feedId, lon, lat, lines };
}

const line = (type: string, color?: string): StationLine => ({
  label: `${type} ${color}`,
  type,
  color,
});

const agencyOf = (...stations: StationEntry[]) =>
  groupByAgency(stations).agencies[0];
const ringOf = (...stations: StationLine[][]) =>
  agencyOf(...stations.map((lines, i) => station(1 + i, 1, lines))).ring;

test('every station is in an agency or loose', () => {
  const stations = [
    station(1, 1, [], 'small'),
    station(2, 2, [], 'big'),
    station(3, 3, [], 'big'),
    station(4, 4, [], null),
    station(null, null),
    station(0, 0),
  ];
  const { agencies, loose } = groupByAgency(stations);
  expect(agencies.map(({ id, name }) => [id, name])).toEqual([
    ['big', 'big'],
    ['small', 'small'],
  ]);
  expect(loose).toEqual(stations.slice(3).map(({ id }) => id));
  const osm = published.filter(({ source }) => source === 'osm');
  expect(groupByAgency(published).loose).toEqual(
    expect.arrayContaining(osm.map(({ id }) => id))
  );
  expect(groupByAgency([])).toEqual({ agencies: [], loose: [] });
});

test('the dot is at a station, near most of them', () => {
  const { at, extent } = agencyOf(
    station(10, 50),
    station(10.1, 50.1),
    station(10.2, 50),
    station(30, 60)
  );
  expect(at).toEqual([10.1, 50.1]);
  expect(extent).toEqual([10, 50, 30, 60]);
});

test('an agency with one station is there', () => {
  expect(agencyOf(station(-71, 42))).toMatchObject({
    at: [-71, 42],
    extent: [-71, 42, -71, 42],
  });
});

test('an agency over the antimeridian does not go around the globe', () => {
  const { at, extent } = agencyOf(
    station(-179, -17),
    station(178, -18),
    station(179.5, -17)
  );
  expect(at).toEqual([179.5, -17]);
  expect(extent).toEqual([178, -18, 181, -17]);
});

test('the colours seen at most stations come first, four at most', () => {
  const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map((x) => x.repeat(6));
  const rail = [a, b, c, d, e].map((color) => line('2', color));
  expect(ringOf(rail.slice(0, 1), rail.slice(1), rail.slice(1))).toBe(
    [b, c, d, e].join('-')
  );
  // A line counts once at a station however many share its colour.
  expect(
    ringOf([line('1', a), line('0', a)], [line('2', b)], [line('2', b)])
  ).toBe(`${b}-${a}`);
});

test('buses give their colour only to an agency without coloured trains', () => {
  const buses = [line('3', 'FFC72C'), line('700', 'A5027D')];
  expect(ringOf(buses, buses, [line('1', 'da291c')])).toBe('DA291C');
  expect(ringOf(buses, buses.slice(1), [line('1')])).toBe('A5027D-FFC72C');
});

test('an agency without colours is neutral', () => {
  const agencies = [
    agencyOf(station(1, 1)),
    agencyOf(station(1, 1, [line('1'), line('3', 'red')])),
  ];
  for (const { properties } of agencyFeatures(agencies).features) {
    expect(properties).toEqual({
      stop_id: 'f',
      name: 'f',
      kind: STOP_KIND.station,
    });
  }
});

test.each(['light', 'dark'] as const)(
  'the layers are valid on %s',
  (ground) => {
    const { markers, labels } = agencyLayers(ground);
    const layers = [...markers, ...labels];
    expect(layers.map(({ id }) => id)).toEqual([
      'agencies-rim',
      'agencies-marker',
      'agencies-rings',
      AGENCIES_CLICK_LAYER,
      'agencies-names',
      'agencies-room',
    ]);
    const style: StyleSpecification = {
      version: 8,
      glyphs: 'https://example.org/{fontstack}/{range}.pbf',
      sources: {
        [AGENCIES_SOURCE]: { type: 'geojson', data: agencyFeatures([]) },
      },
      layers,
    };
    expect(validateStyleMin(style)).toEqual([]);
  }
);

test('the dots are there up to the stations, and gone soon after', () => {
  const seen = (layer: LayerSpecification, name: string, zoom: number) => {
    const value = (layer.paint as Record<string, unknown>)[name];
    const expression = createExpression(value, name);
    if (expression.result === 'error') {
      throw new Error(`${layer.id} ${name}`);
    }
    return expression.value.evaluate({ zoom });
  };
  const { markers, labels } = agencyLayers('light');
  const rings = markers.find(({ id }) => id === 'agencies-rings')!;
  const names = labels.find(({ id }) => id === 'agencies-names')!;
  for (const [layer, name] of [
    [rings, 'icon-opacity'],
    [names, 'text-opacity'],
  ] as const) {
    expect(layer).toMatchObject({ minzoom: 0, maxzoom: AGENCIES_UNTIL_ZOOM });
    expect(seen(layer, name, 0)).toBe(1);
    expect(seen(layer, name, STATIONS_FROM_ZOOM)).toBe(1);
    expect(seen(layer, name, AGENCIES_UNTIL_ZOOM)).toBe(0);
  }
});
