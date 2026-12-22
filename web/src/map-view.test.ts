/** The map view survives the URL, and a bad one in a link is left out. */

import { expect, test } from 'vitest';
import { readView, viewParams } from './map-view';

const read = (map: string) => readView(new URLSearchParams({ map }));

test('a view survives the round trip', () => {
  const view = { zoom: 16.25, lat: -33.45, lon: -70.66667 };
  expect(readView(new URLSearchParams(viewParams(view)))).toEqual(view);
  expect(viewParams(null)).toEqual({});
});

test.each(['1/2', '5/91/0', '5/0/181', '25/0/0', '//', 'a/b/c'])(
  '%s is no view',
  (text) => {
    expect(read(text)).toBeNull();
  }
);
