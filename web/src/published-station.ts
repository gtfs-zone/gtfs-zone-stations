/** A station of the dataset, with what web-common's rows and shapes leave out. */

import type { OsmFeatures } from 'gtfs-zone-web-common/gtfs/station/osm-cells';
import { shapesAtStation } from 'gtfs-zone-web-common/gtfs/station/osm-shapes';
import type { StationBundle } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import {
  buildGraph,
  type StationGraph,
} from 'gtfs-zone-web-common/gtfs/station/station-graph';
import type { StationShapes } from 'gtfs-zone-web-common/gtfs/station/station-shapes';

export interface PublishedGraph extends StationGraph {
  bundle: StationBundle;
}

export type PublishedShapes = StationShapes &
  Pick<OsmFeatures, 'license' | 'attribution'>;

/** The first stop of a bundle is the station itself. */
export function publishedGraph(bundle: StationBundle): PublishedGraph {
  const { stops, levels, pathways } = bundle;
  const graph = buildGraph({ station: stops[0], stops, levels, pathways });
  return { ...graph, bundle };
}

export const publishedShapes = (
  graph: StationGraph,
  { features, license, attribution }: OsmFeatures
): PublishedShapes => ({
  ...shapesAtStation(graph, features),
  license,
  attribution,
});

/** The shapes of a station as GeoJSON, with the tags as published. */
export const shapesFile = ({
  shapes,
  license,
  attribution,
}: PublishedShapes) => ({
  type: 'FeatureCollection',
  license,
  attribution,
  features: shapes.map(({ id, geometry, tags }) => ({
    type: 'Feature',
    id,
    geometry,
    properties: tags,
  })),
});
