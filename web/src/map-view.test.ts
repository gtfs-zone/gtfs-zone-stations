/** The map view survives the URL, and a bad one in a link is left out. */

import { expect, test } from 'vitest';
import {
  readFloors,
  readKind,
  readShapesShown,
  readView,
  viewParams,
  VIEW_KINDS,
} from './map-view';

const read = (map: string) => readView(new URLSearchParams({ map }));

test('a view survives the round trip', () => {
  const view = { zoom: 16.25, lat: -33.45, lon: -70.66667 };
  expect(readView(new URLSearchParams(viewParams(view)))).toEqual(view);
  expect(viewParams(null)).toEqual({});
});

test('3D is in the view as bearing and pitch, also when both are 0', () => {
  for (const tilt of [
    { bearing: -17.5, pitch: 50 },
    { bearing: 0, pitch: 0 },
  ]) {
    const view = { zoom: 16.25, lat: -33.45, lon: -70.66667, tilt };
    const params = new URLSearchParams(viewParams(view));
    expect(params.get('map')).toBe(
      `16.25/-33.45000/-70.66667/${tilt.bearing}/${tilt.pitch}`
    );
    expect(readView(params)).toEqual(view);
  }
  const tilt = { bearing: -0.01, pitch: 50 };
  expect(viewParams({ zoom: 1, lat: 0, lon: 0, tilt }).map).toMatch('/0/50');
});

test.each([
  '1/2',
  '5/91/0',
  '5/0/181',
  '25/0/0',
  '//',
  'a/b/c',
  '5/0/0/10',
  '5/0/0/181/0',
  '5/0/0/0/61',
  '5/0/0//',
])('%s is no view', (text) => {
  expect(read(text)).toBeNull();
});

test('the kind of view survives the round trip, the map without a parameter', () => {
  for (const kind of VIEW_KINDS) {
    const params = new URLSearchParams(viewParams(null, kind));
    expect(readKind(params)).toBe(kind);
    expect(params.has('view')).toBe(kind !== 'map');
  }
  expect(readKind(new URLSearchParams('view=globe'))).toBe('map');
});

test('shapes are a parameter only while they are hidden', () => {
  for (const shown of [true, false]) {
    const params = new URLSearchParams(viewParams(null, 'layers', shown));
    expect(readShapesShown(params)).toBe(shown);
    expect(params.get('shapes')).toBe(shown ? null : 'off');
  }
});

test('moved floors are a parameter, also when they are moved by 0', () => {
  for (const floors of [null, 0, 1, -3, 99]) {
    const params = new URLSearchParams(viewParams(null, 'map', true, floors));
    expect(readFloors(params)).toBe(floors);
    expect(params.get('floors')).toBe(floors === null ? null : String(floors));
  }
  expect(readFloors(new URLSearchParams('floors=-0'))).toBe(0);
  for (const bad of ['', '1.5', 'up', '1e1', ' 1', '100', '--1']) {
    expect(readFloors(new URLSearchParams({ floors: bad }))).toBeNull();
  }
});
