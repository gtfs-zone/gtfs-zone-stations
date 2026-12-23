/**
 * The one owner of the focus and of the station it is in. web-common's
 * `FocusController` keeps the state and the URL hash; what is added here is
 * the station's bundle, the fallback to a parent that exists, and the map view
 * in the hash.
 */

import type { BreadcrumbItem } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import {
  FocusController,
  type FocusHooks,
} from 'gtfs-zone-web-common/ui/focus-controller';
import {
  PageStateManager,
  sameLocation,
} from 'gtfs-zone-web-common/ui/page-state-manager';
import {
  readKind,
  readShapesShown,
  readView,
  viewParams,
  type MapView,
  type ViewKind,
} from './map-view';
import { pageStateCodec, resolveState, type PageState } from './page-state';
import type { OsmShapes, StationBundle, StationEntry } from './station-catalog';
import { buildGraph, type StationGraph } from './station-graph';
import { readShapes, type StationShapes } from './station-shapes';

/** What is known of the focused station beyond its row in the index. */
export type StationData =
  | { status: 'loading' }
  | { status: 'failed'; reason: string }
  | { status: 'loaded'; graph: StationGraph };

export interface AppStateHooks extends FocusHooks<PageState> {
  onMissing: (id: string, fallback: PageState) => void;
  /** The shapes of the focused station came, after the station itself. */
  onShapes: () => void;
}

export interface StationLoader {
  bundle: LoadBundle;
  /** Null when there are none. */
  shapes: (
    entry: StationEntry,
    signal: AbortSignal
  ) => Promise<OsmShapes | null>;
}

type LoadBundle = (
  entry: StationEntry,
  signal: AbortSignal
) => Promise<StationBundle>;

type Pages = PageStateManager<PageState, BreadcrumbItem<PageState>>;

const LOADING: StationData = { status: 'loading' };

const hashParams = () => new URLSearchParams(window.location.hash.slice(1));
const linkedView = () => readView(hashParams());
const linkedParams = () => {
  const params = hashParams();
  return viewParams(
    readView(params),
    readKind(params),
    readShapesShown(params)
  );
};

function createPages(): Pages {
  // Registered before the manager's own listener, so that the view is the
  // link's when the manager compares and rewrites the hash.
  window.addEventListener('hashchange', () =>
    pages.setFeedParams(linkedParams(), false)
  );
  const pages: Pages = new PageStateManager({
    codec: pageStateCodec,
    enableUrlSync: true,
  });
  return pages;
}

export class AppState extends FocusController<
  PageState,
  BreadcrumbItem<PageState>
> {
  /** Whether the map moves to the focus, or stays where the link put it. */
  cameraFollows = true;

  private entries: ReadonlyMap<string, StationEntry> | null = null;
  private station: {
    id: string;
    data: StationData;
    shapes: StationShapes | null;
    abort: AbortController;
  } | null = null;
  private navigating = false;

  constructor(
    private readonly loader: StationLoader,
    private readonly appHooks: AppStateHooks
  ) {
    super(createPages(), appHooks);
  }

  /** Opens what the hash names, once the index is here to check it against. */
  start(entries: ReadonlyMap<string, StationEntry>): void {
    this.entries = entries;
    this.cameraFollows = !linkedView();
    this.pages.setFeedParams(linkedParams(), false);
    this.adopt(this.pages.pendingStateFromURL());
  }

  entry(state: PageState): StationEntry | null {
    return state.type === 'home'
      ? null
      : (this.entries?.get(state.station) ?? null);
  }

  data(state: PageState): StationData {
    return state.type !== 'home' && this.station?.id === state.station
      ? this.station.data
      : LOADING;
  }

  graph(state: PageState): StationGraph | null {
    const data = this.data(state);
    return data.status === 'loaded' ? data.graph : null;
  }

  /** What OpenStreetMap has at the station, once it is here. */
  shapes(state: PageState): StationShapes | null {
    return state.type !== 'home' && this.station?.id === state.station
      ? this.station.shapes
      : null;
  }

  get shapesShown(): boolean {
    return readShapesShown(this.shownParams());
  }

  /** Changes how the station is looked at, so no history entry. */
  setShapesShown(shown: boolean): void {
    if (this.entries && this.focus.type !== 'home') {
      const view = readView(this.shownParams());
      this.replaceParams(viewParams(view, this.kind, shown));
    }
  }

  /** The drawing that shows the focus; home has the map only. */
  get kind(): ViewKind {
    return this.focus.type === 'home' ? 'map' : readKind(this.shownParams());
  }

  /** Changes the drawing and nothing else, as its own history entry. */
  setKind(kind: ViewKind): void {
    if (this.entries && this.focus.type !== 'home' && kind !== this.kind) {
      const view = readView(this.shownParams());
      this.pages.setFeedParams(viewParams(view, kind, this.shapesShown));
    }
  }

  /** Without the map view, so that a new tab frames what the link names. */
  linkTo(state: PageState): string {
    const params = new URLSearchParams(
      state.type === 'home' ? {} : viewParams(null, this.kind, this.shapesShown)
    );
    for (const [name, value] of pageStateCodec.toParams(state)) {
      params.set(name, value);
    }
    return `#${params}`;
  }

  override setFocus(state: PageState): void {
    if (state.type === 'home') {
      this.dropLook();
    }
    this.navigating = true;
    super.setFocus(state);
    this.navigating = false;
  }

  /** Keeps the view in the hash, on the history entry that is showing. */
  setView(view: MapView): void {
    // Until the index is here the hash still holds the link that was opened.
    if (this.entries) {
      this.replaceParams(viewParams(view, this.kind, this.shapesShown));
    }
  }

  retry(): void {
    this.station = null;
    this.load(this.focus);
    this.repaint();
  }

  protected override emit(to: PageState, from?: PageState): void {
    const { entries } = this;
    if (!entries) {
      return;
    }
    const { state, missing } = resolveState(
      to,
      (id) => entries.has(id),
      this.graph(to)
    );
    if (state.type === 'home') {
      this.dropLook();
    }
    if (state !== to) {
      this.pages.rewrite(() => state);
    }
    if (missing !== null) {
      this.appHooks.onMissing(missing, state);
    }
    if (from && !sameLocation(from, state)) {
      this.cameraFollows = this.navigating || !linkedView();
    }
    this.load(state);
    super.emit(state, from);
  }

  private shownParams(): URLSearchParams {
    return new URLSearchParams(this.pages.getFeedParams());
  }

  /** On the history entry that is showing. */
  private replaceParams(params: Record<string, string>): void {
    this.pages.setFeedParams(params, false);
    this.pages.rewrite((state) => state);
  }

  /** Home has the map only, and nothing on it. */
  private dropLook(): void {
    this.pages.setFeedParams(viewParams(readView(this.shownParams())), false);
  }

  private load(state: PageState): void {
    const entry = this.entry(state);
    if (this.station && this.station.id === entry?.id) {
      return;
    }
    if (!entry) {
      // A loaded station is kept, for the way back to it.
      if (this.station?.data.status !== 'loaded') {
        this.station?.abort.abort();
        this.station = null;
      }
      return;
    }
    this.station?.abort.abort();
    const abort = new AbortController();
    const station = { id: entry.id, data: LOADING, shapes: null, abort };
    this.station = station;
    const finish = (data: StationData) => {
      if (this.station === station) {
        station.data = data;
        this.repaint();
      }
    };
    this.loader.bundle(entry, abort.signal).then(
      (bundle) => {
        finish({ status: 'loaded', graph: buildGraph(bundle) });
        void this.loadShapes(entry, abort.signal);
      },
      (error: unknown) => {
        if (!abort.signal.aborted) {
          console.error('[stations] bundle failed:', error);
          const reason = error instanceof Error ? error.message : String(error);
          finish({ status: 'failed', reason });
        }
      }
    );
  }

  /** The station is complete without them, so a failure is only logged. */
  private async loadShapes(
    entry: StationEntry,
    signal: AbortSignal
  ): Promise<void> {
    try {
      const file = await this.loader.shapes(entry, signal);
      const shapes = file && readShapes(file);
      if (shapes?.shapes.length && this.station?.id === entry.id) {
        this.station.shapes = shapes;
        this.appHooks.onShapes();
      }
    } catch (error) {
      if (!signal.aborted) {
        console.warn('[stations] OSM shapes failed:', error);
      }
    }
  }
}
