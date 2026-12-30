/** What the fixture cells have around the fixture station "central", for tests. */

import type { OsmFeatures } from 'gtfs-zone-web-common/gtfs/station/osm-cells';
import west from '../../fixtures/published/osm-cells/europe/switzerland/371_2347.json';
import east from '../../fixtures/published/osm-cells/europe/switzerland/372_2347.json';

const features = [...west.features, ...east.features];

export const centralOsm = {
  ...west,
  features: [...new Map(features.map((each) => [each.id, each])).values()],
} as unknown as OsmFeatures;
