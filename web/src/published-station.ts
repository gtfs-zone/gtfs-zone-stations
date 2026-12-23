/** A station of the dataset, with what web-common's rows and shapes leave out. */

import {
  buildGraph,
  type StationGraph,
} from 'gtfs-zone-web-common/gtfs/station/station-graph';
import {
  readShapes,
  type StationShapes,
} from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import type {
  OsmShapes,
  StationBundle,
  StationLicense,
} from './station-catalog';

export interface PublishedGraph extends StationGraph {
  bundle: StationBundle;
}

export interface PublishedShapes extends StationShapes {
  license: StationLicense;
}

/** The first stop of a bundle is the station itself. */
export function publishedGraph(bundle: StationBundle): PublishedGraph {
  const { stops, levels, pathways } = bundle;
  const graph = buildGraph({ station: stops[0], stops, levels, pathways });
  return { ...graph, bundle };
}

export const publishedShapes = ({
  features,
  license,
}: OsmShapes): PublishedShapes => ({ ...readShapes(features), license });
