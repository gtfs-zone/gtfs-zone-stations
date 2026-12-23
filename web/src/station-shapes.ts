/**
 * What the OSM shapes at a station are drawn as (docs/adr/0006). Only the kind,
 * the floors and the outline go on to the drawings: tags are anyone's text.
 */

import type { OsmShape, OsmShapes, StationLicense } from './station-catalog';

/** The lowest first: what comes later is drawn over it. */
export const SHAPE_KINDS = [
  'building',
  'area',
  'corridor',
  'room',
  'platform',
  'wall',
  'stairs',
  'elevator',
  'entrance',
] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export type ShapeForm = 'area' | 'line' | 'point';

export interface StationShape {
  kind: ShapeKind;
  form: ShapeForm;
  /** Every floor it is on, in OSM's numbers; empty when OSM gives none. */
  levels: number[];
  /**
   * The levels of its first and its last point, for stairs that OSM says join
   * two and which way they rise.
   */
  ends?: [first: number, last: number];
  geometry: OsmShape['geometry'];
}

export interface StationShapes {
  /** The station's bundle id. */
  id: string;
  shapes: StationShape[];
  /** Those there are, in drawing order. */
  kinds: ShapeKind[];
  license: StationLicense;
}

const FORMS: Record<OsmShape['geometry']['type'], ShapeForm> = {
  Point: 'point',
  LineString: 'line',
  Polygon: 'area',
  MultiPolygon: 'area',
};

const PATHS = ['corridor', 'footway', 'path', 'pedestrian'];

type Tags = Record<string, string>;

const has = (tags: Tags, key: string) => (tags[key] ?? 'no') !== 'no';

/** Null for a building part, which only makes sense in 3D. */
export function kindOf(tags: Tags, form: ShapeForm): ShapeKind | null {
  const { highway = '', indoor, railway, public_transport } = tags;
  if (highway === 'elevator') {
    return 'elevator';
  }
  if (form === 'point') {
    return 'entrance';
  }
  if (highway === 'steps' || has(tags, 'stairs') || has(tags, 'conveying')) {
    return 'stairs';
  }
  if (
    railway === 'platform' ||
    railway === 'platform_edge' ||
    public_transport === 'platform'
  ) {
    return 'platform';
  }
  if (indoor === 'wall') {
    return 'wall';
  }
  if (indoor === 'corridor' || PATHS.includes(highway)) {
    return 'corridor';
  }
  if (has(tags, 'indoor')) {
    return indoor === 'area' || indoor === 'level' ? 'area' : 'room';
  }
  return has(tags, 'building') ? 'building' : null;
}

/**
 * OSM's `incline` counts along the way: `up`, `down`, or a slope that is
 * negative when it goes down. The order in `level` says nothing about it.
 */
export function endsOf(
  { incline = '' }: Tags,
  levels: readonly number[],
  form: ShapeForm
): StationShape['ends'] {
  const slope =
    { up: 1, down: -1 }[incline] ??
    Number(/^([+-]?\d+(?:\.\d+)?) ?[%\u00b0]?$/.exec(incline)?.[1] ?? 0);
  if (form !== 'line' || levels.length !== 2 || !slope) {
    return undefined;
  }
  const [low, high] = [Math.min(...levels), Math.max(...levels)];
  return slope > 0 ? [low, high] : [high, low];
}

export function readShapes({ id, license, features }: OsmShapes) {
  const shapes = features.flatMap(
    ({ geometry, properties }): StationShape[] => {
      const { tags, levels, repeatOn = [] } = properties;
      const form = FORMS[geometry.type];
      const kind = kindOf(tags, form);
      // Stairs that are repeated on other floors are more than one flight.
      const ends =
        kind === 'stairs' && !repeatOn.length
          ? endsOf(tags, levels, form)
          : undefined;
      return kind
        ? [
            {
              kind,
              form,
              levels: [...new Set([...levels, ...repeatOn])],
              ...(ends && { ends }),
              geometry,
            },
          ]
        : [];
    }
  );
  shapes.sort((a, b) => rankOf(a.kind) - rankOf(b.kind));
  const kinds = [...new Set(shapes.map(({ kind }) => kind))];
  return { id, shapes, kinds, license } satisfies StationShapes;
}

const rankOf = (kind: ShapeKind) => SHAPE_KINDS.indexOf(kind);

/** The lines of a shape: rings, one line, or one point. */
export function linesOf({ type, coordinates }: OsmShape['geometry']) {
  switch (type) {
    case 'Point':
      return [[coordinates]];
    case 'LineString':
      return [coordinates];
    case 'Polygon':
      return coordinates;
    case 'MultiPolygon':
      return coordinates.flat();
  }
}
