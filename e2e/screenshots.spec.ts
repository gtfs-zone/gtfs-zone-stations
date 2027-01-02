/**
 * The explorer's stills, one test per shot, as Argos screenshots named
 * <project>/<slug>. The station is the pinned one in data/ (README.md), the
 * basemap web-common's fixture. The gtfs.zone homepage shows them by slug.
 */

import { expect, test } from '@playwright/test';
import {
  preparePage,
  screenshot,
} from 'gtfs-zone-web-common/testing/helpers.js';

const PARK_STREET = 'gtfs:f-c3a07c2cda:place-pktrm';

test('01 station-layers', async ({ page }, testInfo) => {
  await preparePage(page, testInfo);
  const hash = new URLSearchParams({ station: PARK_STREET, view: 'layers' });
  await page.goto(`/#${hash.toString()}`);
  // Hidden until the station's OSM shapes, which load last, are drawn.
  await expect(page.locator('#shapes-switch')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await screenshot(page, '01-station-layers', { fullPage: false });
});
