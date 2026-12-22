/**
 * Dims what is not on one level of a station, in the features and layers of
 * web-common's `map/station-internals` and `map/stop-layer-style`.
 */

import type { ExpressionSpecification } from 'maplibre-gl';

const DIMMED = 0.1;

export type Opacity = number | ExpressionSpecification;

/** Adds the levels of its two ends to each pathway feature. */
export function addPathwayLevels(
  pathways: GeoJSON.FeatureCollection,
  levelOf: ReadonlyMap<string, string>
): GeoJSON.FeatureCollection {
  return {
    ...pathways,
    features: pathways.features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        from_level: levelOf.get(feature.properties?.from_stop_id) ?? '',
        to_level: levelOf.get(feature.properties?.to_stop_id) ?? '',
      },
    })),
  };
}

function dim(
  level: string | null,
  lit: ExpressionSpecification,
  full: number
): Opacity {
  return level === null
    ? full
    : (['case', lit, full, full * DIMMED] as ExpressionSpecification);
}

/** A pathway is on the level when either end is, so stairs stay lit. */
export function pathwayOpacity(level: string | null, full: number): Opacity {
  return dim(
    level,
    [
      'any',
      ['==', ['get', 'from_level'], level],
      ['==', ['get', 'to_level'], level],
    ] as ExpressionSpecification,
    full
  );
}

/** Reads `level_id` and `location_type`; the station itself is never dimmed. */
export function stopOpacity(level: string | null): Opacity {
  return dim(
    level,
    [
      'any',
      ['==', ['get', 'location_type'], 1],
      ['==', ['get', 'level_id'], level],
    ] as ExpressionSpecification,
    1
  );
}
