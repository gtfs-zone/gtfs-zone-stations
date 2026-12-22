/**
 * The station as a graph: a band per `level_index`, a box per group of nodes
 * that walkways join, and the links between boxes. Positions carry no
 * distance. A string of SVG, no DOM.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  WALKWAY,
  type GroupLink,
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
  type Rect,
  type Scene,
} from './diagram-svg';
import { t } from './i18n/messages';
import { levelName, modeName, stopName } from './labels';
import type { PageState } from './page-state';
import { spotlightOf } from './spotlight';
import type { StationGraph } from './station-graph';

export interface GraphOptions {
  width: number;
  height: number;
  top: number;
  palette: Palette;
}

const TEXT = 11;
const CHIP_H = 22;
const TITLE_H = 24;
const PAD = 8;
const CHIP_GAP = 6;
const DOT = 13;
/** Widest an open box gets. */
const OPEN_W = 560;
/** More neighbours than this in one box are dots without a name. */
const MAX_CHIPS = 18;
const MAX_DOTS = 60;
const BOX_GAP = 26;
const LINE_GAP = 46;
const BAND_PAD = 24;
const BAND_GAP = 26;
const BAND_LABEL = 160;
const MARGIN = 16;
const MAX_SCALE = 1.25;
const LINE_WIDTHS = [420, 640, 860, 1100, 1400, 1800, 2400, 3200];

interface Chip extends Rect {
  node: PlacedNode;
  text: string;
}

interface Box extends Rect {
  group: number;
  title: string;
  chips: Chip[];
  dots: Array<{ node: PlacedNode; x: number; y: number }>;
}

const middleOf = ({ x, y, w, h }: Rect) => ({ x: x + w / 2, y: y + h / 2 });

function chipOf(graph: StationGraph, node: PlacedNode, length: number): Chip {
  const text = shorten(ownName(graph, node), length);
  return { node, text, x: 0, y: 0, w: textWidth(text, TEXT) + 30, h: CHIP_H };
}

/** Sizes a box around the nodes it shows, from its own top left corner. */
function makeBox(
  graph: StationGraph,
  layout: StationLayout,
  group: number,
  chosen: PlacedNode[],
  second: PlacedNode[],
  focus: PlacedNode | null
): Box {
  const { nodes, lead } = layout.groups[group];
  const name = shorten(ownName(graph, lead), 26);
  const box = { group, title: name, chips: [], dots: [], x: 0, y: 0 };
  if (nodes.length === 1) {
    const chip = chipOf(graph, lead, 26);
    chip.x = chip.y = 4;
    return { ...box, chips: [chip], w: chip.w + 8, h: CHIP_H + 8 };
  }
  const titleW =
    textWidth(name, TEXT + 1) * 1.08 +
    32 +
    textWidth(String(nodes.length), TEXT) +
    24;
  const named = chosen.slice(0, MAX_CHIPS);
  const chips = named.map((node) => chipOf(graph, node, 26));
  const dotted = [...chosen.slice(MAX_CHIPS), ...second].slice(0, MAX_DOTS);
  let [x, y, w] = [PAD, TITLE_H + 4, titleW];
  const total = chips.reduce((sum, chip) => sum + chip.w + CHIP_GAP, 0);
  const limit = Math.max(
    titleW,
    Math.min(OPEN_W, Math.max(450, Math.sqrt(total * 130)))
  );
  chips.forEach((chip, i) => {
    // The focus has a line of its own, so that its links fan out from it.
    const alone = i > 0 && named[0] === focus && i === 1;
    if (x > PAD && (alone || x + chip.w > limit)) {
      [x, y] = [PAD, y + CHIP_H + (alone ? 26 : CHIP_GAP)];
    }
    [chip.x, chip.y] = [x, y];
    x += chip.w + CHIP_GAP;
    w = Math.max(w, x - CHIP_GAP + PAD);
  });
  let h = chips.length ? y + CHIP_H + PAD : TITLE_H + 8;
  const perLine = Math.max(1, Math.floor((w - 2 * PAD) / DOT));
  const dots = dotted.map((node, i) => ({
    node,
    x: PAD + (i % perLine) * DOT + DOT / 2,
    y: h + Math.floor(i / perLine) * DOT + DOT / 2,
  }));
  if (dots.length) {
    h = dots.at(-1)!.y + DOT / 2 + PAD;
  }
  if (focus && chips[0]?.node === focus) {
    chips[0].x = (w - chips[0].w) / 2;
  }
  return { ...box, chips, dots, w, h };
}

interface Placed {
  boxes: Map<number, Box>;
  bands: Rect[];
  lineOf: Map<number, number>;
  w: number;
  h: number;
}

/** Breaks each row into lines of boxes no wider than `limit`. */
function placeBoxes(
  layout: StationLayout,
  sizes: readonly Box[],
  limit: number,
  labelW: number
): Placed {
  const lines = layout.rows.map(({ groups }) => {
    const row: Box[][] = [[]];
    let used = 0;
    for (const group of groups) {
      const box = { ...sizes[group] };
      if (used && used + box.w > limit) {
        row.push([]);
        used = 0;
      }
      row.at(-1)!.push(box);
      used += box.w + BOX_GAP;
    }
    return row;
  });
  const widthOf = (line: Box[]) =>
    line.reduce((sum, { w }) => sum + w + BOX_GAP, -BOX_GAP);
  const inner = Math.max(...lines.flat().map(widthOf));
  const w = labelW + inner + 2 * BAND_PAD;
  const placed: Placed = {
    boxes: new Map(),
    bands: [],
    lineOf: new Map(),
    w,
    h: 0,
  };
  let y = 0;
  let count = 0;
  for (const row of lines) {
    const start = y;
    y += BAND_PAD;
    for (const line of row) {
      const tallest = Math.max(...line.map(({ h }) => h));
      let x = labelW + BAND_PAD + (inner - widthOf(line)) / 2;
      for (const box of line) {
        [box.x, box.y] = [x, y + (tallest - box.h) / 2];
        x += box.w + BOX_GAP;
        placed.boxes.set(box.group, box);
        placed.lineOf.set(box.group, count);
      }
      y += tallest + LINE_GAP;
      count++;
    }
    y += BAND_PAD - LINE_GAP;
    placed.bands.push({ x: 0, y: start, w, h: y - start });
    y += BAND_GAP;
  }
  placed.h = y - BAND_GAP;
  return placed;
}

interface Curve {
  d: string;
  at: (share: number) => { x: number; y: number };
  /** Direction at the middle, in degrees. */
  angle: number;
}

function curveOf(points: Array<[number, number]>): Curve {
  const [p0, p1, p2, p3] = points;
  const at = (s: number) => {
    const r = 1 - s;
    const [a, b, c, d] = [r * r * r, 3 * r * r * s, 3 * r * s * s, s * s * s];
    return {
      x: a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      y: a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    };
  };
  const [before, after] = [at(0.72), at(0.78)];
  return {
    d: `M${points.map(([x, y], i) => `${i === 1 ? 'C' : ''}${f(x)} ${f(y)}`).join(' ')}`,
    at,
    angle: (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI,
  };
}

const clamp = (value: number, low: number, high: number) =>
  low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));

/** From one rectangle to another: down, or around when they share a line. */
function connect(a: Rect, b: Rect, sameLine: boolean, shift = 0): Curve {
  const [ma, mb] = [middleOf(a), middleOf(b)];
  if (sameLine) {
    const [l, r] = ma.x < mb.x ? [a, b] : [b, a];
    const space = r.x - (l.x + l.w);
    const swap = l !== a;
    let points: Array<[number, number]>;
    if (space <= BOX_GAP * 1.5) {
      const y = middleOf(l).y + shift;
      const y2 = middleOf(r).y + shift;
      const [x1, x2] = [l.x + l.w, r.x];
      points = [
        [x1, y],
        [x1 + space / 3, y],
        [x2 - space / 3, y2],
        [x2, y2],
      ];
    } else {
      const drop = 26 + Math.min(40, space / 12) + shift;
      const [x1, x2] = [l.x + l.w * 0.65, r.x + r.w * 0.35];
      const low = Math.max(l.y + l.h, r.y + r.h) + drop;
      points = [
        [x1, l.y + l.h],
        [x1 + 12, low],
        [x2 - 12, low],
        [x2, r.y + r.h],
      ];
    }
    return curveOf(swap ? points.reverse() : points);
  }
  const down = ma.y < mb.y;
  const x1 = clamp(mb.x + shift, a.x + 14, a.x + a.w - 14);
  const x2 = clamp(ma.x + shift, b.x + 14, b.x + b.w - 14);
  const y1 = down ? a.y + a.h : a.y;
  const y2 = down ? b.y : b.y + b.h;
  const bend = (y2 - y1) * 0.45;
  return curveOf([
    [x1, y1],
    [x1, y1 + bend],
    [x2, y2 - bend],
    [x2, y2],
  ]);
}

export function graphScene(
  graph: StationGraph,
  layout: StationLayout,
  state: PageState,
  { width, height, top, palette }: GraphOptions
): Scene {
  const { rows, groups, nodes, links } = layout;
  if (!rows.length) {
    return { markup: '', focus: null, notes: [] };
  }
  const {
    node: focusId,
    pathway: focusPathway,
    lit,
  } = spotlightOf(graph, state);
  const focusNode = focusId ? (nodes.get(focusId) ?? null) : null;
  // A level lights whole boxes; a node or a pathway opens them.
  const opens = Boolean(lit) && state.type !== 'level';

  const first = new Set<PlacedNode>();
  if (lit && opens) {
    for (const id of lit.nodes) {
      const node = nodes.get(id);
      if (node) {
        first.add(node);
      }
    }
  }
  const second = new Set<PlacedNode>();
  const secondLinks: LayoutLink[] = [];
  if (opens) {
    for (const link of links) {
      const { from, to } = link;
      const [near, far] = first.has(from) ? [from, to] : [to, from];
      if (first.has(near) && !first.has(far)) {
        second.add(far);
        secondLinks.push(link);
      }
    }
  }
  const ranked = [...first].sort(
    (a, b) =>
      Number(b === focusNode) - Number(a === focusNode) ||
      Number(isLandmark(b)) - Number(isLandmark(a))
  );
  const sizes = groups.map((_, group) =>
    makeBox(
      graph,
      layout,
      group,
      ranked.filter((node) => node.group === group),
      [...second].filter((node) => node.group === group),
      focusNode
    )
  );

  const wide = width >= 640;
  const labelW = wide ? BAND_LABEL : 0;
  const room = {
    w: width - 2 * MARGIN,
    h: Math.max(80, height - top - MARGIN),
  };
  const fitOf = ({ w, h }: Placed) =>
    Math.min(room.w / w, room.h / h, MAX_SCALE);
  const placed = LINE_WIDTHS.map((limit) =>
    placeBoxes(layout, sizes, limit, labelW)
  ).reduce((best, next) => (fitOf(next) > fitOf(best) * 1.02 ? next : best));
  const scale = fitOf(placed);
  const { boxes, bands, lineOf } = placed;

  const litGroups = new Set(
    lit
      ? [...lit.nodes].flatMap((id) => nodes.get(id)?.group ?? [])
      : groups.keys()
  );
  const nearGroups = new Set([...second].map(({ group }) => group));

  const bandMarks = bands.map((band, row) => {
    const { levels, index } = rows[row];
    const chosen =
      state.type === 'level' &&
      levels.some(({ level_id }) => level_id === state.level_id);
    const names =
      index === null
        ? [{ id: '', text: t('level.none') }]
        : levels.map((level) => ({
            id: level.level_id,
            text: levelName(level),
          }));
    const shown = names.slice(0, Math.max(1, Math.floor((band.h - 8) / 15)));
    const from = wide
      ? band.y + band.h / 2 - (shown.length * 15) / 2
      : band.y + 2;
    const texts = shown.map(({ id, text }, i) => {
      const active = state.type === 'level' && id === state.level_id;
      return (
        `<g${id && ` data-level="${escapeHtml(id)}" tabindex="0" role="button" aria-label="${escapeHtml(text)}"`}>${hint(text)}` +
        `<text x="${band.x + 12}" y="${f(from + i * 15 + 11)}" font-size="12" font-weight="${active ? 700 : 600}" fill="${active ? palette.accent : palette.text}" fill-opacity="0.85">${escapeHtml(shorten(text, wide ? 22 : 40))}</text></g>`
      );
    });
    const target = levels[0]
      ? ` data-level="${escapeHtml(levels[0].level_id)}"`
      : '';
    return (
      `<rect${target} x="${f(band.x)}" y="${f(band.y)}" width="${f(band.w)}" height="${f(band.h)}" rx="10" fill="${palette.surface}" fill-opacity="${chosen ? 0.95 : 0.55}" stroke="${chosen ? palette.accent : palette.text}" stroke-opacity="${chosen ? 0.9 : 0.1}" stroke-width="${chosen ? 2 : 1}"/>` +
      texts.join('')
    );
  });

  // Where an icon may not go; boxes first.
  const iconRoom = new Room();
  boxes.forEach((box) => iconRoom.take(box));
  const icons: string[] = [];
  const placeIcons = (
    curve: Curve,
    counts: Array<{ link: LayoutLink; count: number }>
  ) => {
    const w = counts.reduce(
      (sum, { count }) =>
        sum + 18 + (count > 1 ? textWidth(String(count), 10) + 4 : 0),
      0
    );
    const places = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].map((share) => {
      const { x, y } = curve.at(share);
      return { x: x - w / 2, y: y - 9, w, h: 18 };
    });
    const place = iconRoom.claim(places) ?? places[0];
    let x = place.x;
    for (const { link, count } of counts) {
      const number =
        count > 1
          ? `<text x="${f(x + 19)}" y="${f(place.y + 13)}" font-size="10" font-weight="700" fill="${palette.text}" stroke="${palette.surface}" stroke-width="3" paint-order="stroke">${count}</text>`
          : '';
      icons.push(
        `<g${pathwayAttributes(link)}>${hint(`${modeName(link.mode)}: ${count}`)}<g transform="translate(${f(x + 9)} ${f(place.y + 9)})">${modeIcon(link.mode, 17)}</g>${number}</g>`
      );
      x += 18 + (count > 1 ? textWidth(String(count), 10) + 4 : 0);
    }
  };

  const drawGroupLink = ({ a, b, links: joined }: GroupLink): string => {
    const counts = new Map<string, { link: LayoutLink; count: number }>();
    for (const link of joined) {
      const seen = counts.get(link.mode);
      if (seen) {
        seen.count++;
      } else {
        counts.set(link.mode, { link, count: 1 });
      }
    }
    const modes = [...counts.values()].sort((x, y) => y.count - x.count);
    const [{ link }] = modes;
    // What passes a row by keeps to the side of what ends in it.
    const passes = Math.abs(groups[a].row - groups[b].row) - 1;
    const curve = connect(
      boxes.get(a)!,
      boxes.get(b)!,
      lineOf.get(a) === lineOf.get(b),
      passes > 0 ? 22 * passes * ((a + b) % 2 ? 1 : -1) : 0
    );
    const shown = lit
      ? !opens &&
        joined.some(({ connection: { row } }) =>
          lit.pathways.has(row.pathway_id)
        )
      : true;
    if (shown) {
      placeIcons(curve, modes);
    }
    const size = 1.8 + Math.min(3, Math.log2(joined.length) / 1.5);
    const forward = joined.every((l) => isOneWay(l) && l.from.group === a);
    const back = joined.every((l) => isOneWay(l) && l.to.group === a);
    const at = curve.at(back ? 0.25 : 0.75);
    const arrow =
      shown && (forward || back)
        ? `<g transform="translate(${f(at.x)} ${f(at.y)}) rotate(${f(curve.angle + (back ? 180 : 0))})">${arrowHead(modeColor(link.mode))}</g>`
        : '';
    return (
      `<g fill="none" opacity="${shown ? 0.95 : 0.22}"${pathwayAttributes(link)}>` +
      `<path d="${curve.d}" stroke="${modeColor(link.mode)}" stroke-width="${f(size)}"${modeDash(link.mode, size)}/>` +
      `<path d="${curve.d}" stroke="#000" stroke-opacity="0" stroke-width="12"/>${arrow}</g>`
    );
  };

  const spots = new Map<PlacedNode, Rect>();
  boxes.forEach((box) => {
    for (const chip of box.chips) {
      spots.set(chip.node, {
        x: box.x + chip.x,
        y: box.y + chip.y,
        w: chip.w,
        h: chip.h,
      });
    }
    for (const { node, x, y } of box.dots) {
      spots.set(node, { x: box.x + x - 4, y: box.y + y - 4, w: 8, h: 8 });
    }
  });

  const insideLinks: string[] = [];
  const outsideLinks: string[] = [];
  const drawOwn = (link: LayoutLink, strong: boolean, nth: number) => {
    const { from, to, mode, connection } = link;
    const [a, b] = [spots.get(from), spots.get(to)];
    if (!a || !b) {
      return;
    }
    const focused = connection.row.pathway_id === focusPathway;
    const inside = from.group === to.group;
    const sameLine = inside
      ? Math.abs(a.y - b.y) < CHIP_H
      : lineOf.get(from.group) === lineOf.get(to.group);
    const shift = nth * 9;
    const curve = connect(a, b, sameLine, strong ? shift : 0);
    const plain = mode === WALKWAY;
    const size = focused ? 4.5 : strong ? (plain ? 1.8 : 3) : 1.1;
    const color = modeColor(mode);
    const at = curve.at(0.75);
    const markup =
      `<g fill="none" opacity="${strong ? 1 : 0.4}"${pathwayAttributes(link)}>${hint(modeName(mode))}` +
      (focused
        ? `<path d="${curve.d}" stroke="${palette.accent}" stroke-width="${size + 5}" stroke-opacity="0.35"/>`
        : '') +
      `<path d="${curve.d}" stroke="${color}" stroke-width="${size}"${modeDash(mode, size)}/>` +
      (strong
        ? `<path d="${curve.d}" stroke="#000" stroke-opacity="0" stroke-width="10"/>`
        : '') +
      (strong && isOneWay(link)
        ? `<g transform="translate(${f(at.x)} ${f(at.y)}) rotate(${f(curve.angle)})">${arrowHead(color)}</g>`
        : '') +
      '</g>';
    (inside ? insideLinks : outsideLinks).push(markup);
    if (strong && (!plain || focused)) {
      placeIcons(curve, [{ link, count: 1 }]);
    }
  };

  const groupMarks = layout.groupLinks.map(drawGroupLink);
  if (opens && lit) {
    secondLinks
      .slice(0, 80)
      .filter(({ from, to }) => from.group !== to.group)
      .forEach((link) => drawOwn(link, false, 0));
    const sides = new Map<string, number>();
    for (const link of links) {
      if (lit.pathways.has(link.connection.row.pathway_id)) {
        const pair = [link.from.id, link.to.id].sort().join('\n');
        const nth = sides.get(pair) ?? 0;
        sides.set(pair, nth + 1);
        drawOwn(link, true, nth);
      }
    }
  }

  const drawChip = (node: PlacedNode, text: string, at: Rect): string => {
    const focused = node === focusNode;
    const faint = lit && !lit.nodes.has(node.id);
    return (
      `<g ${nodeAttributes(graph, node)}${faint ? ' opacity="0.5"' : ''}>${hint(stopName(graph, node.stop))}` +
      `<rect x="${f(at.x)}" y="${f(at.y)}" width="${f(at.w)}" height="${f(at.h)}" rx="11" fill="${focused ? palette.accent : palette.surface}" stroke="${focused ? palette.accent : palette.text}" stroke-opacity="${focused ? 1 : 0.3}"/>` +
      `<g transform="translate(${f(at.x + 12)} ${f(at.y + at.h / 2)}) scale(0.85)">${nodeMark(locationType(node), { estimated: false, focused: false }, palette)}</g>` +
      `<text x="${f(at.x + 22)}" y="${f(at.y + at.h / 2 + 4)}" font-size="${TEXT}" font-weight="${focused ? 700 : 500}" fill="${focused ? palette.onAccent : palette.text}">${escapeHtml(text)}</text></g>`
    );
  };

  const shells: string[] = [];
  const contents: string[] = [];
  for (const [group, box] of boxes) {
    const { nodes: members, lead } = groups[group];
    const active = litGroups.has(group);
    const opacity = active ? 1 : nearGroups.has(group) ? 0.7 : 0.4;
    if (members.length > 1) {
      const count = String(members.length);
      const badge = textWidth(count, TEXT) + 10;
      shells.push(
        `<g ${nodeAttributes(graph, lead)} opacity="${opacity}">${hint(`${stopName(graph, lead.stop)}, ${t('count.nodes', { count: members.length })}`)}` +
          `<rect x="${f(box.x)}" y="${f(box.y)}" width="${f(box.w)}" height="${f(box.h)}" rx="8" fill="${palette.ground}" stroke="${palette.text}" stroke-opacity="${active && lit ? 0.6 : 0.3}" stroke-width="1.2"/>` +
          `<g transform="translate(${f(box.x + 14)} ${f(box.y + 16)}) scale(0.9)">${nodeMark(locationType(lead), { estimated: false, focused: false }, palette)}</g>` +
          `<text x="${f(box.x + 25)}" y="${f(box.y + 20)}" font-size="${TEXT + 1}" font-weight="600" fill="${palette.text}">${escapeHtml(box.title)}</text>` +
          `<rect x="${f(box.x + box.w - badge - 7)}" y="${f(box.y + 8)}" width="${f(badge)}" height="16" rx="8" fill="${palette.text}" fill-opacity="0.12"/>` +
          `<text x="${f(box.x + box.w - badge / 2 - 7)}" y="${f(box.y + 20)}" text-anchor="middle" font-size="${TEXT}" fill="${palette.text}">${count}</text></g>`
      );
    }
    for (const { node, text } of box.chips) {
      contents.push(drawChip(node, text, spots.get(node)!));
    }
    for (const { node, x, y } of box.dots) {
      contents.push(
        `<g ${nodeAttributes(graph, node)} transform="translate(${f(box.x + x)} ${f(box.y + y)})" opacity="${first.has(node) ? 1 : 0.55}">${hint(stopName(graph, node.stop))}<circle r="6.5" fill="#000" fill-opacity="0"/><g transform="scale(0.8)">${nodeMark(locationType(node), { estimated: false, focused: false }, palette)}</g></g>`
      );
    }
  }

  const x = MARGIN + (room.w - placed.w * scale) / 2;
  const y = top + (room.h - placed.h * scale) / 2;
  const focus = lit
    ? around(
        [...litGroups].flatMap((group) => {
          const box = boxes.get(group)!;
          return [
            { x: box.x, y: box.y },
            { x: box.x + box.w, y: box.y + box.h },
          ];
        })
      )
    : null;
  const hasGroups = groups.some((group) => group.nodes.length > 1);
  return {
    markup:
      `<g transform="translate(${f(x)} ${f(y)}) scale(${Math.round(scale * 1000) / 1000})">` +
      [
        ...bandMarks,
        ...groupMarks,
        ...shells,
        ...outsideLinks,
        ...insideLinks,
        ...contents,
        ...icons,
      ].join('') +
      '</g>',
    focus: focus && {
      x: x + focus.x * scale,
      y: y + focus.y * scale,
      w: focus.w * scale,
      h: focus.h * scale,
    },
    notes: [
      t('diagram.graphCaption'),
      ...(hasGroups ? [t('diagram.groupsCaption')] : []),
    ],
  };
}
