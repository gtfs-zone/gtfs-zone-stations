/**
 * The panel, one page per focus. A page says what its subject is and, above
 * all, what it is next to; every row focuses what it names.
 */

import type {
  StationBundle,
  StationEntry,
  StationLicense,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { hasValidCoords } from 'gtfs-zone-web-common/gtfs/stop-coords';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import type {
  TreePage,
  TreeSection,
} from 'gtfs-zone-web-common/gtfs/tree-page';
import { listSection } from 'gtfs-zone-web-common/gtfs/tree-page';
import { stopRowIcon } from 'gtfs-zone-web-common/gtfs/stop-mark';
import { pathwayIcon } from 'gtfs-zone-web-common/marks/svg';
import {
  directionArrow,
  directionSwitch,
  directionText,
  pathwayDirection,
} from 'gtfs-zone-web-common/gtfs/station/pathway-direction';
import {
  pageHeaderEyebrow,
  stopTypeLabel,
} from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  nodeCount,
  noLevelName,
  shapeKindName,
  shapeLevels,
  levelName,
  modeName,
  floorMark,
  shapeAbout,
  shapeName,
  stopLevel,
  stopName,
  stopType,
} from 'gtfs-zone-web-common/gtfs/station/station-labels';
import {
  floorsOn,
  type FloorMap,
} from 'gtfs-zone-web-common/gtfs/station/floor-match';
import {
  OSM_CREDIT,
  shapeLegendItems,
  shapeSample,
} from 'gtfs-zone-web-common/gtfs/station/shape-look';
import {
  levelsNumbered,
  ON_METRES,
  shapesOnLevel,
  shapesTouching,
  stopsWithin,
} from 'gtfs-zone-web-common/gtfs/station/shape-relations';
import type { StopLine } from 'gtfs-zone-web-common/gtfs/stop-markers';
import type { HoverRows } from 'gtfs-zone-web-common/gtfs/station/hover-rows';
import type {
  GtfsRow,
  LevelRow,
  PathwayRow,
  StopRow,
} from 'gtfs-zone-web-common/gtfs/station/station-rows';
import {
  levelExits,
  levelIndex,
  linksOf,
  parentOf,
  pathwayRow,
  type Connection,
  type LevelExit,
  type NodeLink,
} from 'gtfs-zone-web-common/gtfs/station/station-graph';
import {
  SHAPE_KINDS,
  type StationShape,
} from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import { t } from './i18n/messages';
import {
  countryName,
  directionName,
  measures,
  sourceName,
  stationName,
} from './labels';
import type { PublishedGraph, PublishedShapes } from './published-station';
import { focusedShape, focusIn, stopState, type PageState } from './page-state';
import { linesAtStop, linesOfStation } from './station-lines';
import {
  levelFacts,
  pathwaysByMode,
  STOP_KINDS,
  stopsByKind,
  totalsOf,
  webUrl,
  type StopKind,
} from './station-facts';

/** The rows and buttons that open a stop or a pathway, for the views to mark. */
export const STATION_ROWS: HoverRows = {
  rows: '[data-nav]',
  objectOf: ({ dataset }) => focusIn(JSON.parse(dataset.nav!) as PageState),
};

/** The hash of a state, so that rows are real links. */
type Href = (state: PageState) => string;

// Building blocks

const join = (parts: Array<string | null | undefined>) =>
  parts.filter(Boolean).join(' · ');

function muted(text: string): string {
  return `<p class="text-xs opacity-60">${escapeHtml(text)}</p>`;
}

function webLink(url: string, text: string): string {
  return `<a class="link break-all" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
}

function navAttributes(href: Href, state: PageState): string {
  return `href="${escapeHtml(href(state))}" data-nav="${escapeHtml(JSON.stringify(state))}"`;
}

function navLink(href: Href, state: PageState, text: string): string {
  return `<a class="link link-hover font-medium" ${navAttributes(href, state)}>${escapeHtml(text)}</a>`;
}

interface Row {
  /** Null for a row that names nothing to focus. */
  state: PageState | null;
  /** Markup before the label. */
  lead?: string;
  label: string;
  sublabel?: string;
  /** Markup under the sublabel. */
  more?: string;
  title?: string;
  /** Markup at the end of the row, outside its link. */
  end?: string;
}

/** The look of web-common's `entityRow`, with the row's link beside its buttons. */
function renderRow(href: Href, row: Row): string {
  const title = row.title ? ` title="${escapeHtml(row.title)}"` : '';
  const body = `${row.lead ?? ''}<span class="min-w-0 flex-1"><span class="block text-xs font-medium wrap-anywhere">${escapeHtml(row.label)}</span>${
    row.sublabel
      ? `<span class="block text-xs opacity-60">${escapeHtml(row.sublabel)}</span>`
      : ''
  }${row.more ?? ''}</span>`;
  const main = 'flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5';
  return `<li class="flex items-center gap-1 rounded-lg transition-colors hover:bg-base-200"${title}>${
    row.state
      ? `<a class="${main} rounded-lg" ${navAttributes(href, row.state)}>${body}</a>`
      : `<span class="${main}">${body}</span>`
  }${row.end ? `<span class="flex shrink-0 gap-1 pr-2">${row.end}</span>` : ''}</li>`;
}

function rowList(rows: string[]): string {
  return `<ul class="-mx-2">${rows.join('')}</ul>`;
}

function badge(count: number): string {
  return `<span class="badge badge-ghost badge-xs ml-2 tabular-nums font-normal">${formatNumber(count)}</span>`;
}

/** The look of web-common's `routeBadge`, whose link needs a page per route. */
function lineBadge({ label, color, textColor }: StopLine): string {
  const style = color
    ? ` style="background:${escapeHtml(color)};color:${escapeHtml(textColor ?? '')}"`
    : '';
  return `<span class="badge badge-sm h-auto max-w-full border-0 font-semibold wrap-anywhere ring-1 ring-base-content/20"${style}>${escapeHtml(label)}</span>`;
}

function lineBadges(lines: readonly StopLine[]): string {
  return lines.length
    ? `<span class="flex flex-wrap gap-1 py-0.5">${lines.map(lineBadge).join('')}</span>`
    : '';
}

function linesSection(lines: readonly StopLine[]): TreeSection {
  return {
    title: t('kind.lines'),
    titleExtra: badge(lines.length),
    body: lineBadges(lines) || muted(t('station.noLines')),
  };
}

/** Label and value pairs; `value` is markup, and a pair without one is left out. */
function facts(pairs: Array<[label: string, value: string | null]>): string {
  const rows = pairs
    .filter(([, value]) => value)
    .map(
      ([label, value]) =>
        `<div class="flex justify-between gap-3"><dt class="shrink-0 opacity-60">${label}</dt><dd class="min-w-0 break-words text-right">${value}</dd></div>`
    );
  return rows.length
    ? `<dl class="space-y-1 text-xs">${rows.join('')}</dl>`
    : '';
}

/** Every column with a value, under its own name. */
function publishedFields(row: GtfsRow): string {
  return facts(
    Object.entries(row).map(([column, value]) => {
      const url = webUrl(value);
      return [
        `<code class="gtfs-name">${escapeHtml(column)}</code>`,
        url ? webLink(url, value) : escapeHtml(value),
      ];
    })
  );
}

function foldedFields(row: GtfsRow): TreeSection {
  return {
    body: `<details data-detail="fields"><summary class="cursor-pointer text-sm font-semibold">${escapeHtml(t('row.published'))}</summary><div class="pt-2">${publishedFields(row)}</div></details>`,
  };
}

function countGrid(cells: Array<[label: string, count: number]>): string {
  const body = cells.map(
    ([label, count]) =>
      `<div><dd class="text-lg font-semibold leading-tight tabular-nums">${formatNumber(count)}</dd><dt class="text-xs opacity-70">${escapeHtml(label)}</dt></div>`
  );
  return `<dl class="grid grid-cols-3 gap-2">${body.join('')}</dl>`;
}

const KIND_TITLES: Record<StopKind, string> = {
  entrances: t('kind.entrances'),
  platforms: t('kind.platforms'),
  boardingAreas: t('kind.boardingAreas'),
  genericNodes: t('kind.genericNodes'),
  others: t('kind.others'),
};

// Rows of data

function stopSummary(graph: PublishedGraph, stop: StopRow): string {
  return join([
    stopType(stop),
    stop.platform_code && t('stop.code', { code: stop.platform_code }),
    stopLevel(graph, stop),
  ]);
}

function stopRow(graph: PublishedGraph, href: Href, stop: StopRow): string {
  return renderRow(href, {
    state: stopState(graph, stop),
    lead: stopRowIcon(stop),
    label: stopName(graph, stop),
    sublabel: stopSummary(graph, stop),
    more: lineBadges(linesAtStop(graph.bundle, stop.stop_id)),
    title: stop.stop_id,
  });
}

function stopSearchText(graph: PublishedGraph, stop: StopRow): string {
  return `${stopName(graph, stop)} ${stopSummary(graph, stop)} ${stop.stop_id}`;
}

function stopSection(
  graph: PublishedGraph,
  href: Href,
  title: string,
  name: string,
  stops: readonly StopRow[],
  empty: string
): TreeSection {
  return listSection(
    title,
    {
      name,
      items: stops,
      row: (stop) => stopRow(graph, href, stop),
      searchText: (stop) => stopSearchText(graph, stop),
      empty,
    },
    { titleExtra: badge(stops.length) }
  );
}

/**
 * What a connection measures, on the way it is walked: away from `hereId`
 * where that is allowed. The two rows of a pair are told apart when they
 * differ in more than which way is up.
 */
function connectionMeasures({ row, back }: Connection, hereId: string): string {
  const fromHere = row.from_stop_id === hereId;
  if (!back) {
    return join(measures(row, !fromHere && row.is_bidirectional === '1'));
  }
  const [out, into] = fromHere ? [row, back] : [back, row];
  const outward = join(measures(out, false));
  if (outward === join(measures(into, true))) {
    return outward;
  }
  const inward = join(measures(into, false));
  return join([
    outward && t('measure.out', { measures: outward }),
    inward && t('measure.in', { measures: inward }),
  ]);
}

/** One button per published row of the connection. */
function pathwayButtons(
  graph: PublishedGraph,
  href: Href,
  { row, back }: Connection,
  hereId: string
): string {
  const button = (one: PathwayRow, text: string) =>
    one.pathway_id
      ? `<a class="btn btn-xs" title="${escapeHtml(one.pathway_id)}" ${navAttributes(
          href,
          {
            type: 'pathway',
            station: graph.bundle.id,
            pathway_id: one.pathway_id,
          }
        )}>${escapeHtml(text)}</a>`
      : '';
  if (!back) {
    return button(row, t('pathway.open'));
  }
  const [out, into] = row.from_stop_id === hereId ? [row, back] : [back, row];
  return button(out, t('pathway.openOut')) + button(into, t('pathway.openIn'));
}

function linkRow(
  graph: PublishedGraph,
  href: Href,
  hereId: string,
  { connection, direction, other, otherId }: NodeLink
): string {
  const { row } = connection;
  return renderRow(href, {
    state: other && stopState(graph, other),
    lead: pathwayIcon(row.pathway_mode),
    label: other ? stopName(graph, other) : otherId,
    sublabel: join([
      modeName(row.pathway_mode),
      directionName(direction),
      connectionMeasures(connection, hereId),
      other ? stopSummary(graph, other) : t('stop.missing'),
    ]),
    title: otherId,
    end: pathwayButtons(graph, href, connection, hereId),
  });
}

function exitRow(graph: PublishedGraph, href: Href, exit: LevelExit): string {
  const { connection, direction, hereId, otherId, otherLevel } = exit;
  const { row } = connection;
  const nameOf = (id: string) => {
    const stop = graph.stops.get(id);
    return stop ? stopName(graph, stop) : id;
  };
  const level = graph.levels.get(otherLevel);
  return renderRow(href, {
    state: level
      ? { type: 'level', station: graph.bundle.id, level_id: otherLevel }
      : null,
    lead: pathwayIcon(row.pathway_mode),
    label: level ? levelName(level) : otherLevel || noLevelName(),
    sublabel: join([
      modeName(row.pathway_mode),
      directionName(direction),
      connectionMeasures(connection, hereId),
      t('level.exitEnds', { here: nameOf(hereId), there: nameOf(otherId) }),
    ]),
    end: pathwayButtons(graph, href, connection, hereId),
  });
}

// Sections of the station page

const NO_FLOOR = 'none';

/** With how it got here, where that is not by the same number. */
function floorText(floors: FloorMap, on: readonly number[]): string {
  const landings = on.map((floor) => ({ floor, ...floors.get(floor) }));
  const how = landings.some(({ chosen }) => chosen)
    ? t('floors.byHand')
    : landings.some(({ floor, to = floor }) => to !== floor)
      ? t('floors.guess')
      : '';
  return floorMark(on) + (how && ` (${how})`);
}

/** Says which OSM floor is on a level, and lets the reader choose another. */
function floorSelect(floors: FloorMap, level: LevelRow): string {
  const index = levelIndex(level);
  if (index === null || !floors.size) {
    return '';
  }
  const on = floorsOn(floors, index);
  const option = (value: string, text: string, selected: boolean) =>
    `<option value="${value}"${selected ? ' selected' : ''}>${escapeHtml(text)}</option>`;
  const options = [...floors.keys()]
    .reverse()
    .map((floor) =>
      on.length === 1 && on[0] === floor
        ? option(String(floor), floorText(floors, on), true)
        : option(String(floor), floorMark([floor]), false)
    );
  const label = escapeHtml(t('floors.on', { level: levelName(level) }));
  return `<select class="select select-xs w-auto max-w-40" data-level-index="${index}" aria-label="${label}" title="${label}">${
    on.length > 1 ? option('', floorText(floors, on), true) : ''
  }${options.join('')}${option(NO_FLOOR, t('floors.none'), !on.length)}</select>`;
}

export const floorSelector = (level: number): string =>
  `select[data-level-index="${level}"]`;

/** What the reader chose in a `floorSelect`; null for any other element. */
export function readFloorChoice(
  element: HTMLElement
): { level: number; floor: number | null } | null {
  const level = element.dataset.levelIndex;
  const { value } = element as HTMLSelectElement;
  return level === undefined || value === ''
    ? null
    : {
        level: Number(level),
        floor: value === NO_FLOOR ? null : Number(value),
      };
}

/** Under one or more `floorSelect`s. */
function floorNotes({ bundle }: PublishedGraph, floors: FloorMap): string {
  if (!floors.size) {
    return '';
  }
  const levels = new Set(bundle.levels.map(levelIndex));
  const unplaced = [...floors].flatMap(([floor, { to }]) =>
    to === null || !levels.has(to) ? [floor] : []
  );
  const isGuessed = [...floors].some(
    ([floor, { to, chosen }]) => !chosen && to !== floor
  );
  const isChosen = [...floors.values()].some(({ chosen }) => chosen);
  return [
    unplaced.length
      ? muted(t('floors.unplaced', { floors: floorMark(unplaced) }))
      : '',
    isGuessed ? muted(t('floors.note')) : '',
    isChosen
      ? `<button type="button" class="btn btn-xs" data-action="${ACTIONS.floorsAuto}">${escapeHtml(t('floors.auto'))}</button>`
      : '',
  ].join('');
}

function levelsSection(
  graph: PublishedGraph,
  href: Href,
  floors: FloorMap
): TreeSection {
  const levels = levelFacts(graph.bundle);
  if (levels.length === 0) {
    return { title: t('kind.levels'), body: muted(t('station.noLevels')) };
  }
  const rows = levels.map(({ level, stops }) =>
    renderRow(href, {
      state: {
        type: 'level',
        station: graph.bundle.id,
        level_id: level.level_id,
      },
      label: levelName(level),
      title: level.level_id,
      end: `${floorSelect(floors, level)}<span class="badge badge-outline badge-xs tabular-nums">${escapeHtml(nodeCount(stops))}</span>`,
    })
  );
  const unplaced = graph.bundle.stops.filter(
    (stop) => stop !== graph.station && !stop.level_id
  ).length;
  const rest = unplaced
    ? muted(t('station.withoutLevel', { count: unplaced }))
    : '';
  return {
    title: t('kind.levels'),
    body: rowList(rows) + rest + floorNotes(graph, floors),
  };
}

function modesSection(bundle: StationBundle): TreeSection {
  const modes = pathwaysByMode(bundle.pathways);
  const rows = modes.map(
    ([mode, count]) =>
      `<li class="flex items-center gap-2 text-xs">${pathwayIcon(mode)}<span class="flex-1">${escapeHtml(modeName(mode))}</span><span class="tabular-nums">${formatNumber(count)}</span></li>`
  );
  return {
    title: t('kind.pathways'),
    body: rows.length
      ? `<ul class="space-y-1">${rows.join('')}</ul>`
      : muted(t('station.noPathways')),
  };
}

function sourceSection(bundle: StationBundle): TreeSection {
  let source: string;
  if (bundle.source === 'gtfs') {
    const { feedId, feedName } = bundle.provenance;
    source = `<p class="text-xs">${escapeHtml(t('station.feed', { name: feedName }))} <code class="opacity-70">${escapeHtml(feedId)}</code></p>`;
  } else {
    const { elements, extract, extractDate } = bundle.provenance;
    const links = elements.map((element) =>
      webLink(`https://www.openstreetmap.org/${element}`, element)
    );
    source = `<p class="text-xs">${escapeHtml(t('station.extract', { extract, date: extractDate }))}</p><p class="max-h-24 overflow-y-auto text-xs">${links.join(', ')}</p>`;
  }
  const attribution = bundle.attribution
    ? `<p class="text-xs">${escapeHtml(bundle.attribution)}</p>`
    : '';
  return { title: t('station.source'), body: source + attribution };
}

function licenseSection(license: StationLicense): TreeSection {
  const items = [
    ...license.spdxIds.map((id) => escapeHtml(id)),
    ...license.urls.map((text) => {
      const url = webUrl(text);
      return url ? webLink(url, text) : escapeHtml(text);
    }),
  ];
  const flags = Object.entries(license.flags).map(
    ([flag, value]): [string, string] => [
      `<code class="gtfs-name">${escapeHtml(flag)}</code>`,
      escapeHtml(value),
    ]
  );
  const stated = items.length
    ? `<ul class="text-xs">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : muted(t('station.noLicense'));
  return { title: t('station.license'), body: stated + facts(flags) };
}

// Pages

export function homePage(stations: Iterable<StationEntry>): TreePage {
  const totals = totalsOf(stations);
  const steps = [t('home.search'), t('home.click'), t('home.inside')];
  return {
    title: t('home.title'),
    sections: [
      {
        body: `<p class="text-sm">${escapeHtml(t('home.intro'))}</p>
          <ul class="list-disc space-y-1 pl-5 text-sm">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ul>`,
      },
      {
        title: t('home.counts'),
        body: countGrid([
          [t('search.stations'), totals.stations],
          [t('home.feeds'), totals.feeds],
          [t('kind.pathways'), totals.pathways],
          [t('kind.entrances'), totals.entrances],
          [t('kind.platforms'), totals.platforms],
          [t('kind.levels'), totals.levels],
        ]),
      },
    ],
  };
}

/** Names the file of shapes in a download. */
export const SHAPES_FILE = 'osm-shapes';

export const ACTIONS = {
  download: 'download',
  retry: 'retry',
  floorsAuto: 'floors-auto',
} as const;

/** The name a station's bundle is saved under. */
export function downloadName(entry: StationEntry): string {
  return entry.path.replace(/\//g, '-');
}

function shapesCredit({ license }: PublishedShapes): string {
  const links = license.urls.flatMap((text) => webUrl(text) ?? []);
  const name = license.spdxIds.join(', ');
  const named = links.length ? webLink(links[0], name) : escapeHtml(name);
  return `<p class="text-xs">${OSM_CREDIT}, ${named}</p>`;
}

const byName = new Intl.Collator(undefined, { numeric: true });

/** The small kinds first, which a reader looks for by name. */
function inReadingOrder(shapes: readonly StationShape[]): StationShape[] {
  return shapes
    .map((shape) => ({
      shape,
      rank: SHAPE_KINDS.indexOf(shape.kind),
      name: shapeName(shape),
    }))
    .sort((a, b) => b.rank - a.rank || byName.compare(a.name, b.name))
    .map(({ shape }) => shape);
}

function shapeListSection(
  station: string,
  href: Href,
  title: string,
  shapes: readonly StationShape[],
  { body, empty = '' }: { body?: string; empty?: string } = {}
): TreeSection {
  return listSection(
    title,
    {
      name: 'shapes',
      items: inReadingOrder(shapes),
      row: (shape) =>
        renderRow(href, {
          state: { type: 'shape', station, shape_id: shape.id },
          lead: shapeSample(shape.kind),
          label: shapeName(shape),
          sublabel: shapeAbout(shape),
          title: shape.id,
        }),
      searchText: (shape) =>
        `${shapeName(shape)} ${shapeAbout(shape)} ${shape.id}`,
      empty,
    },
    { titleExtra: badge(shapes.length), body }
  );
}

function shapesSection(
  station: string,
  shapes: PublishedShapes,
  hasEstimates: boolean,
  href: Href
): TreeSection {
  const body = [
    `<ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs">${shapeLegendItems(shapes.kinds).join('')}</ul>`,
    muted(t('shapes.about')),
    hasEstimates ? muted(t('shapes.estimated')) : '',
    shapesCredit(shapes),
  ].join('');
  return shapeListSection(station, href, t('shapes.title'), shapes.shapes, {
    body,
  });
}

interface StationExtras {
  notice?: TreeSection[];
  shapes?: PublishedShapes | null;
}

/** `graph` is null while the bundle is not here; `notice` then says why. */
export function stationPage(
  entry: StationEntry,
  bundleUrl: string,
  graph: PublishedGraph | null,
  href: Href,
  { notice = [], shapes = null }: StationExtras = {}
): TreePage {
  const { counts } = entry;
  const shapesDownload = shapes
    ? `<button type="button" class="btn btn-sm" data-action="${ACTIONS.download}" data-arg="${SHAPES_FILE}">${escapeHtml(t('shapes.download', { license: shapes.license.spdxIds.join(', ') }))}</button>`
    : '';
  const download = `<a class="btn btn-sm" data-action="${ACTIONS.download}" href="${escapeHtml(bundleUrl)}">${escapeHtml(t('station.download'))}</a>`;
  const page: TreePage = {
    eyebrow: stopTypeLabel(1),
    title: stationName(entry),
    id: entry.id,
    sections: [
      {
        body: `<div class="flex items-center justify-between gap-2"><p class="text-sm opacity-70">${escapeHtml(join([countryName(entry.country), sourceName(entry)]))}</p><div class="flex flex-wrap justify-end gap-1">${download}${shapesDownload}</div></div>`,
      },
      {
        title: t('station.contents'),
        body: countGrid([
          [t('kind.pathways'), counts.pathways],
          [t('kind.platforms'), counts.platforms],
          [t('kind.entrances'), counts.entrances],
          [t('kind.levels'), counts.levels],
          [t('kind.genericNodes'), counts.genericNodes],
          [t('kind.boardingAreas'), counts.boardingAreas],
        ]),
      },
      ...notice,
    ],
  };
  if (graph) {
    const { bundle } = graph;
    const lines = linesOfStation(entry);
    const kinds = stopsByKind(
      bundle.stops.filter((stop) => stop !== graph.station)
    );
    page.sections.push(
      levelsSection(graph, href, shapes?.floors ?? new Map()),
      ...STOP_KINDS.filter((kind) => kinds[kind].length > 0).map((kind) =>
        stopSection(graph, href, KIND_TITLES[kind], kind, kinds[kind], '')
      ),
      modesSection(bundle),
      ...(shapes
        ? [
            shapesSection(
              entry.id,
              shapes,
              bundle.stops.some((stop) => !hasValidCoords(stop)),
              href
            ),
          ]
        : []),
      ...(lines ? [linesSection(lines)] : []),
      sourceSection(bundle),
      foldedFields(graph.station)
    );
  }
  page.sections.push(licenseSection(entry.license));
  return page;
}

function nodePage(graph: PublishedGraph, href: Href, stop: StopRow): TreePage {
  const { stop_id: id } = stop;
  const title = stopName(graph, stop);
  const level = graph.levels.get(stop.level_id ?? '');
  const text = (value: string | undefined) =>
    value && value !== title ? escapeHtml(value) : null;
  const links = linksOf(graph, id);
  const parent = parentOf(graph, stop);
  const children = graph.children.get(id) ?? [];
  const lines = linesAtStop(graph.bundle, id);
  const summary = facts([
    [
      escapeHtml(t('crumb.level')),
      level
        ? navLink(
            href,
            {
              type: 'level',
              station: graph.bundle.id,
              level_id: level.level_id,
            },
            levelName(level)
          )
        : text(stop.level_id),
    ],
    [escapeHtml(t('stop.codeLabel')), text(stop.platform_code)],
    [escapeHtml(t('stop.name')), text(stop.stop_name)],
    [escapeHtml(t('stop.description')), text(stop.stop_desc)],
  ]);
  return {
    eyebrow: stopType(stop),
    title,
    id,
    sections: [
      ...(summary ? [{ body: summary }] : []),
      ...(parent
        ? [
            {
              title: t('node.parent'),
              body: rowList([stopRow(graph, href, parent)]),
            },
          ]
        : []),
      ...(children.length
        ? [
            stopSection(
              graph,
              href,
              t('kind.boardingAreas'),
              'children',
              children,
              ''
            ),
          ]
        : []),
      listSection(
        t('node.connections'),
        {
          name: 'connections',
          items: links,
          row: (link) => linkRow(graph, href, id, link),
          searchText: ({ connection, other, otherId }) =>
            `${other ? stopSearchText(graph, other) : otherId} ${modeName(connection.row.pathway_mode)} ${connection.row.pathway_id ?? ''} ${connection.back?.pathway_id ?? ''}`,
          empty: t('node.noConnections'),
        },
        { titleExtra: badge(links.length) }
      ),
      ...(lines.length ? [linesSection(lines)] : []),
      foldedFields(stop),
    ],
  };
}

function pathwayPage(
  graph: PublishedGraph,
  href: Href,
  row: PathwayRow
): TreePage {
  const direction = pathwayDirection(graph.rows.pathways, row);
  const nameOf = (id: string) => {
    const stop = graph.stops.get(id);
    return stop ? stopName(graph, stop) : id;
  };
  const ends = [row.from_stop_id, row.to_stop_id];
  const isNamed = nameOf(ends[0]) !== nameOf(ends[1]);
  const end = (label: string, id: string) => {
    const stop = graph.stops.get(id);
    const about = stop ? stopSummary(graph, stop) : t('stop.missing');
    const body = `${pageHeaderEyebrow(label)}<span class="block leading-tight wrap-anywhere">${escapeHtml(nameOf(id))}</span><span class="block text-xs opacity-60">${escapeHtml(about)}</span>`;
    return stop
      ? `<a class="min-w-0 rounded-lg hover:underline" title="${escapeHtml(id)}" ${navAttributes(href, stopState(graph, stop))}>${body}</a>`
      : `<span class="min-w-0">${body}</span>`;
  };
  const choices = direction.rows.map(({ pathway_id, to_stop_id }) => ({
    pathway_id,
    to: isNamed ? nameOf(to_stop_id) : to_stop_id,
    attributes: `data-nav="${escapeHtml(
      JSON.stringify({
        type: 'pathway',
        station: graph.bundle.id,
        pathway_id,
      } satisfies PageState)
    )}"`,
  }));
  return {
    eyebrow: t('crumb.pathway'),
    title: modeName(row.pathway_mode),
    id: row.pathway_id,
    sections: [
      {
        body: `<div class="space-y-2">
          <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 text-sm">${end(t('pathway.from'), ends[0])}<span class="pt-5">${directionArrow(direction.isTwoWay)}</span>${end(t('pathway.to'), ends[1])}</div>
          <p class="text-sm opacity-70">${escapeHtml(directionText(direction))}</p>
          ${choices.length ? directionSwitch(choices, row.pathway_id) : ''}
        </div>`,
      },
      { title: t('row.published'), body: publishedFields(row) },
    ],
  };
}

/** The feed's levels that a shape is on, and why. */
function shapeLevelsBody(
  graph: PublishedGraph,
  href: Href,
  shape: StationShape,
  floors: FloorMap
): string {
  const station = graph.bundle.id;
  const rowOf = (level: LevelRow, sublabel = '') =>
    renderRow(href, {
      state: { type: 'level', station, level_id: level.level_id },
      label: levelName(level),
      sublabel,
      title: level.level_id,
    });
  if (shape.stopLevels) {
    const named = shape.stopLevels.flatMap((index) =>
      levelsNumbered(graph, index).map((level) => rowOf(level))
    );
    return (
      rowList(named) + muted(`${t('shapes.levelByRef')} ${shapeLevels(shape)}.`)
    );
  }
  const levels = [...shape.osmLevels]
    .sort((a, b) => b - a)
    .flatMap((index) => {
      const label = floorText(floors, [index]);
      const { to = index } = floors.get(index) ?? {};
      const same = to === null ? [] : levelsNumbered(graph, to);
      return same.length
        ? same.map((level) => rowOf(level, label))
        : renderRow(href, {
            state: null,
            label,
            sublabel: t('shapes.levelUnmatched'),
          });
    });
  return levels.length
    ? rowList(levels) + muted(t('shapes.levelNote'))
    : muted(shapeLevels(shape));
}

function shapePage(
  graph: PublishedGraph,
  href: Href,
  shape: StationShape,
  shapes: PublishedShapes
): TreePage {
  const station = graph.bundle.id;
  const stops = stopsWithin(graph, shape);
  const touching = shapesTouching(shape, shapes.shapes);
  return {
    eyebrow: shapeKindName(shape.kind),
    title: shapeName(shape),
    id: shape.id,
    sections: [
      {
        title: t('crumb.level'),
        body: shapeLevelsBody(graph, href, shape, shapes.floors),
      },
      listSection(
        t('shapes.nodesWithin'),
        {
          name: 'within',
          items: stops,
          row: (stop) => stopRow(graph, href, stop),
          searchText: (stop) => stopSearchText(graph, stop),
          empty: t(
            shape.levels.length
              ? 'shapes.noNodesWithin'
              : 'shapes.withinUnknown'
          ),
        },
        {
          titleExtra: badge(stops.length),
          body: stops.length
            ? muted(t('shapes.withinNote', { metres: ON_METRES }))
            : '',
        }
      ),
      shapeListSection(station, href, t('shapes.touching'), touching, {
        empty: t('shapes.noTouching'),
      }),
      { title: t('row.published'), body: publishedFields(shape.tags) },
      {
        title: t('station.source'),
        body: `<p class="text-xs">${webLink(`https://www.openstreetmap.org/${shape.id}`, t('shapes.openOsm', { id: shape.id }))}</p>${shapesCredit(shapes)}`,
      },
    ],
  };
}

function levelPage(
  graph: PublishedGraph,
  href: Href,
  levelId: string,
  shapes: PublishedShapes | null
): TreePage {
  const level = graph.levels.get(levelId)!;
  const stops = graph.bundle.stops.filter((stop) => stop.level_id === levelId);
  const exits = levelExits(graph, levelId);
  const mapped = shapes ? shapesOnLevel(shapes.shapes, level) : [];
  const select = shapes ? floorSelect(shapes.floors, level) : '';
  return {
    eyebrow: t('crumb.level'),
    title: levelName(level),
    id: levelId,
    sections: [
      ...(shapes && select
        ? [
            {
              title: t('floors.title'),
              body: select + floorNotes(graph, shapes.floors),
            },
          ]
        : []),
      listSection(
        t('level.exits'),
        {
          name: 'exits',
          items: exits,
          row: (exit) => exitRow(graph, href, exit),
          searchText: ({ connection, hereId, otherId, otherLevel }) =>
            [
              ...[hereId, otherId].map((id) => {
                const stop = graph.stops.get(id);
                return stop ? stopSearchText(graph, stop) : id;
              }),
              otherLevel,
              modeName(connection.row.pathway_mode),
            ].join(' '),
          empty: t('level.noExits'),
        },
        { titleExtra: badge(exits.length) }
      ),
      stopSection(
        graph,
        href,
        t('level.nodes'),
        'nodes',
        stops,
        t('level.noNodes')
      ),
      ...(shapes && mapped.length
        ? [
            shapeListSection(graph.bundle.id, href, t('shapes.title'), mapped, {
              body: muted(t('shapes.levelNote')) + shapesCredit(shapes),
            }),
          ]
        : []),
      foldedFields(level),
    ],
  };
}

/** The page of a thing inside a loaded station; null for any other state. */
export function thingPage(
  graph: PublishedGraph,
  href: Href,
  state: PageState,
  shapes: PublishedShapes | null = null
): TreePage | null {
  switch (state.type) {
    case 'home':
    case 'station':
      return null;
    case 'node': {
      const stop = graph.stops.get(state.stop_id);
      return stop ? nodePage(graph, href, stop) : null;
    }
    case 'pathway': {
      const row = pathwayRow(graph, state.pathway_id);
      return row && pathwayPage(graph, href, row);
    }
    case 'level':
      return graph.levels.has(state.level_id)
        ? levelPage(graph, href, state.level_id, shapes)
        : null;
    case 'shape': {
      const shape = focusedShape(state, shapes);
      return shape && shapes ? shapePage(graph, href, shape, shapes) : null;
    }
  }
}

export function noticeSection(text: string, action = ''): TreeSection {
  return { body: `${muted(text)}${action}` };
}

export function retryButton(): string {
  return `<button type="button" class="btn btn-sm" data-action="${ACTIONS.retry}">${escapeHtml(t('load.retry'))}</button>`;
}
