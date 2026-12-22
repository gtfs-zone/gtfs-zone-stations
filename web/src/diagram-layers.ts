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
  type StationLayout,
} from './diagram-layout';
import {
  around,
  arrowHead,
  f,
  hint,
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
  shorten,
  textWidth,
  type Palette,
  type Scene,
} from './diagram-svg';
import { t } from './i18n/messages';
import { levelName, modeName, stopName } from './labels';
import type { PageState } from './page-state';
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
  palette: Palette;
}

/** Above this many walkways only those of the focus are drawn. */
const WALKWAY_LIMIT = 250;
/** Above this many other pathways they are drawn thinner, without arrows. */
const CROWDED = 60;
const FIRST_TURN = -Math.PI / 6;
/** Height on screen of a metre that points away from the reader. */
const TILT = 0.5;
/** Room between two plates, in plate heights. */
const GAPS = [0.5, 0.6, 0.7, 0.8, 0.95, 1.1, 1.3];
/** How much further a focused level stands from the others. */
const OPENED = 1.8;
const MAX_SCALE = 9;
const MARGIN = 28;
const LABEL_COLUMN = 190;
const LABEL_SIZE = 11;
const PLATE_LABELS = 3;

interface Point {
  x: number;
  y: number;
}

function hullOf(nodes: PlacedNode[], margin: number): Point[] {
  // Around 0, 0 a degree is as long both ways, so metres survive the trip.
  const [lon, lat] = [111_320, 110_540];
  const ring = roundedHull(
    nodes.map(({ x, y }) => [x / lon, y / lat]),
    margin
  );
  return (ring ?? []).map(([x, y]) => ({ x: x * lon, y: y * lat }));
}

const pathOf = (points: Point[], dy = 0): string =>
  `M${points.map(({ x, y }) => `${f(x)} ${f(y + dy)}`).join('L')}Z`;

export function layersScene(
  graph: StationGraph,
  layout: StationLayout,
  state: PageState,
  options: LayersOptions
): Scene {
  const { rows, links } = layout;
  const { width, height, top, zoom, palette } = options;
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
    return { markup: '', focus: null, notes: [] };
  }

  const margin = Math.max(4, layout.extent * 0.05);
  const hulls = rows.map(({ nodes }) => hullOf(nodes, margin));

  const turned = (angle: number) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return ({ x, y }: Point): Point => ({
      x: x * cos - y * sin,
      y: -(x * sin + y * cos) * TILT,
    });
  };
  const flat = hulls.flat();
  // The reader starts at the side from which the station is widest.
  const angle = [0, 1]
    .map((turn) => FIRST_TURN + (turn * Math.PI) / 2)
    .map((angle) => ({ angle, w: around(flat.map(turned(angle)))!.w }))
    .reduce((a, b) => (b.w > a.w * 1.05 ? b : a)).angle;
  const turn = turned(angle + (options.turns * Math.PI) / 2);

  const wide = width >= 640;
  const left = MARGIN + (wide ? LABEL_COLUMN : 0);
  const room = {
    w: Math.max(80, width - left - MARGIN),
    h: Math.max(80, height - top - MARGIN),
  };
  const gaps = rows
    .slice(1)
    .map((_, i) => (i === focusRow || i + 1 === focusRow ? OPENED : 1));
  const corners = around(flat)!;
  const middle = {
    x: corners.x + corners.w / 2,
    y: corners.y + corners.h / 2,
  };
  const flatRows = hulls.map((hull) => hull.map(turn));
  const plateH = Math.max(...flatRows.map((hull) => around(hull)!.h));
  const stackWith = (share: number) => {
    const depth = [0];
    for (const each of gaps) {
      depth.push(depth.at(-1)! + each * share * plateH * options.gap);
    }
    const box = around(
      flatRows.flatMap((hull, row) =>
        hull.map(({ x, y }) => ({ x, y: y + depth[row] }))
      )
    )!;
    const scale = Math.min(room.w / box.w, room.h / box.h, MAX_SCALE);
    return { depth, box, scale };
  };
  // As far apart as costs the plates little of their size.
  const closest = stackWith(GAPS[0]);
  const { depth, box, scale } = GAPS.map(stackWith)
    .filter((stack) => stack.scale >= closest.scale * 0.85)
    .at(-1)!;
  const lefts = left + (room.w - box.w * scale) / 2;
  const tops = top + (room.h - box.h * scale) / 2;
  const project = (point: Point, row: number): Point => {
    const { x, y } = turn(point);
    return {
      x: lefts + (x - box.x) * scale,
      y: tops + (y - box.y + depth[row]) * scale,
    };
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
      `<g fill="none" opacity="${opacity}"${pathwayAttributes(link)}>${hint(modeName(mode))}` +
      `${casing}<path d="${d}" stroke="${color}" stroke-width="${line}"${modeDash(mode, line)} vector-effect="non-scaling-stroke"/>` +
      `<path d="${d}" stroke="#000" stroke-opacity="0" stroke-width="11" vector-effect="non-scaling-stroke"/>${arrow}</g>`
    );
  };

  const drawNode = (node: PlacedNode): string => {
    const shown = isLit(node);
    return pin(
      spots.get(node)!,
      hint(stopName(graph, node.stop)) +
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
  const nameRoom = new Room();
  const drawPlate = (row: number): string => {
    const outline = hulls[row].map((point) => project(point, row));
    const strong = row === focusRow;
    const faint = focusRow >= 0 ? !strong : Boolean(lit) && !litRows.has(row);
    const { levels, index } = rows[row];
    const [level] = levels;
    const thickness = 5;
    return (
      `<g${level ? ` data-level="${escapeHtml(level.level_id)}"` : ''} opacity="${faint ? 0.5 : 1}">` +
      hint(
        index === null ? t('level.none') : levels.map(levelName).join(', ')
      ) +
      `<path d="${pathOf(outline, thickness)}" fill="${palette.text}" fill-opacity="0.22"/>` +
      `<path d="${pathOf(outline)}" fill="${palette.surface}" fill-opacity="${strong ? 0.96 : 0.72}" stroke="${strong ? palette.accent : palette.text}" stroke-opacity="${strong ? 1 : 0.35}" stroke-width="${strong ? 2 : 1}" vector-effect="non-scaling-stroke"/></g>`
    );
  };

  const edges = hulls.map((hull, row) =>
    hull
      .map((point) => project(point, row))
      .reduce((a, b) => (b.x < a.x ? b : a))
  );
  // The same distance from every plate, so that the names keep their order.
  const drift =
    edges.reduce((sum, { y }, row) => sum + y - project(middle, row).y, 0) /
    edges.length;
  const nameRow = (row: number): void => {
    const edge = edges[row];
    const { levels, index } = rows[row];
    const lines: Array<{ id: string | null; text: string }> =
      index === null
        ? [{ id: null, text: t('level.none') }]
        : levels
            .slice(0, PLATE_LABELS)
            .map((level) => ({ id: level.level_id, text: levelName(level) }));
    if (levels.length > PLATE_LABELS) {
      lines.push({ id: null, text: `+${levels.length - PLATE_LABELS}` });
    }
    const size = 12;
    const step = 15;
    const x = 16;
    const h = lines.length * step;
    const from = project(middle, row).y + drift - h / 2;
    // Plates of a small station are closer together than their names.
    const place = nameRoom.claim(
      [0, 8, -8, 16, -16, 26, -26, 38, -38].map((dy) => ({
        x,
        y: from + dy,
        w: LABEL_COLUMN,
        h,
      }))
    ) ?? { x, y: from, w: LABEL_COLUMN, h };
    const longest = wide ? Math.floor(LABEL_COLUMN / (size * 0.54)) : 14;
    const texts = lines.map(({ id, text }, i) => {
      const chosen = state.type === 'level' && id === state.level_id;
      const faint = lit && !litRows.has(row);
      return (
        `<g${id === null ? '' : ` data-level="${escapeHtml(id)}" tabindex="0" role="button" aria-label="${escapeHtml(text)}"`}>${hint(text)}` +
        `<text y="${i * step + size - 1}" font-size="${size}" font-weight="${chosen ? 700 : 600}" fill="${chosen ? palette.accent : palette.text}" fill-opacity="${faint ? 0.45 : 0.9}" stroke="${palette.ground}" stroke-width="3" paint-order="stroke">${escapeHtml(shorten(text, longest))}</text></g>`
      );
    });
    names.push(pin({ x, y: place.y }, texts.join('')));
    const end =
      x +
      6 +
      Math.max(
        ...lines.map(({ text }) => textWidth(shorten(text, longest), size))
      );
    if (wide && end < edge.x - 8) {
      names.push(
        `<path d="M${f(end)} ${f(place.y + h / 2)}L${f(edge.x)} ${f(edge.y)}" stroke="${palette.text}" stroke-opacity="0.25" vector-effect="non-scaling-stroke"/>`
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
    plates.push(drawPlate(row));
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
          hint(modeName(link.mode)) + modeIcon(link.mode, iconSize),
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
  const labels = named.flatMap((node) => {
    const text = shorten(ownName(graph, node), node === focusNode ? 44 : 28);
    const [w, h] = [
      textWidth(text, LABEL_SIZE) / zoom,
      (LABEL_SIZE + 3) / zoom,
    ];
    const { x, y } = spots.get(node)!;
    const off = 10 / zoom;
    const places = [
      { x: x + off, y: y - h / 2, w, h },
      { x: x - off - w, y: y - h / 2, w, h },
      { x: x - w / 2, y: y - off - h, w, h },
      { x: x - w / 2, y: y + off, w, h },
    ].filter((place) => zoom > 1 || (place.x > 0 && place.x + w < width));
    const place = labelRoom.claim(places);
    return place
      ? pin(
          { x: place.x, y: place.y },
          `<text y="${LABEL_SIZE}" font-size="${LABEL_SIZE}" font-weight="${node === focusNode ? 700 : 500}" fill="${palette.text}" stroke="${palette.surface}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${escapeHtml(text)}</text>`
        )
      : [];
  });

  // Lies on the plates, so it is as long as north is on them.
  const north = turn({ x: 0, y: 1 });
  const tip = { x: north.x * 26, y: north.y * 26 };
  const compass = pin(
    { x: width - 44, y: height - 40 },
    hint(t('diagram.north')) +
      `<g opacity="0.55"><ellipse rx="26" ry="${26 * TILT}" fill="none" stroke="${palette.text}" stroke-opacity="0.4"/>` +
      `<path d="M${f(-tip.x)} ${f(-tip.y)}L${f(tip.x)} ${f(tip.y)}" stroke="${palette.text}" stroke-width="1.5"/>` +
      `<g transform="translate(${f(tip.x)} ${f(tip.y)}) rotate(${f((Math.atan2(tip.y, tip.x) * 180) / Math.PI)})">${arrowHead(palette.text)}</g>` +
      `<text x="${f(tip.x * 1.4)}" y="${f(tip.y * 1.4 + 4)}" text-anchor="middle" font-size="11" font-weight="700" fill="${palette.text}">${escapeHtml(t('diagram.northLetter'))}</text></g>`
  );

  const notes = [t('diagram.layersCaption')];
  if (hidden) {
    notes.push(t('diagram.walkwaysHidden', { count: hidden }));
  }
  return {
    markup: [
      compass,
      ...plates,
      drop,
      ...names,
      ...strongLast,
      ...iconMarks,
      ...litNodes,
      ...labels,
    ].join(''),
    focus: lit
      ? around(
          [...layout.nodes.values()]
            .filter(isLit)
            .map((node) => spots.get(node)!)
        )
      : null,
    notes,
  };
}
