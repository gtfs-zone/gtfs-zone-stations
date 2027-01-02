/**
 * Playwright config for the screenshot specs in e2e/, on the web-common preset.
 *
 * Run with: pnpm e2e
 *   pnpm e2e --project dark   # one theme
 *
 * Argos uploads only on CI; locally the shots land under test-results/.
 */

import { playwrightPreset } from 'gtfs-zone-web-common/testing/playwright-preset.js';

// The build holds the dataset in e2e/data, and no published file is read.
process.env.STATIONS_DATA = 'e2e/data';

export default playwrightPreset({ port: 4176 });
