/** Text from a feed is shown as text, and an unknown license is said so. */

import { expect, test } from 'vitest';
import index from '../../fixtures/published/index.json';
import type { StationEntry } from './station-catalog';
import { renderStation } from './station-details';

const entry = index.stations[0] as StationEntry;
const unknown = { urls: [], spdxIds: [], flags: {} };

test('markup in a feed stays text', () => {
  const name = '<img src=x onerror=alert(1)>';
  const license = { ...unknown, urls: ['javascript:alert(1)', name] };
  const html = renderStation({ ...entry, name, license }, 'x.json', '');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('href="javascript');
});

test('a station without a license says it is unknown', () => {
  const html = renderStation({ ...entry, license: unknown }, 'x.json', '');
  expect(html).toContain('Unknown: the source states no license.');
});
