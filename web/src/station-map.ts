/** The map: every station as a point, and the selected one drawn. */

import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LngLat,
  type MapGeoJSONFeature,
  type MapMouseEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { buildStopCoordResolver } from 'gtfs-zone-web-common/gtfs/stop-coords';
import { AutoZoom } from 'gtfs-zone-web-common/map/auto-zoom';
import {
  BasemapControl,
  initialMapStyle,
  mapGround,
  onBasemapChanged,
  type MapAppearance,
} from 'gtfs-zone-web-common/map/basemap-control';
import { MAP_MAX_ZOOM } from 'gtfs-zone-web-common/map/basemap-styles';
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
import { StopMarkerLayers } from 'gtfs-zone-web-common/map/stop-marker-layers';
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
import { agencyFeatures, groupByAgency, type Agency } from './agencies';
import {
  AGENCIES_CLICK_LAYER,
  AGENCIES_SOURCE,
  AGENCIES_UNTIL_ZOOM,
  agencyLayers,
  STATIONS_FROM_ZOOM,
} from './agency-layers';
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
import type { PublishedGraph } from './published-station';
import type { StationEntry } from './station-catalog';
import { stationFeatures, stopFeatures } from './station-lines';

const APPEARANCE_KEY = 'stations.map.appearance';

const STATIONS_SOURCE = 'stations';
const STOPS_SOURCE = 'station-stops';

/** Beyond this many pathways they are drawn thin and see-through. */
const CROWDED = 500;
const STATION_ZOOM = 17;
const FIT_MAX_ZOOM = 18.5;
/** Near enough for an agency of one station, or of a few in one street. */
const AGENCY_MAX_ZOOM = 14;
/** Below this a node is too close to its neighbours to tell them apart. */
const READABLE_ZOOM = 16;
const FIT_DURATION_MS = 900;
const BUILDINGS_PITCH = 50;
const FLAT: Tilt = { bearing: 0, pitch: 0 };

/** How much of its opacity a dimmed row keeps. */
const DIMMED = 0.12;
/** What web-common's casing adds to the line it surrounds. */
const CASING_PX = 3.5;

const LIT = ['boolean', ['feature-state', 'lit'], false];
const FOCUSED = ['boolean', ['feature-state', 'focused'], false];

/** Half the width of the box around the pointer that is searched. */
const HIT_PX = 4;
/**
 * This near its middle a marker is meant whatever else is there. Farther out,
 * where its click area still reaches, a pathway or a shape goes first.
 */
const ON_MARKER_PX = 12;

const EMPTY: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

/** What a pointer is on. */
type Hit =
  | { type: 'station' | 'stop' | 'pathway' | 'agency'; id: string }
  | { type: 'shape'; shape: StationShape };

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
  private readonly stations: StopMarkerLayers;
  /** The insides of the station shown, itself included. */
  private readonly stops: StopMarkerLayers;
  /** What answers a pointer. */
  private readonly hitLayers: readonly string[];
  private stationData: GeoJSON.FeatureCollection = EMPTY;
  private agencyData: GeoJSON.FeatureCollection = EMPTY;
  private agencies: ReadonlyMap<string, Agency> = new Map();
  /** The stations that no agency's dot stands for. */
  private loose: readonly string[] = [];
  /** Whether the agencies show in place of their stations. */
  private far = false;
  private stopData: GeoJSON.FeatureCollection = EMPTY;
  private places = new Map<string, [number, number]>();
  private entry: StationEntry | null = null;
  private graph: PublishedGraph | null = null;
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
    // Stations are too few to pile up, and a reader starts from the whole world.
    this.stations = new StopMarkerLayers(this.map, {
      source: STATIONS_SOURCE,
      prefix: 'stations',
      fade: 'insides',
    });
    this.stops = new StopMarkerLayers(this.map, {
      source: STOPS_SOURCE,
      prefix: 'station-stops',
      fade: 'never',
    });
    this.hitLayers = [
      this.stops.clickLayer,
      PATHWAYS_CLICKAREA_LAYER,
      AGENCIES_CLICK_LAYER,
      this.stations.clickLayer,
      ...SHAPE_HIT_LAYERS,
    ];
    this.internals = new StationInternalsLayers(this.map, {
      fadeMin: 0,
      fadeMax: 1,
      groundBefore: () => this.stops.bottomLayer,
      pathwaysBefore: () => this.stops.bottomLayer,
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
    this.map.on('zoom', () => {
      if (this.isFar() !== this.far) {
        this.showStations();
      }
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
      layers: this.hitLayers,
      radiusPx: HIT_PX,
      onFeature: (features, event) => this.choose(this.pick(features, event)),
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
    this.stationData = stationFeatures(stations);
    this.source(STATIONS_SOURCE)?.setData(this.stationData);
    const { agencies, loose } = groupByAgency(stations);
    this.agencies = new Map(agencies.map((agency) => [agency.id, agency]));
    this.loose = loose;
    this.agencyData = agencyFeatures(agencies);
    this.source(AGENCIES_SOURCE)?.setData(this.agencyData);
    this.showStations();
  }

  /** Draws the station's insides, once they are here, and lights the focus. */
  show(
    entry: StationEntry | null,
    graph: PublishedGraph | null,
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

  /**
   * Moves to all stations of an agency. One too wide to show them all at once
   * is shown around its dot, where there are stations for certain.
   */
  private fitAgency({ at, extent }: Agency): void {
    const { map } = this;
    const options = {
      padding: this.padding(),
      ...(this.turning ?? (this.buildings ? this.tilt() : null)),
      duration: FIT_DURATION_MS,
    };
    const corners = fittableBounds(extent);
    const all = corners && map.cameraForBounds(corners, options);
    if (corners && (all?.zoom ?? 0) >= AGENCIES_UNTIL_ZOOM) {
      map.fitBounds(corners, { ...options, maxZoom: AGENCY_MAX_ZOOM });
    } else {
      map.fitBounds([at, at], { ...options, maxZoom: AGENCIES_UNTIL_ZOOM });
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
      setShapesAccent(this.map, this.accent());
      this.stations.refreshTheme();
      this.stops.refreshTheme();
    }
  }

  private tilt(): Tilt {
    return { bearing: this.map.getBearing(), pitch: this.map.getPitch() };
  }

  private ground(): Ground {
    return this.basemaps.getAppearance().basemap === 'satellite'
      ? 'image'
      : mapGround(this.map);
  }

  private showBuildings(on: boolean): void {
    this.buildings = on;
    if (!on) {
      removeBuildings(this.map);
    } else if (this.ready && this.map.getLayer(this.stations.bottomLayer)) {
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

  private pick(
    features: readonly MapGeoJSONFeature[],
    { point, lngLat }: Pick<MapMouseEvent, 'point' | 'lngLat'>
  ): Hit | null {
    const from = (layer: string) =>
      features.filter((feature) => feature.layer.id === layer);
    const markers = [
      ...from(this.stops.clickLayer).map((feature) => ({
        type: 'stop' as const,
        feature,
      })),
      ...from(AGENCIES_CLICK_LAYER).map((feature) => ({
        type: 'agency' as const,
        feature,
      })),
      ...from(this.stations.clickLayer).map((feature) => ({
        type: 'station' as const,
        feature,
      })),
    ].map(({ type, feature }) => {
      const { coordinates } = feature.geometry as GeoJSON.Point;
      return {
        type,
        id: feature.properties.stop_id as string,
        away: this.map.project(coordinates as [number, number]).dist(point),
      };
    });
    // Sorting is stable, so of two in one place the upper one stays first.
    const nearest = markers.sort((a, b) => a.away - b.away).at(0);
    if (nearest && nearest.away <= ON_MARKER_PX) {
      return nearest;
    }
    const pathway = from(PATHWAYS_CLICKAREA_LAYER).at(0);
    if (pathway) {
      return { type: 'pathway', id: pathway.properties.pathway_id };
    }
    const shape = this.shapeAt(features, lngLat);
    return shape ? { type: 'shape', shape } : (nearest ?? null);
  }

  private shapeAt(
    features: readonly MapGeoJSONFeature[],
    { lng, lat }: LngLat
  ): StationShape | null {
    const ids = new Set(
      features
        .filter(({ source }) => source === SHAPES_SOURCE)
        .map(({ properties }) => properties.id)
    );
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
      const { point, originalEvent } = event;
      const layers = this.hitLayers.filter((id) => map.getLayer(id));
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
      const hit = this.pick(found, event);
      this.hover(hit?.type === 'shape' ? hit.shape : null, point);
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

  private choose(hit: Hit | null): void {
    switch (hit?.type) {
      case 'station':
        return this.options.onStation(hit.id);
      case 'agency':
        return this.fitAgency(this.agencies.get(hit.id)!);
      case 'stop':
        return this.options.onStop(hit.id);
      case 'pathway':
        return this.options.onPathway(hit.id);
      case 'shape':
        return this.options.onShape(hit.shape.id);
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
    const data = this.graph && stopFeatures(this.graph.bundle, resolve);
    this.places = new Map(
      data?.features.map(({ properties, geometry }) => [
        properties.stop_id,
        geometry.coordinates as [number, number],
      ])
    );
    this.stopData = data ?? EMPTY;
    this.source(STOPS_SOURCE)?.setData(this.stopData);
    this.internals.setData(buildStationInternals(stops, pathways, resolve));
    this.internals.setExpandedStation(this.graph?.station.stop_id ?? null);
  }

  /** Marks the lit and the focused pathways and shapes, for the paint below. */
  private mark(): void {
    const { map } = this;
    const { pathway, shape, lit } = this.spotlight;
    const marks = [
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
    if (!this.ready || !this.map.getLayer(this.stops.bottomLayer)) {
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
    const { lit, node } = this.spotlight;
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
    this.stops.setFocused(node);
    this.stops.setSpotlight(lit?.nodes ?? null);
    this.showStations();
  }

  private isFar(): boolean {
    return this.map.getZoom() < STATIONS_FROM_ZOOM;
  }

  /**
   * Shows the stations or their agencies. By the map's zoom and not in the
   * layers, which go by that of a tile: on a tilted map or a globe there are
   * tiles of several zooms side by side.
   */
  private showStations(): void {
    this.far = this.isFar();
    const { map, entry } = this;
    const isDrawn = Boolean(entry && this.places.size);
    // The selected station is among its own stops.
    const others = isDrawn ? ['!=', ['get', 'stop_id'], entry!.id] : null;
    const kept = [...this.loose, ...(entry ? [entry.id] : [])];
    const own = ['in', ['get', 'stop_id'], ['literal', kept]];
    const filter = this.far ? (others ? ['all', own, others] : own) : others;
    this.stations.setFilter(filter as FilterSpecification | null);
    if (map.getLayer(AGENCIES_CLICK_LAYER)) {
      const visibility = this.far ? 'visible' : 'none';
      map.setLayoutProperty(AGENCIES_CLICK_LAYER, 'visibility', visibility);
    }
  }

  /** Adds every source and layer; a basemap change drops them all. */
  private addLayers(): void {
    const { map } = this;
    if (!this.ready || map.getLayer(this.stops.bottomLayer)) {
      return;
    }
    for (const [id, data] of [
      [STATIONS_SOURCE, this.stationData],
      [AGENCIES_SOURCE, this.agencyData],
      [STOPS_SOURCE, this.stopData],
    ] as const) {
      map.addSource(id, { type: 'geojson', data, promoteId: 'stop_id' });
    }
    this.stations.addMarkers();
    const agencies = agencyLayers(mapGround(map));
    agencies.markers.forEach((layer) => map.addLayer(layer));
    addShapes(map, this.stations.bottomLayer, this.ground(), this.accent());
    setShapes(map, this.shapes);
    this.stops.addMarkers();
    this.stations.addLabels();
    agencies.labels.forEach((layer) => map.addLayer(layer));
    this.stops.addLabels();
    this.internals.addLayers();
    this.showBuildings(this.buildings);
    this.paint();
  }
}
