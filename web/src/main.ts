// Mounts the shell markup; must stay the first import.
import './shell';
import 'maplibre-gl/dist/maplibre-gl.css';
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
import { stopTypeLabel } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { KeyboardShortcuts } from 'gtfs-zone-web-common/ui/keyboard-shortcuts';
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
import {
  PanelResizer,
  restorePanelWidth,
} from 'gtfs-zone-web-common/ui/panel-resizer';
import {
  SearchController,
  stopMarker,
} from 'gtfs-zone-web-common/ui/search-controller';
import { ThemeController } from 'gtfs-zone-web-common/ui/theme-controller';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { initFieldTooltipPortal } from 'gtfs-zone-web-common/util/tooltip-position';
import { formatHash, parseHash, type ExplorerState } from './hash-state';
import { t } from './i18n/messages';
import { sourceName, stationName } from './labels';
import {
  StationCatalog,
  type StationBundle,
  type StationEntry,
  type StopRow,
} from './station-catalog';
import { renderBundle, renderNotice, renderStation } from './station-details';
import {
  countryKey,
  filterStations,
  foldText,
  sortStations,
  type StationFilters,
} from './station-filter';
import { StationList } from './station-list';
import { StationMap } from './station-map';

/** Holding an arrow key passes stations faster than they are worth loading. */
const LOAD_DELAY_MS = 150;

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
renderDockIcons([['dock-stations', 'browse']]);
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

const catalog = new StationCatalog(
  new URL(__DATA_URL__, document.baseURI).href
);
let state: ExplorerState = parseHash(location.hash);
let stations: StationEntry[] = [];
let entries = new Map<string, StationEntry>();
let list: StationList | null = null;
let bundle: StationBundle | null = null;
let loading: AbortController | null = null;

// Without WebGL the list and the details still work.
let map: StationMap | null = null;
try {
  map = new StationMap('map', {
    view: state.view,
    onSelect: (id) => {
      selectStation(id, 'push');
      // The arrow keys would go on panning the map.
      list?.focus();
    },
    onClear: () => selectStation(null, 'push'),
    onView: (view) => {
      // Until the index is here the hash still holds the link that was opened.
      if (list) {
        setState({ view }, 'replace');
      }
    },
    describeStop,
  });
} catch (error) {
  console.error('[map] failed to start:', error);
  byId('map').innerHTML =
    `<div class="flex h-full items-center justify-center p-6 text-center text-sm opacity-70">${escapeHtml(t('app.noWebgl'))}</div>`;
}
theme.onThemeChange(() => map?.refreshTheme());

if (map) {
  new PanelResizer(appContainer, map);
  byId('auto-zoom-mount').innerHTML = renderAutoZoomControl();
  syncAutoZoomControl(map.autoZoom.isEnabled());
  wireAutoZoomControl(map.autoZoom);
}
const sheet = new BottomSheetController(byId('right-panel'), [
  { id: 'dock-stations' },
  { id: 'dock-map', snap: null, onSelect: () => sheet.close() },
]);
sheet.onSnapChange((covered) => map?.setBottomPadding(covered));
sheet.open('half');

byId('panel-content').innerHTML = `
  <div class="gap-3">
    <section id="stations" class="gap-2"></section>
    <section id="details" class="hidden min-h-0 flex-1 space-y-4 overflow-y-auto md:max-h-[55vh] md:flex-none md:border-t md:border-base-300 md:pt-3"></section>
  </div>`;
const stationsSection = byId('stations');
const details = byId('details');
stationsSection.innerHTML = renderNotice(t('shell.loading'));

function setState(
  change: Partial<ExplorerState>,
  history: 'push' | 'replace'
): void {
  state = { ...state, ...change };
  const url = `${location.pathname}${location.search}${formatHash(state)}`;
  if (history === 'push') {
    window.history.pushState(null, '', url);
  } else {
    window.history.replaceState(null, '', url);
  }
}

function describeStop(stop: StopRow): string {
  const type = Number(stop.location_type || 0);
  const level = bundle?.levels.find((row) => row.level_id === stop.level_id);
  const lines = [
    type === 0 ? t('stop.platform') : stopTypeLabel(type),
    stop.platform_code && t('stop.code', { code: stop.platform_code }),
    level && t('stop.level', { name: level.level_name || level.level_id }),
    stop.stop_desc,
    stop.stop_id,
  ].filter(Boolean);
  // A popup is white in the dark theme too.
  return `<div style="color:#111"><strong>${escapeHtml(stop.stop_name || stop.stop_id)}</strong>${lines.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}</div>`;
}

function renderDetails(entry: StationEntry, body: string): void {
  details.innerHTML = renderStation(entry, catalog.bundleUrl(entry), body);
}

/** Shows the station the state names; `fit` also moves the map to it. */
function showStation(fit: boolean): void {
  loading?.abort();
  bundle = null;
  const entry = state.station ? entries.get(state.station) : undefined;
  if (state.station && !entry) {
    notify.warning(t('load.unknownStation', { id: state.station }));
    setState({ station: null, level: null }, 'replace');
  }
  list?.select(entry?.id ?? null);
  map?.select(entry ?? null);
  details.classList.toggle('hidden', !entry);
  stationsSection.classList.toggle('max-md:hidden!', !!entry);
  document.title = entry
    ? `${stationName(entry)} - stations.gtfs.zone`
    : t('app.title');
  if (!entry) {
    return;
  }
  renderDetails(entry, renderNotice(t('load.station')));
  details.scrollTop = 0;
  sheet.open('half');
  const controller = new AbortController();
  loading = controller;
  const { signal } = controller;
  setTimeout(() => {
    if (!signal.aborted) {
      void loadStation(entry, fit, signal);
    }
  }, LOAD_DELAY_MS);
}

async function loadStation(
  entry: StationEntry,
  fit: boolean,
  signal: AbortSignal
): Promise<void> {
  try {
    const loaded = await catalog.loadBundle(entry, signal);
    if (signal.aborted) {
      return;
    }
    bundle = loaded;
    if (!loaded.levels.some(({ level_id }) => level_id === state.level)) {
      setState({ level: null }, 'replace');
    }
    renderDetails(entry, renderBundle(loaded, state.level));
    map?.showBundle(loaded, state.level);
  } catch (error) {
    if (signal.aborted) {
      return;
    }
    console.error('[stations] bundle failed:', error);
    const reason = reasonOf(error);
    renderDetails(entry, renderNotice(t('load.stationFailed', { reason })));
  }
  if (fit) {
    map?.fit();
  }
}

function selectStation(id: string | null, history: 'push' | 'replace'): void {
  if (id !== state.station) {
    setState({ station: id, level: null }, history);
    showStation(true);
  }
}

function selectLevel(level: string | null): void {
  setState({ level }, 'replace');
  map?.setLevel(level);
  const entry = state.station && entries.get(state.station);
  if (entry && bundle) {
    const { scrollTop } = details;
    renderDetails(entry, renderBundle(bundle, level));
    details.scrollTop = scrollTop;
  }
}

function applyFilters(filters: StationFilters): void {
  const shown = filterStations(stations, filters);
  list?.show(shown);
  map?.setStations(shown);
}

async function download(link: HTMLAnchorElement): Promise<void> {
  try {
    const response = await fetch(link.href);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const url = URL.createObjectURL(await response.blob());
    const saved = document.createElement('a');
    saved.href = url;
    saved.download = link.download;
    saved.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (error) {
    notify.error(t('load.downloadFailed', { reason: reasonOf(error) }));
  }
}

details.addEventListener('click', (event) => {
  const target = event.target as Element;
  const link = target.closest<HTMLAnchorElement>('[data-download]');
  const level = target.closest<HTMLElement>('[data-level-button]');
  if (link) {
    // Browsers ignore `download` on a link to another host.
    event.preventDefault();
    void download(link);
  } else if (target.closest('[data-close]')) {
    selectStation(null, 'push');
  } else if (level) {
    selectLevel(level.dataset.level ?? null);
  }
});

/** The arrow keys belong to the list unless another control uses them. */
function listHasKeys(): boolean {
  const active = document.activeElement;
  return (
    active === list?.searchInput ||
    !active?.closest('input, select, textarea, #map, [contenteditable]')
  );
}

function move(step: number, event?: Event): void {
  const next = list?.neighbour(step);
  event?.preventDefault();
  if (next) {
    // One history entry per row passed would bury the page before.
    selectStation(next.id, 'replace');
  }
}

new KeyboardShortcuts(
  [
    {
      keys: 'up',
      description: t('shell.moveUp'),
      allowInInputFields: true,
      handler: (event) => move(-1, event),
    },
    {
      keys: 'down',
      description: t('shell.moveDown'),
      allowInInputFields: true,
      handler: (event) => move(1, event),
    },
  ],
  listHasKeys
).initialize();

window.addEventListener('hashchange', () => {
  const next = parseHash(location.hash);
  const before = state;
  state = next;
  if (!list) {
    return;
  }
  if (JSON.stringify(next.filters) !== JSON.stringify(before.filters)) {
    list.setFilters(next.filters);
    applyFilters(next.filters);
  }
  if (next.station !== before.station) {
    showStation(!next.view);
  } else if (next.level !== before.level) {
    selectLevel(next.level);
  }
  if (next.view) {
    map?.jumpTo(next.view);
  }
});

function startSearch(): void {
  const searchable = stations.map((entry) => ({
    payload: entry.id as string | PlacePayload,
    icon: stopMarker(1),
    primary: stationName(entry),
    secondary: sourceName(entry),
    haystack: `${entry.name} ${foldText(entry.name)} ${sourceName(entry)}`,
  }));
  new SearchController<string | PlacePayload>({
    getGroups: () => [{ label: t('shell.stations'), entries: searchable }],
    getRemoteEntries: (query, signal) =>
      searchPlaces(query, map?.getCenter() ?? null, signal),
    onSelect: (payload) => {
      if (typeof payload === 'string') {
        selectStation(payload, 'push');
      } else {
        map?.focusPlace(payload);
      }
    },
  }).initialize();
}

async function start(): Promise<void> {
  try {
    stations = sortStations(await catalog.loadIndex());
  } catch (error) {
    console.error('[stations] index failed:', error);
    stationsSection.innerHTML = renderNotice(
      t('load.indexFailed', { reason: reasonOf(error) })
    );
    return;
  }
  entries = new Map(stations.map((entry) => [entry.id, entry]));
  const { country } = state.filters;
  if (country && !stations.some((entry) => countryKey(entry) === country)) {
    state = { ...state, filters: { ...state.filters, country: null } };
  }
  list = new StationList(stationsSection, {
    stations,
    filters: state.filters,
    onFilter: (filters) => {
      setState({ filters }, 'replace');
      applyFilters(filters);
    },
    onSelect: (id) => selectStation(id, 'push'),
  });
  applyFilters(state.filters);
  startSearch();
  if (state.station) {
    showStation(!state.view);
  }
}

void start();
