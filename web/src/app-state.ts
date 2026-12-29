/**
 * The one owner of the focus and of the station it is in. web-common's
 * `FocusController` keeps the state and the URL hash; what is added here is
 * the station's bundle, the fallback to a parent that exists, and the map view
 * in the hash.
 */

import type { OsmFeatures } from 'gtfs-zone-web-common/gtfs/station/osm-cells';
import type {
  StationBundle,
  StationEntry,
} from 'gtfs-zone-web-common/gtfs/station/station-catalog';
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
  chooseFloor,
  guessFloors,
  moveShapes,
  withChoices,
  type FloorChoices,
} from 'gtfs-zone-web-common/gtfs/station/floor-match';
import { levelIndex } from 'gtfs-zone-web-common/gtfs/station/station-graph';
import {
  viewInParams,
  type ViewKind,
} from 'gtfs-zone-web-common/gtfs/station/station-views';
import {
  floorsParam,
  readFloors,
  readShapesShown,
  readView,
  viewParams,
  type MapView,
} from './map-view';
import { pageStateCodec, resolveState, type PageState } from './page-state';
import {
  publishedGraph,
  publishedShapes,
  type PublishedGraph,
  type PublishedShapes,
} from './published-station';

/** What is known of the focused station beyond its row in the index. */
export type StationData =
  | { status: 'loading' }
  | { status: 'failed'; reason: string }
  | { status: 'loaded'; graph: PublishedGraph };

export interface AppStateHooks extends FocusHooks<PageState> {
  /** `failed` when the id may exist, but what would tell did not load. */
  onMissing: (id: string, fallback: PageState, failed: boolean) => void;
  /** The shapes of the focused station came, after the station itself. */
  onShapes: () => void;
}

export interface StationLoader {
  bundle: LoadBundle;
  /** Everything OpenStreetMap has around the station, and more. */
  shapes: (graph: PublishedGraph, signal: AbortSignal) => Promise<OsmFeatures>;
}

type LoadBundle = (
  entry: StationEntry,
  signal: AbortSignal
) => Promise<StationBundle>;

type Pages = PageStateManager<PageState, BreadcrumbItem<PageState>>;

const NO_CHOICES: FloorChoices = new Map();

const LOADING: StationData = { status: 'loading' };

const hashParams = () => new URLSearchParams(window.location.hash.slice(1));
const linkedView = () => readView(hashParams());
const linkedParams = () => {
  const params = hashParams();
  return viewParams(
    readView(params),
    viewInParams(params),
    readShapesShown(params),
    readFloors(params)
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
    /** Undefined until it is known whether there are any. */
    shapes: PublishedShapes | null | undefined;
    /** Where OSM's floors land unless the reader says otherwise. */
    guess: ReadonlyMap<number, number>;
    /** By the reader's choices: the drawings compare the object. */
    moved: Map<string, PublishedShapes>;
    shapesFailed: boolean;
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

  graph(state: PageState): PublishedGraph | null {
    const data = this.data(state);
    return data.status === 'loaded' ? data.graph : null;
  }

  /**
   * What OpenStreetMap has at the station, on the feed's floors; undefined
   * until that is known.
   */
  shapes(state: PageState): PublishedShapes | null | undefined {
    if (state.type === 'home') {
      return null;
    }
    if (this.station?.id !== state.station) {
      return undefined;
    }
    const { shapes, data, guess, moved } = this.station;
    if (!shapes || data.status !== 'loaded') {
      return shapes;
    }
    const { floors } = this;
    const key = floorsParam(floors);
    let result = moved.get(key);
    if (!result) {
      const landed = withChoices(guess, floors, levelIndexes(data.graph));
      moved.set(key, (result = moveShapes(shapes, landed)));
    }
    return result;
  }

  get shapesShown(): boolean {
    return readShapesShown(this.shownParams());
  }

  /** Changes how the station is looked at, so no history entry. */
  setShapesShown(shown: boolean): void {
    if (this.entries && this.focus.type !== 'home') {
      this.replaceParams(this.lookWith({ shown }));
    }
  }

  /** Where the reader puts OSM's floors; the others are left to the data. */
  get floors(): FloorChoices {
    return readFloors(this.shownParams());
  }

  /**
   * Has one OSM floor on a level of the feed, or none with null. Changes how
   * the station is looked at, so no history entry.
   */
  setFloor(level: number, floor: number | null): void {
    const shapes = this.shapes(this.focus);
    if (shapes && this.station) {
      const { guess } = this.station;
      this.setFloors(chooseFloor(shapes.floors, guess, level, floor));
    }
  }

  /** Leaves all of OSM's floors to the data again. */
  resetFloors(): void {
    this.setFloors(NO_CHOICES);
  }

  /** The drawing that shows the focus; home has the map only. */
  get kind(): ViewKind {
    return this.focus.type === 'home'
      ? 'map'
      : viewInParams(this.shownParams());
  }

  /** Changes the drawing and nothing else, as its own history entry. */
  setKind(kind: ViewKind): void {
    if (this.entries && this.focus.type !== 'home' && kind !== this.kind) {
      this.pages.setFeedParams(this.lookWith({ kind }));
    }
  }

  /** Without the map view, so that a new tab frames what the link names. */
  linkTo(state: PageState): string {
    const params = new URLSearchParams(
      state.type === 'home'
        ? {}
        : this.lookWith({
            view: null,
            floors: this.isElsewhere(state) ? NO_CHOICES : this.floors,
          })
    );
    for (const [name, value] of pageStateCodec.toParams(state)) {
      params.set(name, value);
    }
    return `#${params}`;
  }

  override setFocus(state: PageState): void {
    if (state.type === 'home') {
      this.dropLook();
    } else if (this.isElsewhere(state)) {
      this.pages.setFeedParams(this.lookWith({ floors: NO_CHOICES }), false);
    }
    this.navigating = true;
    super.setFocus(state);
    this.navigating = false;
  }

  /** Keeps the view in the hash, on the history entry that is showing. */
  setView(view: MapView): void {
    // Until the index is here the hash still holds the link that was opened.
    if (this.entries) {
      this.replaceParams(this.lookWith({ view }));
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
      this.graph(to),
      this.shapes(to)
    );
    if (state.type === 'home') {
      this.dropLook();
    }
    if (state !== to) {
      this.pages.rewrite(() => state);
    }
    if (missing !== null) {
      const failed = to.type === 'shape' && Boolean(this.station?.shapesFailed);
      this.appHooks.onMissing(missing, state, failed);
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

  /** Whether a state is in another station than the focus. */
  private isElsewhere(state: PageState): boolean {
    const { focus } = this;
    return (
      state.type === 'home' ||
      focus.type === 'home' ||
      state.station !== focus.station
    );
  }

  /** The parameters beside the focus, with some of them changed. */
  private lookWith({
    view = readView(this.shownParams()),
    kind = this.kind,
    shown = this.shapesShown,
    floors = this.floors,
  }: {
    view?: MapView | null;
    kind?: ViewKind;
    shown?: boolean;
    floors?: FloorChoices;
  }): Record<string, string> {
    return viewParams(view, kind, shown, floors);
  }

  private setFloors(floors: FloorChoices): void {
    if (this.entries && this.focus.type !== 'home') {
      this.replaceParams(this.lookWith({ floors }));
    }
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
    const station = {
      id: entry.id,
      data: LOADING,
      shapes: undefined,
      guess: new Map(),
      moved: new Map(),
      shapesFailed: false,
      abort,
    };
    this.station = station;
    const finish = (data: StationData) => {
      if (this.station === station) {
        station.data = data;
        this.repaint();
      }
    };
    this.loader.bundle(entry, abort.signal).then(
      (bundle) => {
        const graph = publishedGraph(bundle);
        finish({ status: 'loaded', graph });
        void this.loadShapes(graph, abort.signal);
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
    graph: PublishedGraph,
    signal: AbortSignal
  ): Promise<void> {
    let shapes: PublishedShapes | null = null;
    let guess: ReadonlyMap<number, number> = new Map();
    let failed = false;
    try {
      shapes = publishedShapes(graph, await this.loader.shapes(graph, signal));
      guess = guessFloors(graph, shapes.shapes);
    } catch (error) {
      if (!signal.aborted) {
        console.warn('[stations] OSM shapes failed:', error);
      }
      failed = true;
    }
    if (signal.aborted || !this.station) {
      return;
    }
    this.station.shapes = shapes?.shapes.length ? shapes : null;
    this.station.guess = guess;
    this.station.shapesFailed = failed;
    if (this.focus.type === 'shape') {
      this.repaint();
    } else if (this.station.shapes) {
      this.appHooks.onShapes();
    }
  }
}

const levelIndexes = ({ bundle }: PublishedGraph): ReadonlySet<number> =>
  new Set(
    bundle.levels.flatMap((level) => {
      const index = levelIndex(level);
      return index === null ? [] : [index];
    })
  );
