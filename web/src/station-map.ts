/** The map: every station as a point, and the selected one drawn. */

import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type FilterSpecification,
  type GeoJSONSource,
  type LngLat,
  type MapGeoJSONFeature,
  type MapMouseEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { StationEntry } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { buildStopCoordResolver } from 'gtfs-zone-web-common/gtfs/stop-coords';
import { AutoZoom } from 'gtfs-zone-web-common/map/auto-zoom';
import {
  BasemapControl,
  initialMapStyle,
  mapAccent,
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
  stationClickAt,
  type StationClick,
} from 'gtfs-zone-web-common/map/station-click';
import {
  buildStationInternals,
  PATHWAYS_CLICKAREA_LAYER,
  PATHWAYS_ICONS_LAYER,
  PATHWAY_SPOTS_LAYER,
  STATION_STACKS_LAYER,
  StationInternalsLayers,
} from 'gtfs-zone-web-common/map/station-internals';
import { StopMarkerLayers } from 'gtfs-zone-web-common/map/stop-marker-layers';
import {
  extendBBox,
  fittableBounds,
  fittablePoint,
  type BBox,
} from 'gtfs-zone-web-common/util/bbox';
import { clearThemeColorCache } from 'gtfs-zone-web-common/util/theme-color';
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
  type StationFocus,
} from 'gtfs-zone-web-common/gtfs/station/spotlight';
import type { StationTarget } from 'gtfs-zone-web-common/gtfs/station/station-views';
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
} from './shapes-map';
import type { PublishedGraph } from './published-station';
import { stationFeatures, stopFeatures } from './station-lines';

const APPEARANCE_KEY = 'stations.map.appearance';

const STATIONS_SOURCE = 'stations';
const STOPS_SOURCE = 'station-stops';

const STATION_ZOOM = 17;
const FIT_MAX_ZOOM = 18.5;
/** Near enough for an agency of one station, or of a few in one street. */
const AGENCY_MAX_ZOOM = 14;
/** Below this a node is too close to its neighbours to tell them apart. */
const READABLE_ZOOM = 16;
const FIT_DURATION_MS = 900;
const BUILDINGS_PITCH = 50;
const FLAT: Tilt = { bearing: 0, pitch: 0 };

/** Half the width of the box around the pointer that is searched. */
const HIT_PX = 4;
/**
 * This near its middle the marker of a station or an agency is meant. Farther
 * out, where its click area still reaches, a shape goes first.
 */
const ON_MARKER_PX = 12;

const EMPTY: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

const NOTHING_INSIDE: StationClick<StationTarget> = {
  targets: [],
  isNear: false,
};

/** What a pointer is on. */
type Hit =
  | { type: 'station' | 'agency'; id: string }
  | { type: 'inside'; targets: StationTarget[] }
  | { type: 'shape'; shape: StationShape };

export interface StationMapOptions {
  view: MapView | null;
  onStation: (id: string) => void;
  /** Stops or pathways of the station shown: a click can mean several. */
  onInside: (targets: StationTarget[]) => void;
  /** What a click in the station shown would mean, as the pointer moves. */
  onHover: (targets: readonly StationTarget[]) => void;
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
  private pointer: MapMouseEvent | null = null;
  private hoverFrame = 0;
  /** What `onHover` was last told. */
  private hoveredKey = '';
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
    new BasemapControl(this.map, {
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
      STATION_STACKS_LAYER,
      PATHWAY_SPOTS_LAYER,
      PATHWAYS_ICONS_LAYER,
      PATHWAYS_CLICKAREA_LAYER,
      AGENCIES_CLICK_LAYER,
      this.stations.clickLayer,
      ...SHAPE_HIT_LAYERS,
    ];
    this.internals = new StationInternalsLayers(this.map, {
      groundBefore: () => this.stops.bottomLayer,
      pathwaysBefore: () => this.stops.bottomLayer,
      clickable: true,
      onTouched: (stop_ids) => this.stops.setSpotlight(stop_ids),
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
      this.hoverShape(null);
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
      setShapesAccent(this.map, mapAccent(this.map));
      this.stations.refreshTheme();
      this.stops.refreshTheme();
    }
  }

  private tilt(): Tilt {
    return { bearing: this.map.getBearing(), pitch: this.map.getPitch() };
  }

  private showBuildings(on: boolean): void {
    this.buildings = on;
    if (!on) {
      removeBuildings(this.map);
    } else if (this.ready && this.map.getLayer(this.stations.bottomLayer)) {
      const dark = mapGround(this.map) === 'dark';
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

  private source(id: string): GeoJSONSource | undefined {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  private pick(
    features: readonly MapGeoJSONFeature[],
    { point, lngLat }: Pick<MapMouseEvent, 'point' | 'lngLat'>
  ): Hit | null {
    const inside = this.graph
      ? stationClickAt(this.map, point, this.stops.clickLayer)
      : NOTHING_INSIDE;
    if (inside.targets.length && !inside.isNear) {
      return { type: 'inside', targets: inside.targets };
    }
    const from = (layer: string) =>
      features.filter((feature) => feature.layer.id === layer);
    const markers = [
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
    const shape = this.shapeAt(features, lngLat);
    if (shape) {
      return { type: 'shape', shape };
    }
    return inside.targets.length
      ? { type: 'inside', targets: inside.targets }
      : (nearest ?? null);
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
    map.on('mousemove', (event: MapMouseEvent) => this.followPointer(event));
    map.on('mouseout', () => this.followPointer(null));
    map.on('movestart', () => this.followPointer(null));
  }

  /** Once per frame, and only while a station is open: it asks many layers. */
  private followPointer(event: MapMouseEvent | null): void {
    this.pointer = event;
    this.hoverFrame ||= requestAnimationFrame(() => {
      this.hoverFrame = 0;
      const { map, pointer } = this;
      const layers = this.hitLayers.filter((id) => map.getLayer(id));
      const isIdle =
        !pointer ||
        !this.graph ||
        map.isMoving() ||
        pointer.originalEvent.buttons !== 0 ||
        pointer.originalEvent.target !== map.getCanvas() ||
        !layers.length;
      const hit = isIdle
        ? null
        : this.pick(this.near(pointer, layers), pointer);
      this.hoverShape(hit?.type === 'shape' ? hit.shape : null, pointer?.point);
      this.hoverInside(hit?.type === 'inside' ? hit.targets : []);
    });
  }

  private near(
    { point: { x, y } }: MapMouseEvent,
    layers: string[]
  ): MapGeoJSONFeature[] {
    return this.map.queryRenderedFeatures(
      [
        [x - HIT_PX, y - HIT_PX],
        [x + HIT_PX, y + HIT_PX],
      ],
      { layers }
    );
  }

  private hoverInside(targets: readonly StationTarget[]): void {
    const key = targets.map((target) => `${target.table}|${target.key}`).join();
    if (key !== this.hoveredKey) {
      this.hoveredKey = key;
      const idsOf = (table: StationTarget['table']) =>
        targets.filter((each) => each.table === table).map((each) => each.key);
      this.stops.setHovered(idsOf('stops'));
      this.internals.setHoveredPathway(idsOf('pathways')[0] ?? null);
      this.options.onHover(targets);
    }
  }

  /** Marks what is pointed at elsewhere in the app; null ends it. */
  setHovered(object: StationFocus | null): void {
    const idIf = (type: StationFocus['type']) =>
      object && 'id' in object && object.type === type ? object.id : null;
    const stop_id =
      object?.type === 'station'
        ? (this.graph?.station.stop_id ?? null)
        : idIf('node');
    this.stops.setHovered(stop_id === null ? [] : [stop_id]);
    this.internals.setHoveredPathway(idIf('pathway'));
  }

  private hoverShape(shape: StationShape | null, at = { x: 0, y: 0 }): void {
    const id = shape?.id ?? null;
    if (id !== this.hovered) {
      this.markShape(this.hovered, { hovered: false });
      this.hovered = id;
      this.markShape(id, { hovered: true });
    }
    if (shape) {
      this.tip.show(shapeTip(shape).join('\n'), at);
    } else {
      this.tip.hide();
    }
  }

  private markShape(
    id: string | null,
    state: { hovered: boolean } | { focused: boolean }
  ): void {
    if (id !== null && this.map.getSource(SHAPES_SOURCE)) {
      this.map.setFeatureState({ source: SHAPES_SOURCE, id }, state);
    }
  }

  private choose(hit: Hit | null): void {
    switch (hit?.type) {
      case 'station':
        return this.options.onStation(hit.id);
      case 'agency':
        return this.fitAgency(this.agencies.get(hit.id)!);
      case 'inside':
        return this.options.onInside(hit.targets);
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
    const pathways = this.graph?.rows.pathways ?? [];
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

  /** Lights the focus, and fades what it does not touch. */
  private paint(): void {
    const { map, internals } = this;
    if (!this.ready || !map.getLayer(this.stops.bottomLayer)) {
      return;
    }
    const { lit, node, pathway, shape } = this.spotlight;
    const isStation = node === this.graph?.station.stop_id;
    this.stops.setFocused(node);
    internals.setFocusedPathway(pathway);
    internals.setFocusedStop(isStation ? null : node);
    internals.setSpotlight(
      lit && node === null && pathway === null
        ? { stop_ids: lit.nodes, pathway_ids: lit.pathways }
        : null
    );
    if (map.getLayer(BUILDINGS_LAYER)) {
      map.setPaintProperty(
        BUILDINGS_LAYER,
        'fill-extrusion-opacity',
        buildingsOpacity(this.entry !== null)
      );
    }
    map.removeFeatureState({ source: SHAPES_SOURCE });
    this.markShape(shape, { focused: true });
    this.markShape(this.hovered, { hovered: true });
    setShapesFocus(map, this.level, shape);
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
    addShapes(map, this.stations.bottomLayer, mapGround(map), mapAccent(map));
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
