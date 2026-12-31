// Mounts the shell markup; must stay the first import.
import './shell';
import 'maplibre-gl/dist/maplibre-gl.css';
import { OsmCells } from 'gtfs-zone-web-common/gtfs/station/osm-cells';
import { shapePlaces } from 'gtfs-zone-web-common/gtfs/station/osm-shapes';
import {
  StationCatalog,
  type StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import {
  renderAutoZoomControl,
  syncAutoZoomControl,
  wireAutoZoomControl,
} from 'gtfs-zone-web-common/map/auto-zoom';
import {
  searchPlaces,
  type PlacePayload,
} from 'gtfs-zone-web-common/map/place-search';
import { BottomSheetController } from 'gtfs-zone-web-common/ui/bottom-sheet';
import {
  TreePageMounter,
  type TreePage,
} from 'gtfs-zone-web-common/gtfs/tree-page';
import { pageTitle } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import {
  renderMoonIcon,
  renderSunIcon,
} from 'gtfs-zone-web-common/ui/nav-icons';
import { renderOutlineIcon } from 'gtfs-zone-web-common/ui/navbar-action-list';
import {
  githubAction,
  renderDockIcons,
  renderNavbarActions,
} from 'gtfs-zone-web-common/ui/navbar-actions';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { PanelHost } from 'gtfs-zone-web-common/ui/panel-host';
import {
  PanelResizer,
  restorePanelWidth,
} from 'gtfs-zone-web-common/ui/panel-resizer';
import { SearchController } from 'gtfs-zone-web-common/ui/search-controller';
import { ThemeController } from 'gtfs-zone-web-common/ui/theme-controller';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { initFieldTooltipPortal } from 'gtfs-zone-web-common/util/tooltip-position';
import {
  followRowHover,
  markRows,
} from 'gtfs-zone-web-common/gtfs/station/hover-rows';
import { chooseTarget } from 'gtfs-zone-web-common/gtfs/station/station-choice';
import { StationPane } from 'gtfs-zone-web-common/gtfs/station/station-pane';
import type { StationTarget } from 'gtfs-zone-web-common/gtfs/station/station-views';
import {
  spotlightOf,
  type StationFocus,
} from 'gtfs-zone-web-common/gtfs/station/spotlight';
import { pathwayRow } from 'gtfs-zone-web-common/gtfs/station/station-graph';
import { drawnShapes } from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import { AppState, type StationLoader } from './app-state';
import { mountBuildingsControl } from './buildings-control';
import { t } from './i18n/messages';
import { breadcrumbsOf } from './labels';
import { readView } from './map-view';
import {
  ACTIONS,
  downloadName,
  floorSelector,
  homePage,
  noticeSection,
  readFloorChoice,
  SHAPES_FILE,
  retryButton,
  STATION_ROWS,
  stationPage,
  thingPage,
} from './pages';
import {
  focusedLevel,
  focusedShape,
  focusIn,
  stateAbove,
  stateOf,
  stopState,
  type PageState,
} from './page-state';
import { shapesFile } from './published-station';
import { introHtml } from './intro';
import { stationLook } from './station-lines';
import { StationMap } from './station-map';
import { searchGroups, stationEntries } from './search-groups';

/** A folded map. */
const MAP_ICON = 'M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zm0 0v13m6-10v13';

const byId = (id: string) => document.getElementById(id)!;
const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

document.title = t('app.title');
renderNavbarActions(byId('navbar-actions'), [
  {
    kind: 'toggle',
    id: 'theme-toggle',
    label: t('shell.theme'),
    iconOn: renderSunIcon('swap-on h-5 w-5'),
    iconOff: renderMoonIcon('swap-off h-5 w-5'),
    inputClass: 'theme-controller',
    value: 'light',
  },
  { kind: 'locale', id: 'locale-toggle' },
  githubAction('gtfs-zone-stations'),
]);
renderDockIcons([['dock-browse', 'browse']]);
byId('dock-map').insertAdjacentHTML(
  'afterbegin',
  renderOutlineIcon(MAP_ICON, 'size-5')
);
const appContainer = document.querySelector<HTMLElement>('.app-container')!;
restorePanelWidth(appContainer);
notify.initialize();
initFieldTooltipPortal();
const theme = new ThemeController();
theme.initialize();

const dataUrl = new URL(__DATA_URL__, document.baseURI).href;
const catalog = new StationCatalog(dataUrl);
const cells = new OsmCells(dataUrl);
let stations: ReadonlyMap<string, StationEntry> = new Map();

const loader: StationLoader = {
  bundle: (entry, signal) => catalog.loadBundle(entry, signal),
  shapes: (graph, signal) => cells.load(shapePlaces(graph), signal),
};
const app = new AppState(loader, {
  onShapes: () => showKind(),
  onFocusChange: (state) => show(state),
  onStateChange: () => {},
  onMissing: (id, { type }, failed) =>
    notify.warning(
      t(
        type === 'home'
          ? 'load.unknownStation'
          : failed
            ? 'load.shapesFailed'
            : 'load.unknownThing',
        { id }
      )
    ),
});
app.pages.setBreadcrumbBuilder((state) =>
  breadcrumbsOf(
    state,
    app.entry(state),
    app.graph(state),
    focusedShape(state, app.shapes(state))
  )
);

const openStop = (id: string) => {
  const graph = app.graph(app.focus);
  const stop = graph?.stops.get(id);
  if (graph && stop) {
    app.setFocus(stopState(graph, stop));
  }
};
const openThing = (chosen: StationFocus) => {
  const { focus } = app;
  if (focus.type !== 'home') {
    app.setFocus(stateOf(focus.station, chosen));
  }
};

/** What a click in any view of the station means; the reader picks of several. */
async function openTargets(targets: StationTarget[]): Promise<void> {
  const graph = app.graph(app.focus);
  if (!graph) {
    return;
  }
  const { stops, levels } = graph;
  const target = await chooseTarget(targets, {
    row: ({ table, key }) =>
      (table === 'stops' ? stops.get(key) : pathwayRow(graph, key)) ?? null,
    stop: (stop_id) => stops.get(stop_id) ?? null,
    levelName: (level_id) => levels.get(level_id)?.level_name || level_id,
  });
  if (target?.table === 'stops') {
    openStop(target.key);
  } else if (target) {
    openThing({ type: 'pathway', id: target.key });
  }
}

const markHovered = (targets: readonly StationTarget[]) =>
  markRows(
    byId('panel-content'),
    STATION_ROWS,
    targets.map(({ key }) => key)
  );

const goUp = () => app.setFocus(stateAbove(app.focus));

const linkedView = readView(new URLSearchParams(location.hash.slice(1)));
let syncBuildings: (on: boolean) => void = () => {};
// Without WebGL the panel and the search still work.
let map: StationMap | null = null;
try {
  map = new StationMap('map', {
    view: linkedView,
    onStation: (station) => app.setFocus({ type: 'station', station }),
    onInside: (targets) => void openTargets(targets),
    onHover: markHovered,
    onShape: (id) => openThing({ type: 'shape', id }),
    onEmpty: goUp,
    onView: (view) => {
      syncBuildings(Boolean(view.tilt));
      app.setView(view);
    },
  });
} catch (error) {
  console.error('[map] failed to start:', error);
  byId('map').innerHTML =
    `<div class="flex h-full items-center justify-center p-6 text-center text-sm opacity-70">${escapeHtml(t('app.noWebgl'))}</div>`;
}

const pane = new StationPane(byId('map'), {
  mapOnly: ['auto-zoom-mount', 'buildings-mount'],
  onPick: (kind) => {
    app.setKind(kind);
    showKind();
    // A drawing needs more room than the half sheet leaves; a click in it opens
    // the sheet again.
    if (kind !== 'map') {
      sheet.close();
    }
  },
  onOpen: (targets) => void openTargets(targets),
  onEmpty: goUp,
  onHover: markHovered,
  onLevel: (id) => openThing({ type: 'level', id }),
  onShape: (id) => openThing({ type: 'shape', id }),
});
pane.bar.insertAdjacentHTML(
  'beforeend',
  `<button type="button" id="shapes-switch" class="btn btn-sm hidden shadow-lg" title="${escapeHtml(t('shapes.toggleTitle'))}">${escapeHtml(t('shapes.toggle'))}</button>`
);

const shapesSwitch = byId('shapes-switch');
shapesSwitch.addEventListener('click', () => {
  app.setShapesShown(!app.shapesShown);
  showKind();
});

theme.onThemeChange(() => map?.refreshTheme());

if (map) {
  new PanelResizer(appContainer, map);
  byId('auto-zoom-mount').innerHTML = renderAutoZoomControl();
  syncAutoZoomControl(map.autoZoom.isEnabled());
  wireAutoZoomControl(map.autoZoom);
  syncBuildings = mountBuildingsControl(byId('buildings-mount'), (on) =>
    map?.setBuildings(on)
  );
  syncBuildings(Boolean(linkedView?.tilt));
}
const sheet = new BottomSheetController(byId('right-panel'), [
  { id: 'dock-browse' },
  { id: 'dock-map', snap: null, onSelect: () => sheet.close() },
]);
sheet.onSnapChange((covered) => {
  map?.setBottomPadding(covered);
  pane.setBottomPadding(covered);
});

const mounter = new TreePageMounter();
const panel = new PanelHost<PageState>(byId('panel-content'), {
  navigate: (state) => app.setFocus(state),
  href,
  beforeRender: (_host, reset) => mounter.capture(reset),
  renderPage: (state) => {
    const page = mounter.render(pageOf(state));
    return app.entry(state)
      ? page
      : `<div class="space-y-6">${introHtml()}${page}</div>`;
  },
  afterRender: (host) => mounter.mount(host),
  action: (action, arg) => {
    if (action === ACTIONS.retry) {
      app.retry();
    } else if (action === ACTIONS.download) {
      if (arg === SHAPES_FILE) {
        downloadShapes();
      } else {
        void downloadBundle();
      }
    } else if (action === ACTIONS.floorsAuto) {
      app.resetFloors();
      showKind();
    }
  },
});
panel.initialize();
followRowHover(byId('panel-content'), STATION_ROWS, (object) => {
  map?.setHovered(object);
  pane.setHovered(object);
});
byId('panel-content').addEventListener('change', ({ target }) => {
  const choice = readFloorChoice(target as HTMLElement);
  if (choice) {
    app.setFloor(choice.level, choice.floor);
    showKind();
    // The panel's next render, already queued, replaces the element.
    requestAnimationFrame(() =>
      byId('panel-content')
        .querySelector<HTMLElement>(floorSelector(choice.level))
        ?.focus({ preventScroll: true })
    );
  }
});

function href(state: PageState): string {
  return app.linkTo(state);
}

/**
 * The map or a diagram, whichever the URL names, on the current focus, with
 * or without the OSM shapes.
 */
function showKind(): void {
  const { focus, kind } = app;
  const inFocus = focusIn(focus);
  const graph = app.graph(focus);
  const shapes = app.shapes(focus) ?? null;
  // What lies within a shape depends on where its floors land.
  map?.show(
    app.entry(focus),
    graph,
    graph &&
      inFocus &&
      spotlightOf(graph, inFocus, focusedShape(focus, shapes)),
    graph && focusedLevel(graph, focus)
  );
  const { shapesShown } = app;
  // The graph has no places to draw a shape at.
  shapesSwitch.classList.toggle('hidden', !shapes || kind === 'graph');
  shapesSwitch.classList.toggle('btn-primary', shapesShown);
  shapesSwitch.setAttribute('aria-pressed', String(shapesShown));
  const drawn = drawnShapes(shapes, shapesShown, focusedShape(focus, shapes));
  map?.setShapes(drawn);
  const data = app.data(focus);
  pane.show({
    // Until its rows are here nothing in it can be clicked.
    station_id:
      focus.type === 'home' ? null : (graph?.station.stop_id ?? focus.station),
    kind,
    rows: graph && graph.rows,
    ...(graph && stationLook(graph.bundle)),
    // Two feeds can have the same stop_id.
    key: graph?.bundle.id,
    focus: inFocus ?? { type: 'station' },
    shapes: drawn,
    notice:
      data.status === 'failed'
        ? t('load.stationFailed', { reason: data.reason })
        : t('load.station'),
  });
  // Its links carry the view.
  panel.queueRender();
}

function pageOf(state: PageState): TreePage {
  const entry = app.entry(state);
  if (!entry) {
    return homePage(stations.values());
  }
  const data = app.data(state);
  const graph = data.status === 'loaded' ? data.graph : null;
  const shapes = app.shapes(state);
  const thing = graph && thingPage(graph, href, state, shapes);
  if (thing) {
    return thing;
  }
  const notice =
    data.status === 'failed'
      ? [
          noticeSection(
            t('load.stationFailed', { reason: data.reason }),
            retryButton()
          ),
        ]
      : data.status === 'loading'
        ? [noticeSection(t('load.station'))]
        : state.type === 'shape'
          ? [noticeSection(t('load.shape', { id: state.shape_id }))]
          : [];
  return stationPage(entry, catalog.bundleUrl(entry), graph, href, {
    notice,
    shapes,
  });
}

/** Everything on the page that depends on the focus. */
function show(state: PageState): void {
  const { breadcrumbs } = app;
  // The row that was pointed at goes with its page.
  map?.setHovered(null);
  pane.setHovered(null);
  pane.cancelEmptyClick();
  document.title =
    state.type === 'home'
      ? t('app.title')
      : pageTitle(breadcrumbs, 'stations.gtfs.zone');
  panel.show(state, breadcrumbs);
  if (state.type === 'home') {
    sheet.close();
  } else {
    sheet.open('half');
  }
  showKind();
  // After the sheet moves, so that the map knows how much of it is covered.
  if (app.cameraFollows) {
    map?.follow();
  }
}

function save(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const saved = document.createElement('a');
  saved.href = url;
  saved.download = name;
  saved.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function downloadBundle(): Promise<void> {
  const entry = app.entry(app.focus);
  if (!entry) {
    return;
  }
  // Browsers ignore `download` on a link to another host.
  try {
    const response = await fetch(catalog.bundleUrl(entry));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    save(await response.blob(), downloadName(entry));
  } catch (error) {
    notify.error(t('load.downloadFailed', { reason: reasonOf(error) }));
  }
}

function downloadShapes(): void {
  const entry = app.entry(app.focus);
  const shapes = app.shapes(app.focus);
  if (entry && shapes) {
    const file = new Blob([JSON.stringify(shapesFile(shapes))], {
      type: 'application/geo+json',
    });
    save(file, `${SHAPES_FILE}-${downloadName(entry)}`);
  }
}

// The manager answers a change of page; this moves the map, also when the
// view is all that changed, and swaps the map for a diagram.
window.addEventListener('hashchange', () => {
  const view = readView(new URLSearchParams(location.hash.slice(1)));
  if (view) {
    map?.jumpTo(view);
  }
  showKind();
});

async function start(): Promise<void> {
  try {
    const index = await catalog.loadIndex();
    stations = new Map(index.map((entry) => [entry.id, entry]));
  } catch (error) {
    console.error('[stations] index failed:', error);
    const reason = t('load.indexFailed', { reason: reasonOf(error) });
    byId('panel-content').innerHTML =
      `<div class="space-y-6">${introHtml()}<p class="text-sm opacity-70">${escapeHtml(reason)}</p></div>`;
    return;
  }
  map?.setStations([...stations.values()]);
  app.start(stations);
  const entries = stationEntries(stations.values());
  const search = new SearchController<PageState | PlacePayload>({
    getGroups: () => searchGroups(entries, app.graph(app.focus)),
    getRemoteEntries: (query, signal) =>
      searchPlaces(query, map?.getCenter() ?? null, signal),
    onSelect: (payload) => {
      if ('kind' in payload) {
        map?.focusPlace(payload);
      } else {
        app.setFocus(payload);
      }
    },
  });
  search.initialize();
  if (app.focus.type === 'home') {
    search.focusAtBoot();
  }
}

void start();
