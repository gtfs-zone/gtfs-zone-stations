/**
 * The map draws a station from the index and an open one from its bundle: both
 * must give the same marker, with the lines as published (ADR 0007) and a line
 * without a color neutral.
 */

import type {
  StationBundle,
  StationEntry,
  StationLine,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { STOP_KIND } from 'gtfs-zone-web-common/gtfs/stop-markers';
import { expect, test } from 'vitest';
import central from '../../fixtures/published/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json';
import deep from '../../fixtures/published/gtfs/f-0000000001/74611c1d6455b534323a21f8133a6f43.json';
import index from '../../fixtures/published/index.json';
import {
  linesAtStop,
  linesOfStation,
  stationFeatures,
  stationLook,
  stopFeatures,
} from './station-lines';

const stations = index.stations as StationEntry[];
const bundles = [central, deep] as unknown as StationBundle[];
const here = (): [number, number] => [0, 0];

const properties = ({ features }: ReturnType<typeof stationFeatures>) =>
  new Map(features.map((feature) => [feature.properties.stop_id, feature]));

const withLines = (lines?: StationLine[]): StationEntry => ({
  ...stations[0],
  lines,
});
const markerOf = (lines?: StationLine[]) =>
  stationFeatures([withLines(lines)]).features[0].properties;

test('a station looks the same from the index and from its bundle', () => {
  const all = properties(stationFeatures(stations));
  for (const bundle of bundles) {
    const fromIndex = all.get(bundle.id)!.properties;
    const [own] = stopFeatures(bundle, here).features;
    expect(own.properties).toEqual({
      ...fromIndex,
      stop_id: bundle.stops[0].stop_id,
    });
    expect(fromIndex.ring).toBeTruthy();
  }
});

test('the station has a ring in every drawing, what is inside it none', () => {
  const [bundle] = bundles;
  const [station, ...inside] = stopFeatures(bundle, here).features;
  expect(stationLook(bundle)).toEqual({
    ring: station.properties.ring!.split('-').map((color) => `#${color}`),
    badges: station.properties.badges,
  });
  for (const { properties } of inside) {
    expect(properties.kind).toBeGreaterThanOrEqual(STOP_KIND.platform);
    expect(properties).not.toHaveProperty('ring');
  }
});

test('a stop is listed with the lines that call there', () => {
  const [bundle] = bundles;
  const count = (stop_id: string) => linesAtStop(bundle, stop_id).length;
  expect(count('central-1')).toBe(bundle.stopRoutes!['central-1'].length);
  expect(count('nowhere')).toBe(0);
});

test('a stop without coordinates is marked, one without a place left out', () => {
  const [bundle] = bundles;
  const [station, first] = bundle.stops;
  const { features } = stopFeatures(
    { ...bundle, stops: [station, { ...first, stop_lat: '', stop_lon: '' }] },
    (id) => (id === first.stop_id ? [0, 0] : null)
  );
  expect(features.map((feature) => feature.properties)).toEqual([
    expect.objectContaining({ stop_id: first.stop_id, unlocated: true }),
  ]);
});

test('an entrance named as its station has no name on the map', () => {
  const [bundle] = bundles;
  const [station] = bundle.stops;
  const exit = (stop_id: string, stop_name: string) => ({
    stop_id,
    stop_name,
    location_type: '2',
    parent_station: station.stop_id,
  });
  const { features } = stopFeatures(
    {
      ...bundle,
      stops: [station, exit('a', station.stop_name!), exit('b', 'North')],
    },
    here
  );
  expect(features.map((feature) => feature.properties.name)).toEqual([
    station.stop_name,
    undefined,
    'North',
  ]);
});

test('no lines, and lines without a usable color, are neutral', () => {
  expect(markerOf()).not.toHaveProperty('ring');
  expect(markerOf([])).not.toHaveProperty('badges');
  const plain = markerOf([
    { label: '12', type: '900' },
    { label: 'X', type: '3', color: 'red' },
  ]);
  expect(plain).toMatchObject({ kind: STOP_KIND.station, badges: '12|X' });
  expect(plain).not.toHaveProperty('ring');
});

test('subway and suburban trains go before the others, buses last', () => {
  const line = (label: string, type: string, color?: string): StationLine => ({
    label,
    type,
    color,
  });
  const lines = [
    line('100', '700', 'A5027D'),
    line('M5', '900'),
    line('RE1', '100', 'E2001A'),
    line('S15', '109', 'DA6BA2'),
    line('S3', '109', '0066AD'),
    line('U5', '400', '7E5330'),
  ];
  expect(linesOfStation(withLines(lines))!.map(({ label }) => label)).toEqual([
    'U5',
    'M5',
    'S3',
    'S15',
    'RE1',
    '100',
  ]);
  expect(markerOf(lines).ring).toBe('7E5330-0066AD-DA6BA2-E2001A');
});

test('lines that look the same are listed once', () => {
  const line = { label: 'RB60', color: '66AA22', textColor: 'FFFFFF' };
  const lines = ['100', '106'].map((type) => ({ ...line, type }));
  expect(linesOfStation(withLines(lines))).toHaveLength(1);
  expect(linesOfStation(withLines())).toBeNull();
});
