/**
 * Which OSM shapes lie on which plate of the layers, and how they are drawn
 * there: a shape is on the plate whose `level_index` equals one of its OSM
 * levels, and on no other. Nothing is shifted or guessed. No DOM.
 */

import type { Point, StationLayout } from './diagram-layout';
import { f } from './diagram-svg';
import { CORRIDOR_DASH, MARK_PX, SHAPE_LOOKS } from './shape-look';
import {
  linesOf,
  type ShapeForm,
  type ShapeKind,
  type StationShape,
  type StationShapes,
} from './station-shapes';

/** All shapes of one look on one plate. */
interface PlatePath {
  kind: ShapeKind;
  form: ShapeForm;
  /** Path data in metres, y to the north. */
  d: string;
}

export interface Plate {
  paths: PlatePath[];
  /** What the plate grows to hold, in metres. */
  reached: Point[];
}

export interface PlateShapes {
  /** One for each row of the layout. */
  plates: Plate[];
  /** Kinds on any plate, in drawing order. */
  kinds: ShapeKind[];
  /** Shapes that are on no plate, by the reason. */
  withoutLevel: number;
  onOtherLevel: number;
  /** Whether a shape goes on past the edge of its plate. */
  overhangs: boolean;
}

/**
 * How far past the box around all nodes a plate grows for a shape: a share of
 * the station's extent, and at least so many metres.
 */
const REACH = 0.25;
const LEAST_REACH = 20;

/** Long enough to have caps in every renderer, too short to see. */
const DOT = 'h.01';

function pathOf(lines: Point[][], form: ShapeForm): string {
  return lines
    .map((line) => {
      const points = form === 'area' ? line.slice(0, -1) : line;
      const start = `M${points.map(({ x, y }) => `${f(x)} ${f(y)}`).join('L')}`;
      return start + { area: 'Z', line: '', point: DOT }[form];
    })
    .join('');
}

export function shapesOnPlates(
  { rows, nodes, extent, toMetres }: StationLayout,
  { shapes }: StationShapes
): PlateShapes {
  const placed = [...nodes.values()];
  const xs = placed.map(({ x }) => x);
  const ys = placed.map(({ y }) => y);
  const reach = Math.max(LEAST_REACH, extent * REACH);
  const [west, east] = [Math.min(...xs) - reach, Math.max(...xs) + reach];
  const [south, north] = [Math.min(...ys) - reach, Math.max(...ys) + reach];
  const isNear = ({ x, y }: Point) =>
    x >= west && x <= east && y >= south && y <= north;

  const groups = rows.map(() => new Map<string, PlatePath>());
  const plates: Plate[] = rows.map(() => ({ paths: [], reached: [] }));
  const result: PlateShapes = {
    plates,
    kinds: [],
    withoutLevel: 0,
    onOtherLevel: 0,
    overhangs: false,
  };
  if (!toMetres) {
    return result;
  }
  const kinds = new Set<ShapeKind>();
  const put = ({ kind, form, levels, geometry }: StationShape): boolean => {
    const on = rows.flatMap(({ index }, row) =>
      index !== null && levels.includes(index) ? [row] : []
    );
    if (!on.length) {
      return false;
    }
    kinds.add(kind);
    const lines = linesOf(geometry).map((line) =>
      line.map(([lon, lat]) => toMetres(lon, lat))
    );
    const d = pathOf(lines, form);
    const points = lines.flat();
    const near = points.filter(isNear);
    result.overhangs ||= near.length < points.length;
    for (const row of on) {
      const key = `${kind} ${form}`;
      const path = groups[row].get(key);
      if (path) {
        path.d += d;
      } else {
        groups[row].set(key, { kind, form, d });
      }
      for (const point of near) {
        plates[row].reached.push(point);
      }
    }
    return true;
  };
  for (const shape of shapes) {
    if (put(shape)) {
      continue;
    }
    if (shape.levels.length) {
      result.onOtherLevel++;
    } else {
      result.withoutLevel++;
    }
  }
  // Shapes come in drawing order, and the groups with them.
  plates.forEach((plate, row) => (plate.paths = [...groups[row].values()]));
  result.kinds = [...kinds];
  return result;
}

/** The hatch of stairs that are mapped as a surface; its unit is a metre. */
export function hatchPattern(id: string, tread: number): string {
  const { color } = SHAPE_LOOKS.stairs;
  return `<defs><pattern id="${id}" width="${tread * 2}" height="${tread * 2}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 ${tread / 2}H${tread * 2}" stroke="${color}" stroke-width="${tread}"/></pattern></defs>`;
}

export interface PlateLook {
  /** From metres to pixels, as the values of an SVG matrix. */
  matrix: number[];
  /** Pixels on the screen that a metre takes. */
  scale: number;
  hatch: string;
  /** Width of a stair's tread, in metres. */
  tread: number;
  surface: string;
}

/** Metres that a tread takes, wide enough to be seen at this scale. */
export const treadAt = (scale: number): number =>
  Math.round(Math.max(0.4, 1.3 / scale) * 100) / 100;

export function plateMarkup(
  { paths }: Plate,
  { matrix, scale, hatch, tread, surface }: PlateLook
): string {
  const fixed = 'vector-effect="non-scaling-stroke"';
  const drawn = paths.map(({ kind, form, d }) => {
    const { color, fill, line, width } = SHAPE_LOOKS[kind];
    const path = `<path d="${d}"`;
    if (form === 'point') {
      const mark = (size: number, paint: string) =>
        `${path} stroke="${paint}" stroke-width="${size}" stroke-linecap="square" ${fixed}/>`;
      const [outer, inner] =
        kind === 'entrance' ? [color, surface] : [surface, color];
      return mark(MARK_PX, outer) + mark(MARK_PX - 3, inner);
    }
    if (form === 'area') {
      const over =
        kind === 'stairs'
          ? `${path} fill="url(#${hatch})" fill-opacity="${line}"/>`
          : '';
      return `${path} fill="${color}" fill-opacity="${fill}" stroke="${color}" stroke-opacity="${line}" stroke-width="${width}" ${fixed}/>${over}`;
    }
    if (kind === 'stairs') {
      // In metres, so that the treads lie on the plate.
      return `${path} stroke="${color}" stroke-opacity="${line}" stroke-width="${f(Math.max(2.4, 4 / scale))}" stroke-dasharray="${tread} ${tread}"/>`;
    }
    const thick = kind === 'platform' ? 2 : 1;
    const dash =
      kind === 'corridor'
        ? ` stroke-dasharray="${CORRIDOR_DASH.join(' ')}"`
        : '';
    return `${path} stroke="${color}" stroke-opacity="${line}" stroke-width="${width * thick}"${dash} ${fixed}/>`;
  });
  return `<g fill="none" pointer-events="none" transform="matrix(${matrix.map((value) => Number(value.toFixed(4))).join(' ')})">${drawn.join('')}</g>`;
}
