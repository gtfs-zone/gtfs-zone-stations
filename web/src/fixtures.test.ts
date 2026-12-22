/**
 * The explorer reads the same fixture files as the Python tests, which check
 * them against schema/ (tests/test_contract.py).
 */

import { expect, test } from 'vitest';
import index from '../../fixtures/published/index.json';

const bundles = import.meta.glob<{ id: string }>(
  '../../fixtures/published/{gtfs,osm}/**/*.json',
  { eager: true, import: 'default' }
);

test('every index entry leads to its bundle', () => {
  expect(index.stations.length).toBe(Object.keys(bundles).length);
  for (const { id, path } of index.stations) {
    expect(bundles[`../../fixtures/published/${path}`].id).toBe(id);
  }
});
