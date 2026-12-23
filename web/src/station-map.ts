/** The map: every station as a point, and the selected one drawn. */

import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type CircleLayerSpecification,
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LngLat,
  type MapGeoJSONFeature,
  type MapMouseEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  buildStopCoordResolver,
  hasValidCoords,
} from 'gtfs-zone-web-common/gtfs/stop-coords';
import { AutoZoom } from 'gtfs-zone-web-common/map/auto-zoom';
import {
  BasemapControl,
  initialMapStyle,
  onBasemapChanged,
  type MapAppearance,
} from 'gtfs-zone-web-common/map/basemap-control';
import {
  DEFAULT_BASEMAP,
  MAP_MAX_ZOOM,
} from 'gtfs-zone-web-common/map/basemap-styles';
import { onMapClick } from 'gtfs-zone-web-common/map/click-away';
import { fitPadding } from 'gtfs-zone-web-common/map/fit-padding';
import {
  SearchPlaceMarker,
  type PlacePayload,
} from 'gtfs-zone-web-common/map/place-search';
import {
  buildStationInternals,
  PATHWAYS_CLICKAREA_LAYER,
  PATHWAYS_ICONS_LAYER,
  PATHWAYS_SOURCE,
  STATION_INTERNALS_LAYERS,
  StationInternalsLayers,
} from 'gtfs-zone-web-common/map/station-internals';
import {
  focusHaloPaint,
  focusRingPaint,
  focusTopPaint,
  stationDotPaint,
  STOP_FOCUS_HALO_LAYER,
  STOP_FOCUS_RING_LAYER,
  STOP_FOCUS_TOP_LAYER,
  stopFillColor,
  stopsBackgroundLayout,
  stopsBackgroundPaint,
  type StopStyleOptions,
} from 'gtfs-zone-web-common/map/stop-layer-style';
import {
  extendBBox,
  fittableBounds,
  fittablePoint,
  type BBox,
} from 'gtfs-zone-web-common/util/bbox';
import {
  clearThemeColorCache,
  resolveThemeColor,
} from 'gtfs-zone-web-common/util/theme-color';
import { shapeTip } from 'gtfs-zone-web-common/gtfs/station/station-labels';
import { pickShape } from 'gtfs-zone-web-common/gtfs/station/shape-relations';
import type { StationGraph } from 'gtfs-zone-web-common/gtfs/station/station-graph';
import {
  linesOf,
  type StationShape,
  type StationShapes,
} from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import {
  NO_SPOTLIGHT,
  type Spotlight,
} from 'gtfs-zone-web-common/gtfs/station/spotlight';
import {
  addBuildings,
  BUILDINGS_LAYER,
  buildingsOpacity,
  removeBuildings,
} from './buildings';
import { MapTip } from './map-tip';
import type { MapView, Tilt } from './map-view';
import {
  addShapes,
  setShapes,
  setShapesAccent,
  setShapesFocus,
  SHAPE_HIT_LAYERS,
  SHAPES_FILL_LAYER,
  SHAPES_SOURCE,
  type Ground,
} from './shapes-map';
import type { StationEntry } from './station-catalog';

const APPEARANCE_KEY = 'stations.map.appearance';

const STATIONS_SOURCE = 'stations';
const POINTS_LAYER = 'station-points';
const STOPS_SOURCE = 'station-stops';
const STOPS_LAYER = 'station-stops';
const STATION_DOT_LAYER = 'station-stops-dot';

/** Beyond this many pathways they are drawn thin and see-through. */
const CROWDED = 500;
const STATION_ZOOM = 17;
const FIT_MAX_ZOOM = 18.5;
/** Below this a node is too close to its neighbours to tell them apart. */
const READABLE_ZOOM = 16;
const FIT_DURATION_MS = 900;
const BUILDINGS_PITCH = 50;
const FLAT: Tilt = { bearing: 0, pitch: 0 };

/** How much of its opacity a dimmed row keeps. */
const DIMMED = 0.12;
/** What web-common's casing adds to the line it surrounds. */
const CASING_PX = 3.5;
const STOP_BACKGROUND = '#ffffff';

const LIT = ['boolean', ['feature-state', 'lit'], false];
const FOCUSED = ['boolean', ['feature-state', 'focused'], false];

/** What answers a click; whatever is not a shape wins over the shapes. */
const HIT_LAYERS = [
  STOPS_LAYER,
  PATHWAYS_CLICKAREA_LAYER,
  POINTS_LAYER,
  ...SHAPE_HIT_LAYERS,
];
/** Half the width of the box around the pointer that is searched. */
const HIT_PX = 4;

const EMPTY: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

type CirclePaint = CircleLayerSpecification['paint'];

export interface StationMapOptions {
  view: MapView | null;
  onStation: (id: string) => void;
  /** A stop of the station shown. */
  onStop: (stopId: string) => void;
  /** A drawn pathway of the station shown. */
  onPathway: (pathwayId: string) => void;
  /** A drawn OSM shape. */
  onShape: (shapeId: string) => void;
  onEmpty: () => void;
  /** The map came to rest somewhere else. */
  onView: (view: MapView) => void;
}

function byZoom(...stops: Array<[zoom: number, value: number]>) {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...stops.flat(),
  ] as unknown as ExpressionSpecification;
}

function storedAppearance(): Partial<MapAppearance> {
  try {
    return JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function storeAppearance(appearance: MapAppearance): void {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
  } catch {
    // Without storage the choice lasts until the next load.
  }
}

export class StationMap {
  readonly autoZoom = new AutoZoom(() => this.fit());

  private readonly map: MapLibreMap;
  private readonly internals: StationInternalsLayers;
  private readonly place: SearchPlaceMarker;
  private readonly basemaps: BasemapControl;
  private ready = false;
  private stations: GeoJSON.FeatureCollection = EMPTY;
  private stops: GeoJSON.FeatureCollection = EMPTY;
  private places = new Map<string, [number, number]>();
  private entry: StationEntry | null = null;
  private graph: StationGraph | null = null;
  private spotlight = NO_SPOTLIGHT;
  private shapes: StationShapes | null = null;
  private hovered: string | null = null;
  private readonly tip: MapTip;
  /** The `level_index` whose shapes stay while the others fade. */
  private level: number | null = null;
  private bottomPadding = 0;
  private buildings: boolean;
  /** Where the camera is turning to, for a move that interrupts it. */
  private turning: Tilt | null = null;

  constructor(
    container: string,
    private readonly options: StationMapOptions
  ) {
    const appearance = storedAppearance();
    const { view } = options;
    // maplibre looks for its worker beside its own module, which Vite moves.
    setWorkerUrl(maplibreWorkerUrl);
    this.map = new MapLibreMap({
      container,
      style: initialMapStyle(appearance),
      center: view ? [view.lon, view.lat] : [0, 30],
      zoom: view?.zoom ?? 2,
      ...view?.tilt,
      maxZoom: MAP_MAX_ZOOM,
    });
    this.map.addControl(new NavigationControl(), 'bottom-left');
    this.buildings = Boolean(view?.tilt);
    this.basemaps = new BasemapControl(this.map, {
      initial: appearance,
      onAppearanceChange: storeAppearance,
    });
    this.internals = new StationInternalsLayers(this.map, {
      fadeMin: 0,
      fadeMax: 1,
      groundBefore: () => STOP_FOCUS_HALO_LAYER,
      pathwaysBefore: () => STOP_FOCUS_HALO_LAYER,
      clickable: true,
    });
    this.place = new SearchPlaceMarker(this.map);

    this.map.once('load', () => {
      this.ready = true;
      this.addLayers();
    });
    onBasemapChanged(this.map, () => {
      this.addLayers();
      this.place.redraw();
    });
    this.map.on('moveend', () => {
      const { lng, lat } = this.map.getCenter().wrap();
      this.turning = null;
      options.onView({
        zoom: this.map.getZoom(),
        lat,
        lon: lng,
        ...(this.buildings ? { tilt: this.tilt() } : {}),
      });
    });
    this.tip = new MapTip(this.map.getContainer());
    this.listenToHover();
    onMapClick(this.map, {
      layers: HIT_LAYERS,
      radiusPx: HIT_PX,
      onFeature: (features, { lngLat }) => this.onFeatures(features, lngLat),
      onEmpty: ({ originalEvent }) => {
        this.place.clear();
        // A double click zooms in; only its first click counts.
        if (originalEvent.detail < 2) {
          options.onEmpty();
        }
      },
    });
  }

  setStations(stations: readonly StationEntry[]): void {
    this.stations = {
      type: 'FeatureCollection',
      features: stations.flatMap(({ id, lat, lon }) =>
        lat === null || lon === null
          ? []
          : [
              {
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: [lon, lat] },
                properties: { id },
              },
            ]
      ),
    };
    this.source(STATIONS_SOURCE)?.setData(this.stations);
  }

  /** Draws the station's insides, once they are here, and lights the focus. */
  show(
    entry: StationEntry | null,
    graph: StationGraph | null,
    spotlight: Spotlight | null,
    level: number | null
  ): void {
    this.entry = entry;
    this.level = level;
    this.spotlight = spotlight ?? NO_SPOTLIGHT;
    if (graph !== this.graph) {
      this.graph = graph;
      this.draw();
    }
    this.paint();
  }

  /** Draws what OpenStreetMap has at the station, or nothing of it. */
  setShapes(shapes: StationShapes | null): void {
    if (shapes !== this.shapes) {
      this.shapes = shapes;
      this.hover(null);
      setShapes(this.map, shapes);
    }
  }

  /** Moves to the focus, unless it can be read where the map is. */
  follow(): void {
    const box = this.focusBounds();
    if (this.spotlight.lit && box && this.isReadable(box)) {
      return;
    }
    this.fit();
  }

  private fit(): void {
    const corners = fittableBounds(this.focusBounds());
    const padding = this.padding();
    // A fit turns the map north unless it is told the bearing.
    const tilt = this.turning ?? (this.buildings ? this.tilt() : null);
    if (corners) {
      this.autoZoom.fitBounds(this.map, new LngLatBounds(corners), {
        padding,
        maxZoom: FIT_MAX_ZOOM,
        ...tilt,
        duration: FIT_DURATION_MS,
      });
      return;
    }
    const { lon, lat } = this.entry ?? { lon: null, lat: null };
    const center =
      lon === null || lat === null ? null : fittablePoint([lon, lat]);
    if (center) {
      this.autoZoom.flyTo(this.map, {
        center,
        zoom: STATION_ZOOM,
        padding,
        ...tilt,
        duration: FIT_DURATION_MS,
      });
    }
  }

  jumpTo({ zoom, lat, lon, tilt }: MapView): void {
    const turn = tilt ?? (this.buildings ? FLAT : {});
    this.showBuildings(Boolean(tilt));
    this.map.jumpTo({ center: [lon, lat], zoom, ...turn });
  }

  /** Raises the buildings and tilts the map to see them, or lays it flat. */
  setBuildings(on: boolean): void {
    this.showBuildings(on);
    const turning = on
      ? { bearing: this.map.getBearing(), pitch: BUILDINGS_PITCH }
      : FLAT;
    // Set after the call, whose interruption of a running move clears it.
    this.map.easeTo(turning);
    this.turning = this.map.isMoving() ? turning : null;
  }

  focusPlace(place: PlacePayload): void {
    if (this.ready) {
      this.place.focus(place, this.padding());
    }
  }

  getCenter(): { lng: number; lat: number } {
    return this.map.getCenter();
  }

  /** Height of the map that the phone's bottom sheet covers. */
  setBottomPadding(pixels: number): void {
    this.bottomPadding = pixels;
  }

  resizeNow(): void {
    this.map.resize();
  }

  forceMapResize(): void {
    this.map.resize();
  }

  /** Repaints what takes its color from the theme. */
  refreshTheme(): void {
    clearThemeColorCache();
    if (this.ready) {
      const accent = this.accent();
      setShapesAccent(this.map, accent);
      if (this.map.getLayer(POINTS_LAYER)) {
        this.map.setPaintProperty(POINTS_LAYER, 'circle-color', accent);
        this.map.setPaintProperty(
          STOP_FOCUS_HALO_LAYER,
          'circle-color',
          accent
        );
        this.map.setPaintProperty(
          STOP_FOCUS_RING_LAYER,
          'circle-stroke-color',
          accent
        );
        const fill = stopFillColor(accent, STOP_BACKGROUND);
        for (const layer of [STOPS_LAYER, STOP_FOCUS_TOP_LAYER]) {
          this.map.setPaintProperty(layer, 'circle-color', fill);
        }
      }
    }
  }

  private tilt(): Tilt {
    return { bearing: this.map.getBearing(), pitch: this.map.getPitch() };
  }

  private ground(): Ground {
    const { basemap } = this.basemaps.getAppearance();
    if (basemap === 'satellite') {
      return 'image';
    }
    const dark =
      basemap === 'dark' ||
      (basemap === DEFAULT_BASEMAP &&
        document.documentElement.dataset.theme === 'dark');
    return dark ? 'dark' : 'light';
  }

  private showBuildings(on: boolean): void {
    this.buildings = on;
    if (!on) {
      removeBuildings(this.map);
    } else if (this.ready && this.map.getLayer(POINTS_LAYER)) {
      const dark = this.ground() === 'dark';
      addBuildings(this.map, SHAPES_FILL_LAYER, dark, this.entry !== null);
    }
  }

  private padding() {
    // A fit whose padding leaves no room does not move the map at all.
    const covered = Math.min(
      this.bottomPadding,
      this.map.getContainer().clientHeight / 2
    );
    return fitPadding(this.map, 40, covered);
  }

  private accent(): string {
    return resolveThemeColor('--color-primary', '#3b82f6');
  }

  private source(id: string): GeoJSONSource | undefined {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  /** The shape that is meant, unless something of the source is there too. */
  private shapeAt(
    features: readonly MapGeoJSONFeature[],
    { lng, lat }: LngLat
  ): StationShape | null {
    if (features.some(({ source }) => source !== SHAPES_SOURCE)) {
      return null;
    }
    const ids = new Set(features.map(({ properties }) => properties.id));
    const near = this.shapes?.shapes.filter(({ id }) => ids.has(id)) ?? [];
    return pickShape(near, { lon: lng, lat }, this.level);
  }

  private listenToHover(): void {
    const { map } = this;
    // A tap also moves the mouse, and would leave its tip behind.
    if (!window.matchMedia('(hover: hover)').matches) {
      return;
    }
    map.on('mousemove', (event: MapMouseEvent) => {
      const { point, lngLat, originalEvent } = event;
      const layers = HIT_LAYERS.filter((id) => map.getLayer(id));
      if (
        !this.shapes ||
        originalEvent.buttons ||
        originalEvent.target !== map.getCanvas() ||
        !layers.length
      ) {
        this.hover(null);
        return;
      }
      const found = map.queryRenderedFeatures(
        [
          [point.x - HIT_PX, point.y - HIT_PX],
          [point.x + HIT_PX, point.y + HIT_PX],
        ],
        { layers }
      );
      this.hover(this.shapeAt(found, lngLat), point);
    });
    map.on('mouseout', () => this.hover(null));
    map.on('movestart', () => this.hover(null));
  }

  private hover(shape: StationShape | null, at = { x: 0, y: 0 }): void {
    const id = shape?.id ?? null;
    if (id !== this.hovered) {
      const { map, hovered: before } = this;
      const source = SHAPES_SOURCE;
      this.hovered = id;
      if (map.getSource(source)) {
        if (before !== null) {
          map.removeFeatureState({ source, id: before }, 'hovered');
        }
        if (id !== null) {
          map.setFeatureState({ source, id }, { hovered: true });
        }
      }
    }
    if (shape) {
      this.tip.show(shapeTip(shape).join('\n'), at);
    } else {
      this.tip.hide();
    }
  }

  private onFeatures(features: MapGeoJSONFeature[], at: LngLat): void {
    const shape = this.shapeAt(features, at);
    if (shape) {
      this.options.onShape(shape.id);
      return;
    }
    const own = features.find(({ source }) => source !== SHAPES_SOURCE);
    if (own) {
      this.onFeature(own);
    }
  }

  private onFeature({ layer, properties }: MapGeoJSONFeature): void {
    if (layer.id === STOPS_LAYER) {
      this.options.onStop(properties.stop_id);
    } else if (layer.id === PATHWAYS_CLICKAREA_LAYER) {
      this.options.onPathway(properties.pathway_id);
    } else {
      this.options.onStation(properties.id);
    }
  }

  /** Around the focus and its neighbours, or the whole station. */
  private focusBounds(): BBox | null {
    const nodes = this.spotlight.lit?.nodes ?? this.places.keys();
    let box: BBox | null = null;
    for (const id of nodes) {
      const at = this.places.get(id);
      box = at ? extendBBox(box, at[0], at[1]) : box;
    }
    const { shape: id } = this.spotlight;
    const shape = this.shapes?.shapes.find((each) => each.id === id);
    for (const [lon, lat] of shape ? linesOf(shape.geometry).flat() : []) {
      box = extendBBox(box, lon, lat);
    }
    return box;
  }

  private isReadable([west, south, east, north]: BBox): boolean {
    if (this.map.getZoom() < READABLE_ZOOM) {
      return false;
    }
    const { clientWidth, clientHeight } = this.map.getContainer();
    const { top = 0, right = 0, bottom = 0, left = 0 } = this.padding();
    const corners: Array<[number, number]> = [
      [west, south],
      [west, north],
      [east, south],
      [east, north],
    ];
    return corners.every((corner) => {
      const { x, y } = this.map.project(corner);
      return (
        x >= left &&
        x <= clientWidth - right &&
        y >= top &&
        y <= clientHeight - bottom
      );
    });
  }

  private draw(): void {
    const stops = this.graph?.rows.stops ?? [];
    const pathways = this.graph?.connections.map(({ row }) => row) ?? [];
    const resolve = buildStopCoordResolver(stops, pathways);
    const features: GeoJSON.Feature[] = [];
    this.places = new Map();
    for (const stop of stops) {
      const at = resolve(stop.stop_id);
      if (!at) {
        continue;
      }
      this.places.set(stop.stop_id, at);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: at },
        properties: {
          stop_id: stop.stop_id,
          location_type: Number(stop.location_type || 0),
          has_own_coords: hasValidCoords(stop),
        },
      });
    }
    this.stops = { type: 'FeatureCollection', features };
    this.source(STOPS_SOURCE)?.setData(this.stops);
    this.internals.setData(buildStationInternals(stops, pathways, resolve));
    this.internals.setExpandedStation(this.graph?.station.stop_id ?? null);
  }

  /** Marks the lit and the focused rows, which every paint below reads. */
  private mark(): void {
    const { map } = this;
    const { node, pathway, shape, lit } = this.spotlight;
    const marks = [
      { source: STOPS_SOURCE, ids: lit?.nodes, focused: node },
      { source: PATHWAYS_SOURCE, ids: lit?.pathways, focused: pathway },
      { source: SHAPES_SOURCE, ids: undefined, focused: shape },
    ];
    for (const { source, ids, focused } of marks) {
      map.removeFeatureState({ source });
      for (const id of ids ?? []) {
        map.setFeatureState({ source, id }, { lit: true });
      }
      if (focused !== null) {
        map.setFeatureState({ source, id: focused }, { focused: true });
      }
    }
    if (this.hovered !== null) {
      map.setFeatureState(
        { source: SHAPES_SOURCE, id: this.hovered },
        { hovered: true }
      );
    }
  }

  private paint(): void {
    if (!this.ready || !this.map.getLayer(STOPS_LAYER)) {
      return;
    }
    this.mark();
    const { map } = this;
    if (map.getLayer(BUILDINGS_LAYER)) {
      map.setPaintProperty(
        BUILDINGS_LAYER,
        'fill-extrusion-opacity',
        buildingsOpacity(this.entry !== null)
      );
    }
    setShapesFocus(map, this.level, this.spotlight.shape);
    const { lit } = this.spotlight;
    const crowded = (this.graph?.connections.length ?? 0) > CROWDED;
    const litCrowded = lit ? lit.pathways.size > CROWDED : crowded;
    const when = (on: number, off: number) =>
      (lit ? ['case', LIT, on, off] : on) as unknown as ExpressionSpecification;
    const width = [
      'case',
      FOCUSED,
      6,
      LIT,
      litCrowded ? 1.2 : 3,
      crowded ? 1.2 : 3,
    ] as unknown as ExpressionSpecification;
    const casing = when(litCrowded ? 0 : 0.8, crowded ? 0 : 0.8 * DIMMED);
    const core = when(litCrowded ? 0.45 : 1, crowded ? 0.05 : DIMMED);
    for (const layer of STATION_INTERNALS_LAYERS) {
      if (!map.getLayer(layer)) {
        continue;
      }
      if (layer.startsWith('pathways-casing')) {
        map.setPaintProperty(layer, 'line-opacity', casing);
        map.setPaintProperty(layer, 'line-width', ['+', width, CASING_PX]);
      } else if (layer.startsWith('pathways-core')) {
        map.setPaintProperty(layer, 'line-opacity', core);
        map.setPaintProperty(layer, 'line-width', width);
      }
    }
    // Icons of dimmed pathways would still take the room of the lit ones.
    const icons = PATHWAYS_ICONS_LAYER;
    const notStub = ['!=', ['get', 'is_stub'], true];
    map.setFilter(
      icons,
      (lit
        ? [
            'all',
            notStub,
            ['in', ['get', 'pathway_id'], ['literal', [...lit.pathways]]],
          ]
        : notStub) as FilterSpecification
    );
    map.setLayoutProperty(icons, 'icon-allow-overlap', !litCrowded);
    map.setLayoutProperty(icons, 'icon-ignore-placement', !litCrowded);
    const stops = when(1, DIMMED);
    for (const layer of [STOPS_LAYER, STATION_DOT_LAYER]) {
      map.setPaintProperty(layer, 'circle-opacity', stops);
      map.setPaintProperty(layer, 'circle-stroke-opacity', stops);
    }
    // The selected station's point would show through its own stops.
    map.setFilter(POINTS_LAYER, [
      '!=',
      ['get', 'id'],
      this.entry && this.places.size ? this.entry.id : '',
    ]);
  }

  /** Adds every source and layer; a basemap change drops them all. */
  private addLayers(): void {
    const { map } = this;
    if (!this.ready || map.getLayer(STOPS_LAYER)) {
      return;
    }
    const accent = this.accent();
    map.addSource(STATIONS_SOURCE, { type: 'geojson', data: this.stations });
    map.addSource(STOPS_SOURCE, {
      type: 'geojson',
      data: this.stops,
      promoteId: 'stop_id',
    });
    map.addLayer({
      id: POINTS_LAYER,
      type: 'circle',
      source: STATIONS_SOURCE,
      paint: {
        'circle-color': accent,
        'circle-radius': byZoom([2, 2], [6, 3.2], [10, 5], [14, 7]),
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': byZoom([2, 0.3], [6, 0.8], [10, 1.5]),
      },
    });
    addShapes(map, POINTS_LAYER, this.ground(), accent);
    setShapes(map, this.shapes);
    const shown = ['literal', 1] as unknown as ExpressionSpecification;
    const style: StopStyleOptions = {
      accent,
      backgroundColor: STOP_BACKGROUND,
      strokeColor: '#37474f',
      strokeWidth: 2,
      radius: 5.5,
    };
    const circles: Array<[id: string, paint: CirclePaint]> = [
      [STOP_FOCUS_HALO_LAYER, focusHaloPaint(accent)],
      [STOP_FOCUS_RING_LAYER, focusRingPaint(accent)],
      [STOPS_LAYER, stopsBackgroundPaint(style, shown)],
      [STOP_FOCUS_TOP_LAYER, focusTopPaint(style)],
    ];
    for (const [id, paint] of circles) {
      map.addLayer({
        id,
        type: 'circle',
        source: STOPS_SOURCE,
        paint,
        ...(id === STOPS_LAYER ? { layout: stopsBackgroundLayout() } : {}),
      });
    }
    map.addLayer({
      id: STATION_DOT_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      filter: ['==', ['get', 'location_type'], 1],
      paint: stationDotPaint(shown),
    });
    this.internals.addLayers();
    this.showBuildings(this.buildings);
    this.paint();
  }
}
