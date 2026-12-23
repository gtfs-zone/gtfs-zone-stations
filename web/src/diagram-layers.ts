/**
 * The station as a stack of tilted plates, one per `level_index`: a string of
 * SVG for a pane of a given size. No DOM.
 */

import { roundedHull } from 'gtfs-zone-web-common/map/station-hull';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  WALKWAY,
  type LayoutLink,
  type PlacedNode,
  type Point,
  type StationLayout,
} from './diagram-layout';
import {
  around,
  arrowHead,
  f,
  isLandmark,
  isOneWay,
  locationType,
  modeColor,
  modeDash,
  modeIcon,
  nodeAttributes,
  nodeMark,
  ownName,
  pathwayAttributes,
  Room,
  textLines,
  tip,
  type Palette,
  type Rect,
  type Scene,
} from './diagram-svg';
import { shortenMiddle, widest, wrapText } from './diagram-text';
import { t } from './i18n/messages';
import { levelName } from './labels';
import type { PageState } from './page-state';
import {
  hatchPattern,
  plateMarkup,
  treadAt,
  type PlateShapes,
} from './plate-shapes';
import { spotlightOf } from './spotlight';
import type { StationGraph } from './station-graph';

export interface LayersOptions {
  width: number;
  height: number;
  /** Room at the top that the search box covers. */
  top: number;
  /** Quarter turns from the default. */
  turns: number;
  /** Times the default room between two plates. */
  gap: number;
  /** How far the reader is zoomed in: marks and text keep their size. */
  zoom: number;
  /** What OpenStreetMap has on the plates; null while it is not shown. */
  shapes: PlateShapes | null;
  palette: Palette;
}

/** Above this many walkways only those of the focus are drawn. */
const WALKWAY_LIMIT = 250;
/** Above this many other pathways they are drawn thinner, without arrows. */
const CROWDED = 60;
const FIRST_TURN = -Math.PI / 6;
/** Height on screen of a metre that points away from the reader. */
const TILT = 0.5;
/** Turns that are tried for the one that shows most, in radians. */
const TURNS = Array.from(
  { length: 12 },
  (_, i) => FIRST_TURN + (i * Math.PI) / 12
);
/** Room between two plates, as a share of what it takes to clear them. */
const GAPS = [0.4, 0.55, 0.7, 0.85, 1];
/** At least this much, in heights of the highest plate. */
const LEAST_GAP = 0.3;
/** How much further a focused level stands from the others. */
const OPENED = 1.35;
const MAX_SCALE = 14;
const MARGIN = 28;
const NARROW_MARGIN = 14;
const LABEL_COLUMN = 190;
/** Without a column a level's name is on the upper left of its plate. */
const NARROW_NAME = 190;
/** Room that the name of the highest plate takes there. */
const NAME_ABOVE = 22;
/** Lower than this the plates say nothing; the pane is panned instead. */
const LEAST_HEIGHT = 340;
const LABEL_SIZE = 11;
const LABEL_LINE = 13;
/** Widths that a name is wrapped to, the first that finds room. */
const NAME_WIDTHS = [175, 240, 120];
/** Letters that are left of a name without room. */
const SHORT_NAME = 26;

function hullOf(nodes: Point[], margin: number): Point[] {
  // Around 0, 0 a degree is as long both ways, so metres survive the trip.
  const [lon, lat] = [111_320, 110_540];
  const ring = roundedHull(
    nodes.map(({ x, y }) => [x / lon, y / lat]),
    margin
  );
  return (ring ?? []).map(([x, y]) => ({ x: x * lon, y: y * lat }));
}

const HATCH = 'osm-stairs';
/** Room between a shape and the edge of its plate, in metres. */
const SHAPE_RIM = 2;

const hullCache = new WeakMap<StationLayout | PlateShapes, Point[][]>();

/** Around the nodes of each row, and around its shapes where it has any. */
function hullsOf(
  layout: StationLayout,
  shapes: PlateShapes | null,
  rim: number
): Point[][] {
  const key = shapes ?? layout;
  let hulls = hullCache.get(key);
  if (!hulls) {
    hulls = layout.rows.map(({ nodes }, row) => {
      const hull = hullOf(nodes, rim);
      const reached = shapes?.plates[row].reached ?? [];
      return reached.length ? hullOf([...hull, ...reached], SHAPE_RIM) : hull;
    });
    hullCache.set(key, hulls);
  }
  return hulls;
}

/** Where a convex ring crosses the upright line at `x`; null beside it. */
function spanAt(ring: Point[], x: number): [low: number, high: number] | null {
  let [low, high] = [Infinity, -Infinity];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a.x !== b.x && x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x)) {
      const y = a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
      [low, high] = [Math.min(low, y), Math.max(high, y)];
    }
  });
  return high >= low ? [low, high] : null;
}

/** How far the lower plate has to go down to come out from under the upper. */
function clearance(upper: Point[], lower: Point[]): number {
  let most = 0;
  for (const { x } of [...upper, ...lower]) {
    const [over, under] = [spanAt(upper, x), spanAt(lower, x)];
    if (over && under) {
      most = Math.max(most, over[1] - under[0]);
    }
  }
  return most;
}

interface Stack {
  /** Of each plate, downwards. */
  depth: number[];
  box: Rect;
  scale: number;
  /** Share of the nodes that no higher plate covers. */
  visible: number;
}

/** Few nodes tell as much about what is covered as many. */
const SAMPLE = 30;

function visibleShare(plates: Point[][], spots: Point[][], depth: number[]) {
  let [seen, all] = [0, 0];
  spots.forEach((points, row) => {
    const step = Math.ceil(points.length / SAMPLE) || 1;
    for (let i = 0; i < points.length; i += step) {
      const { x, y } = points[i];
      const covered = plates.slice(0, row).some((plate, upper) => {
        const span = spanAt(plate, x);
        const at = y + depth[row] - depth[upper];
        return span && at > span[0] && at < span[1];
      });
      // Every plate counts the same, or the small ones would not matter.
      const weight = step / points.length;
      all += weight;
      seen += covered ? 0 : weight;
    }
  });
  return seen / all;
}

/** Large plates and uncovered ones pull apart; this weighs the two. */
const worthOf = ({ scale, visible }: Stack) => Math.sqrt(scale) * visible ** 2;

const pathOf = (points: Point[], dy = 0): string =>
  `M${points.map(({ x, y }) => `${f(x)} ${f(y + dy)}`).join('L')}Z`;

/** The view last chosen for a station, since each zoom draws again. */
const views = new WeakMap<
  StationLayout,
  { key: string; angle: number; share: number }
>();

/** What the drawing does with the shapes, and what it leaves out. */
function shapeNotes(layout: StationLayout, shapes: PlateShapes): string[] {
  const { kinds, withoutLevel, onOtherLevel, overhangs } = shapes;
  const notes: string[] = [];
  if (kinds.length) {
    notes.push(t('shapes.onPlates'));
    if ([...layout.nodes.values()].some(({ estimated }) => estimated)) {
      notes.push(t('shapes.estimated'));
    }
    if (overhangs) {
      notes.push(t('shapes.overhang'));
    }
  }
  if (withoutLevel) {
    notes.push(t('shapes.withoutLevel', { count: withoutLevel }));
  }
  if (onOtherLevel) {
    notes.push(t('shapes.onOtherLevel', { count: onOtherLevel }));
  }
  return notes;
}

export function layersScene(
  graph: StationGraph,
  layout: StationLayout,
  state: PageState,
  options: LayersOptions
): Scene {
  const { rows, links } = layout;
  const { width, height, zoom, shapes, palette } = options;
  const wide = width >= 640;
  const top = options.top + (wide ? 0 : NAME_ABOVE);
  const {
    node: focusId,
    pathway: focusPathway,
    lit,
  } = spotlightOf(graph, state);
  const focusNode = focusId ? (layout.nodes.get(focusId) ?? null) : null;
  const focusRow =
    state.type === 'level'
      ? rows.findIndex(({ levels }) =>
          levels.some(({ level_id }) => level_id === state.level_id)
        )
      : -1;
  if (!rows.length) {
    const bounds = { x: 0, y: 0, w: 1, h: 1 };
    return { markup: '', bounds, focus: null, anchor: null, notes: [] };
  }

  const rim = Math.max(4, layout.extent * 0.05);
  const hulls = hullsOf(layout, shapes, rim);

  const turned = (angle: number) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return ({ x, y }: Point): Point => ({
      x: x * cos - y * sin,
      y: -(x * sin + y * cos) * TILT,
    });
  };
  const column = wide ? LABEL_COLUMN : NARROW_NAME;
  const margin = wide ? MARGIN : NARROW_MARGIN;
  const left = margin + (wide ? column : 0);
  const room = {
    w: Math.max(80, width - left - margin),
    h: Math.max(LEAST_HEIGHT, height - top - MARGIN),
  };

  /** The plates seen from an angle, and how to stack them for a gap. */
  const seenFrom = (angle: number) => {
    const turn = turned(angle);
    const plates = hulls.map((hull) => hull.map(turn));
    const spots = rows.map(({ nodes }) => nodes.map(turn));
    const least =
      LEAST_GAP * Math.max(...plates.map((plate) => around(plate)!.h));
    const clear = plates.map((lower, row) =>
      plates.slice(0, row).map((upper) => clearance(upper, lower))
    );
    return (share: number, factor: number, focused: number): Stack => {
      const depth = [0];
      for (let row = 1; row < plates.length; row++) {
        const beside = row === focused || row - 1 === focused;
        const wanted = beside ? Math.max(1, share) : share;
        const open = (beside ? OPENED : 1) * factor;
        depth.push(
          Math.max(
            depth[row - 1] + least * open,
            ...clear[row].map(
              (needed, upper) =>
                depth[upper] +
                needed *
                  (upper === row - 1 || row === focused ? wanted : share) *
                  open
            )
          )
        );
      }
      const box = around(
        plates.flatMap((plate, row) =>
          plate.map(({ x, y }) => ({ x, y: y + depth[row] }))
        )
      )!;
      const scale = Math.min(room.w / box.w, room.h / box.h, MAX_SCALE);
      return { depth, box, scale, visible: visibleShare(plates, spots, depth) };
    };
  };
  const bestGap = (stack: ReturnType<typeof seenFrom>) =>
    GAPS.map((share) => ({
      share,
      worth: worthOf(stack(share, 1, -1)),
    })).reduce((a, b) => (b.worth > a.worth ? b : a));
  // Does not depend on the focus, so that a click turns nothing.
  const chooseView = () => {
    const first = TURNS.map((angle) => ({
      angle,
      worth: bestGap(seenFrom(angle)).worth,
    })).reduce((a, b) => (b.worth > a.worth * 1.03 ? b : a)).angle;
    const angle = first + (options.turns * Math.PI) / 2;
    return { angle, share: bestGap(seenFrom(angle)).share };
  };
  const paneKey = `${room.w} ${room.h} ${options.turns} ${Boolean(shapes)}`;
  let view = views.get(layout);
  if (view?.key !== paneKey) {
    view = { key: paneKey, ...chooseView() };
    views.set(layout, view);
  }
  const turn = turned(view.angle);
  const { depth, box, scale } = seenFrom(view.angle)(
    view.share,
    options.gap,
    focusRow
  );
  const lefts = left + (room.w - box.w * scale) / 2;
  const tops = top + (room.h - box.h * scale) / 2;
  const project = (point: Point, row: number): Point => {
    const { x, y } = turn(point);
    return {
      x: lefts + (x - box.x) * scale,
      y: tops + (y - box.y + depth[row]) * scale,
    };
  };

  const tread = treadAt(scale * zoom);
  const drawShapes = (row: number): string => {
    const plate = shapes?.plates[row];
    if (!plate?.paths.length) {
      return '';
    }
    const [at, east, north] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ].map((point) => project(point, row));
    const markup = plateMarkup(plate, {
      matrix: [
        east.x - at.x,
        east.y - at.y,
        north.x - at.x,
        north.y - at.y,
        at.x,
        at.y,
      ],
      scale: scale * zoom,
      hatch: HATCH,
      tread,
      surface: palette.surface,
    });
    return isFaint(row) ? `<g opacity="0.35">${markup}</g>` : markup;
  };

  const spots = new Map<PlacedNode, Point>();
  for (const node of layout.nodes.values()) {
    spots.set(node, project(node, node.row));
  }
  const isLit = (node: PlacedNode) => !lit || lit.nodes.has(node.id);
  const linkLit = ({ connection: { row } }: LayoutLink) =>
    !lit || lit.pathways.has(row.pathway_id);
  const litRows = new Set(
    lit
      ? [...lit.nodes].flatMap((id) => layout.nodes.get(id)?.row ?? [])
      : rows.keys()
  );

  const isFaint = (row: number) =>
    focusRow >= 0 ? row !== focusRow : Boolean(lit) && !litRows.has(row);

  const pin = (at: Point, content: string, attributes = '') =>
    `<g class="pin" data-x="${f(at.x)}" data-y="${f(at.y)}" transform="translate(${f(at.x)} ${f(at.y)}) scale(${Math.round(1000 / zoom) / 1000})"${attributes && ` ${attributes}`}>${content}</g>`;

  const walkways = links.filter(({ mode }) => mode === WALKWAY).length;
  const crossings = links.length - walkways;
  const tooMany = walkways > WALKWAY_LIMIT;
  let hidden = 0;

  const sides = new Map<string, number>();
  const icons: Array<{ link: LayoutLink; at: Point; lit: boolean }> = [];

  const drawLink = (link: LayoutLink): string => {
    const { mode, from, to, connection } = link;
    const shown = linkLit(link);
    const focused = connection.row.pathway_id === focusPathway;
    const walkway = mode === WALKWAY;
    if (walkway && tooMany && !(lit && state.type !== 'level' && shown)) {
      hidden++;
      return '';
    }
    const [a, b] = [spots.get(from)!, spots.get(to)!];
    // Stairs beside an escalator join the same two nodes.
    const pair = [from.id, to.id].sort().join('\n');
    const nth = sides.get(pair) ?? 0;
    sides.set(pair, nth + 1);
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const sign = from.id < to.id ? 1 : -1;
    const bend =
      sign * Math.ceil(nth / 2) * (nth % 2 ? 1 : -1) * Math.min(22, long / 3);
    const middle = {
      x: (a.x + b.x) / 2 - ((b.y - a.y) / long) * bend,
      y: (a.y + b.y) / 2 + ((b.x - a.x) / long) * bend,
    };
    const d = bend
      ? `M${f(a.x)} ${f(a.y)}Q${f(middle.x)} ${f(middle.y)} ${f(b.x)} ${f(b.y)}`
      : `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`;
    const strong = Boolean(lit) && shown && state.type !== 'level';
    const line = focused
      ? 5
      : walkway
        ? strong
          ? 2
          : 1.1
        : strong
          ? 3
          : crossings > CROWDED
            ? 1.6
            : 2.4;
    const opacity = !shown ? 0.1 : strong ? 1 : walkway ? 0.6 : 0.85;
    const color = modeColor(mode);
    const at = {
      x: (a.x + b.x) / 4 + middle.x / 2,
      y: (a.y + b.y) / 4 + middle.y / 2,
    };
    if (!walkway && shown) {
      icons.push({ link, at, lit: strong });
    }
    const arrow =
      shown && isOneWay(link) && (strong || links.length < CROWDED * 2)
        ? pin(
            { x: a.x + (b.x - a.x) * 0.72, y: a.y + (b.y - a.y) * 0.72 },
            `<g transform="rotate(${f((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)})">${arrowHead(color)}</g>`
          )
        : '';
    const casing =
      focused || strong
        ? `<path d="${d}" stroke="${palette.text}" stroke-width="${line + 2.5}" stroke-opacity="${focused ? 0.7 : 0.25}" vector-effect="non-scaling-stroke"/>`
        : '';
    return (
      `<g fill="none" opacity="${opacity}"${pathwayAttributes(link)}>` +
      `${casing}<path d="${d}" stroke="${color}" stroke-width="${line}"${modeDash(mode, line)} vector-effect="non-scaling-stroke"/>` +
      `<path d="${d}" stroke="#000" stroke-opacity="0" stroke-width="11" vector-effect="non-scaling-stroke"/>${arrow}</g>`
    );
  };

  const drawNode = (node: PlacedNode): string => {
    const shown = isLit(node);
    return pin(
      spots.get(node)!,
      `<circle r="11" fill="#000" fill-opacity="0"/>` +
        nodeMark(
          locationType(node),
          { estimated: node.estimated, focused: node === focusNode },
          palette
        ),
      `${nodeAttributes(graph, node)}${shown ? '' : ' opacity="0.35"'}`
    );
  };

  const plates: string[] = [];
  const names: string[] = [];
  const drawPlate = (row: number): string => {
    const outline = hulls[row].map((point) => project(point, row));
    const strong = row === focusRow;
    const faint = isFaint(row);
    const mapped = Boolean(shapes?.plates[row].paths.length);
    const { levels, index } = rows[row];
    const [level] = levels;
    const name =
      index === null
        ? [t('level.none')]
        : levels.map((each) => levelName(each));
    const thickness = 5;
    return (
      `<g${level ? ` data-level="${escapeHtml(level.level_id)}"` : ''} ${tip(...name)} opacity="${faint ? 0.5 : 1}">` +
      `<path d="${pathOf(outline, thickness)}" fill="${palette.text}" fill-opacity="${mapped ? 0.12 : 0.22}"/>` +
      `<path d="${pathOf(outline)}" fill="${palette.surface}" fill-opacity="${strong ? 0.96 : 0.72}" stroke="${strong ? palette.accent : palette.text}" stroke-opacity="${strong ? 1 : mapped ? 0.15 : 0.35}" stroke-width="${strong ? 2 : 1}" vector-effect="non-scaling-stroke"/></g>`
    );
  };

  const edges = hulls.map((hull, row) =>
    hull
      .map((point) => project(point, row))
      .reduce((a, b) => (b.x < a.x ? b : a))
  );
  const size = 12;
  const step = 15;
  const labelled = rows.map(({ levels, index }) =>
    (index === null
      ? [{ id: null, text: t('level.none') }]
      : levels.map((level) => ({ id: level.level_id, text: levelName(level) }))
    ).map((label) => ({
      ...label,
      lines: wrapText(label.text, column - 8, size * 1.08),
    }))
  );
  const nameH = labelled.map((each) =>
    each.reduce((sum, { lines }) => sum + lines.length * step + 3, 0)
  );
  // Beside their plates, in order, and pushed down and up again to have room.
  const nameY = edges.map(({ y }, row) =>
    wide
      ? y - nameH[row] / 2
      : Math.min(...hulls[row].map((point) => project(point, row).y)) -
        nameH[row] +
        6
  );
  for (let row = 1; row < nameY.length; row++) {
    nameY[row] = Math.max(nameY[row], nameY[row - 1] + nameH[row - 1] + 5);
  }
  let floor = height - 10;
  for (let row = nameY.length - 1; row >= 0; row--) {
    nameY[row] = Math.min(nameY[row], floor - nameH[row]);
    floor = nameY[row] - 5;
  }
  const lift = Math.max(0, options.top - nameY[0]);
  const nameX = 14;
  const nameRow = (row: number): void => {
    const edge = edges[row];
    const faint = lit && !litRows.has(row);
    let y = 0;
    const texts = labelled[row].map(({ id, text, lines }) => {
      const chosen = state.type === 'level' && id === state.level_id;
      const label = textLines(
        lines,
        0,
        y + size - 1,
        step,
        `font-size="${size}" font-weight="${chosen ? 700 : 600}" fill="${chosen ? palette.accent : palette.text}" fill-opacity="${faint ? 0.6 : 0.9}" stroke="${palette.ground}" stroke-width="3" paint-order="stroke"`
      );
      y += lines.length * step + 3;
      return `<g${id === null ? '' : ` data-level="${escapeHtml(id)}" tabindex="0" role="button" aria-label="${escapeHtml(text)}"`}>${label}</g>`;
    });
    const at = { x: nameX, y: nameY[row] + lift };
    names.push(pin(at, texts.join('')));
    const end =
      nameX +
      6 +
      Math.max(...labelled[row].map(({ lines }) => widest(lines, size)));
    if (wide && end < edge.x - 8) {
      names.push(
        `<path d="M${f(end)} ${f(at.y + nameH[row] / 2)}L${f(edge.x)} ${f(edge.y)}" stroke="${palette.text}" stroke-opacity="0.25" vector-effect="non-scaling-stroke"/>`
      );
    }
  };

  // From the bottom up, so that what is higher covers what is lower.
  const upper = (link: LayoutLink) => Math.min(link.from.row, link.to.row);
  const crosses = (link: LayoutLink) => link.from.row !== link.to.row;
  const strongLast: string[] = [];
  for (let row = rows.length - 1; row >= 0; row--) {
    for (const link of links) {
      if (crosses(link) && upper(link) === row) {
        const drawn = drawLink(link);
        (lit && linkLit(link) ? strongLast : plates).push(drawn);
      }
    }
    plates.push(drawPlate(row), drawShapes(row));
    for (const link of links) {
      if (!crosses(link) && link.from.row === row) {
        const drawn = drawLink(link);
        (lit && linkLit(link) ? strongLast : plates).push(drawn);
      }
    }
    for (const node of rows[row].nodes) {
      if (!lit || !isLit(node)) {
        plates.push(drawNode(node));
      }
    }
    nameRow(row);
  }

  let drop = '';
  if (focusNode && lit && focusNode.row > 0) {
    const from = spots.get(focusNode)!;
    const to = project(focusNode, 0);
    drop =
      `<path d="M${f(from.x)} ${f(from.y)}L${f(to.x)} ${f(to.y)}" stroke="${palette.accent}" stroke-width="1.3" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>` +
      `<ellipse cx="${f(to.x)}" cy="${f(to.y)}" rx="9" ry="4.5" fill="none" stroke="${palette.accent}" stroke-width="1.3" vector-effect="non-scaling-stroke"/>`;
  }

  const iconSize = crossings > CROWDED ? 13 : 16;
  const icon = (iconSize + 1) / zoom;
  const iconRoom = new Room();
  icons.sort((a, b) => Number(b.lit) - Number(a.lit));
  const iconMarks = icons.flatMap(({ link, at }) =>
    iconRoom.claim([
      { x: at.x - icon / 2, y: at.y - icon / 2, w: icon, h: icon },
    ])
      ? pin(
          at,
          modeIcon(link.mode, iconSize),
          `${pathwayAttributes(link)}${lit && !linkLit(link) ? ' opacity="0.2"' : ''}`
        )
      : []
  );

  const litNodes = lit
    ? [...layout.nodes.values()]
        .filter(isLit)
        .sort((a, b) => Number(a === focusNode) - Number(b === focusNode))
        .map(drawNode)
    : [];

  const named = [...layout.nodes.values()]
    .filter((node) =>
      !lit
        ? isLandmark(node)
        : isLit(node) && (state.type !== 'level' || isLandmark(node))
    )
    .sort((a, b) => rank(a) - rank(b));
  function rank(node: PlacedNode): number {
    return node === focusNode
      ? 0
      : locationType(node) === 0
        ? 1
        : isLandmark(node)
          ? 2
          : 3;
  }
  const labelRoom = new Room();
  for (const node of named) {
    const { x, y } = spots.get(node)!;
    labelRoom.take({
      x: x - 5 / zoom,
      y: y - 5 / zoom,
      w: 10 / zoom,
      h: 10 / zoom,
    });
  }
  labelRoom.take({ x: width - 76, y: height - 66, w: 64, h: 52 });
  nameY.forEach((y, row) =>
    labelRoom.take({ x: nameX, y: y + lift, w: column - 8, h: nameH[row] })
  );
  let unnamed = 0;
  /** Beside the marker, then further off, where a line leads back to it. */
  const placesFor = ({ x, y }: Point, w: number, h: number): Rect[] =>
    [10, 24, 44, 70, 110].flatMap((far) => {
      const off = far / zoom;
      const sides = [
        { x: x + off, y: y - h / 2, w, h },
        { x: x - off - w, y: y - h / 2, w, h },
        { x: x - w / 2, y: y - off - h, w, h },
        { x: x - w / 2, y: y + off, w, h },
        { x: x + off * 0.7, y: y - off * 0.7 - h, w, h },
        { x: x + off * 0.7, y: y + off * 0.7, w, h },
        { x: x - off * 0.7 - w, y: y - off * 0.7 - h, w, h },
        { x: x - off * 0.7 - w, y: y + off * 0.7, w, h },
      ];
      return sides;
    });
  const labels = named.map((node) => {
    const full = ownName(graph, node);
    const own = node === focusNode || (Boolean(lit) && state.type !== 'level');
    const wrapped = NAME_WIDTHS.map((w) => wrapText(full, w, LABEL_SIZE));
    // What the focus is about is complete or, without any room, not named.
    const tries = own
      ? wrapped
      : [...wrapped, [shortenMiddle(full, SHORT_NAME)]];
    const at = spots.get(node)!;
    for (const lines of tries) {
      const w = widest(lines, LABEL_SIZE) / zoom;
      const h = (lines.length * LABEL_LINE + 1) / zoom;
      const places = placesFor(at, w, h)
        .slice(0, own ? undefined : 8)
        .filter(
          (place) =>
            zoom > 1 ||
            (place.x > 0 &&
              place.x + w < Math.max(width, left + room.w + margin) &&
              place.y > options.top - 8 &&
              place.y + h < Math.max(height, top + room.h))
        );
      const place =
        labelRoom.claim(places.filter((each) => iconRoom.isFree(each))) ??
        labelRoom.claim(places);
      if (place) {
        const near = {
          x: Math.min(Math.max(at.x, place.x), place.x + w),
          y: Math.min(Math.max(at.y, place.y), place.y + h),
        };
        const leader =
          Math.hypot(near.x - at.x, near.y - at.y) * zoom > 18
            ? `<path d="M${f(at.x)} ${f(at.y)}L${f(near.x)} ${f(near.y)}" stroke="${palette.text}" stroke-opacity="0.5" vector-effect="non-scaling-stroke" pointer-events="none"/>`
            : '';
        return (
          leader +
          pin(
            { x: place.x, y: place.y },
            textLines(
              lines,
              0,
              LABEL_SIZE,
              LABEL_LINE,
              `font-size="${LABEL_SIZE}" font-weight="${node === focusNode ? 700 : 500}" fill="${palette.text}" stroke="${palette.surface}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke" pointer-events="none"`
            )
          )
        );
      }
    }
    unnamed++;
    return '';
  });

  // Lies on the plates, so it is as long as north is on them.
  const north = turn({ x: 0, y: 1 });
  const point = { x: north.x * 26, y: north.y * 26 };
  const compass = pin(
    { x: width - 44, y: height - 40 },
    `<g${tip(t('diagram.north'))} opacity="0.55"><ellipse rx="26" ry="${26 * TILT}" fill="none" stroke="${palette.text}" stroke-opacity="0.4"/>` +
      `<path d="M${f(-point.x)} ${f(-point.y)}L${f(point.x)} ${f(point.y)}" stroke="${palette.text}" stroke-width="1.5"/>` +
      `<g transform="translate(${f(point.x)} ${f(point.y)}) rotate(${f((Math.atan2(point.y, point.x) * 180) / Math.PI)})">${arrowHead(palette.text)}</g>` +
      `<text x="${f(point.x * 1.4)}" y="${f(point.y * 1.4 + 4)}" text-anchor="middle" font-size="11" font-weight="700" fill="${palette.text}">${escapeHtml(t('diagram.northLetter'))}</text></g>`
  );

  const notes = [t('diagram.layersCaption')];
  if (shapes) {
    notes.push(...shapeNotes(layout, shapes));
  }
  if (hidden) {
    notes.push(t('diagram.walkwaysHidden', { count: hidden }));
  }
  if (unnamed) {
    notes.push(t('diagram.unnamed', { count: unnamed }));
  }
  const litSpots = lit
    ? [...layout.nodes.values()].filter(isLit).map((node) => spots.get(node)!)
    : [];
  const anchor = focusNode && lit ? spots.get(focusNode)! : litSpots[0];
  const lowest = Math.max(
    tops + box.h * scale + 10,
    nameY.at(-1)! + lift + nameH.at(-1)!
  );
  const bounds = {
    x: 0,
    y: Math.min(top, tops),
    w: Math.max(width, left + room.w + margin),
    h: Math.max(height, lowest) - Math.min(top, tops),
  };
  return {
    markup: [
      shapes?.kinds.includes('stairs') ? hatchPattern(HATCH, tread) : '',
      compass,
      ...plates,
      drop,
      ...names,
      ...strongLast,
      ...iconMarks,
      ...litNodes,
      ...labels,
    ].join(''),
    bounds,
    focus: around(litSpots),
    anchor: anchor ? { ...anchor, w: 0, h: 0 } : null,
    notes,
  };
}
