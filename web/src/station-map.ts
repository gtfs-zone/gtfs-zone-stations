/** The map: every station as clustered points, and the selected one drawn. */

import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type MapGeoJSONFeature,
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
import { MAP_MAX_ZOOM } from 'gtfs-zone-web-common/map/basemap-styles';
import { onMapClick } from 'gtfs-zone-web-common/map/click-away';
import { fitPadding } from 'gtfs-zone-web-common/map/fit-padding';
import {
  SearchPlaceMarker,
  type PlacePayload,
} from 'gtfs-zone-web-common/map/place-search';
import {
  buildStationInternals,
  PATHWAYS_ICONS_LAYER,
  STATION_INTERNALS_LAYERS,
  StationInternalsLayers,
} from 'gtfs-zone-web-common/map/station-internals';
import {
  stationDotPaint,
  stopsBackgroundLayout,
  stopsBackgroundPaint,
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
import type { MapView } from './hash-state';
import { addPathwayLevels, pathwayOpacity, stopOpacity } from './level-dim';
import type { StationBundle, StationEntry, StopRow } from './station-catalog';
import { pairPathways } from './station-graph';

const APPEARANCE_KEY = 'stations.map.appearance';

const STATIONS_SOURCE = 'stations';
const CLUSTERS_LAYER = 'station-clusters';
const CLUSTER_COUNTS_LAYER = 'station-cluster-counts';
const POINTS_LAYER = 'station-points';
const STOPS_SOURCE = 'station-stops';
const STOPS_LAYER = 'station-stops';
const STATION_DOT_LAYER = 'station-stops-dot';

/** Beyond this many pathways they are drawn thin and see-through. */
const CROWDED = 500;
const STATION_ZOOM = 17;
const FIT_MAX_ZOOM = 18.5;
const FIT_DURATION_MS = 900;

const EMPTY: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export interface StationMapOptions {
  view: MapView | null;
  onSelect: (id: string) => void;
  onClear: () => void;
  /** The map came to rest somewhere else. */
  onView: (view: MapView) => void;
  /** The popup of a clicked stop, as HTML. */
  describeStop: (stop: StopRow) => string;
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
  private readonly popup = new Popup({ maxWidth: '280px' });
  private ready = false;
  private stations: GeoJSON.FeatureCollection = EMPTY;
  private stops: GeoJSON.FeatureCollection = EMPTY;
  private rows = new Map<string, StopRow>();
  private entry: StationEntry | null = null;
  private bounds: BBox | null = null;
  private crowded = false;
  private level: string | null = null;
  private bottomPadding = 0;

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
      maxZoom: MAP_MAX_ZOOM,
    });
    this.map.addControl(new NavigationControl(), 'bottom-left');
    new BasemapControl(this.map, {
      initial: appearance,
      onAppearanceChange: storeAppearance,
    });
    this.internals = new StationInternalsLayers(this.map, {
      fadeMin: 0,
      fadeMax: 1,
      groundBefore: () => STOPS_LAYER,
      pathwaysBefore: () => STOPS_LAYER,
      clickable: false,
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
      options.onView({ zoom: this.map.getZoom(), lat, lon: lng });
    });
    onMapClick(this.map, {
      layers: [STOPS_LAYER, POINTS_LAYER, CLUSTERS_LAYER],
      radiusPx: 4,
      onFeature: ([feature]) => this.onFeature(feature),
      onEmpty: () => {
        this.place.clear();
        options.onClear();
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

  /** The station to show next; its insides come with `showBundle`. */
  select(entry: StationEntry | null): void {
    this.popup.remove();
    this.entry = entry;
    this.bounds = null;
    this.level = null;
    this.draw([], []);
  }

  showBundle(bundle: StationBundle, level: string | null): void {
    this.level = level;
    this.draw(
      bundle.stops,
      pairPathways(bundle.pathways).map(({ row }) => row)
    );
  }

  setLevel(level: string | null): void {
    this.level = level;
    this.paint();
  }

  /** Moves to the selected station, or to where its row says it is. */
  fit(): void {
    const corners = fittableBounds(this.bounds);
    const padding = this.padding();
    if (corners) {
      this.autoZoom.fitBounds(this.map, new LngLatBounds(corners), {
        padding,
        maxZoom: FIT_MAX_ZOOM,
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
        duration: FIT_DURATION_MS,
      });
    }
  }

  jumpTo({ zoom, lat, lon }: MapView): void {
    this.map.jumpTo({ center: [lon, lat], zoom });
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
      for (const layer of [CLUSTERS_LAYER, POINTS_LAYER]) {
        if (this.map.getLayer(layer)) {
          this.map.setPaintProperty(layer, 'circle-color', accent);
        }
      }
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

  private onFeature(feature: MapGeoJSONFeature): void {
    const at = (feature.geometry as GeoJSON.Point).coordinates as [
      number,
      number,
    ];
    const { id, stop_id, cluster_id } = feature.properties;
    if (feature.layer.id === STOPS_LAYER) {
      const row = this.rows.get(stop_id);
      if (row) {
        this.popup
          .setLngLat(at)
          .setHTML(this.options.describeStop(row))
          .addTo(this.map);
      }
    } else if (feature.layer.id === POINTS_LAYER) {
      this.options.onSelect(id);
    } else {
      void this.source(STATIONS_SOURCE)
        ?.getClusterExpansionZoom(cluster_id)
        .then((zoom) => this.map.easeTo({ center: at, zoom }));
    }
  }

  private draw(
    stops: StationBundle['stops'],
    pathways: StationBundle['pathways']
  ): void {
    const resolve = buildStopCoordResolver(stops, pathways);
    const data = buildStationInternals(stops, pathways, resolve);
    const levelOf = new Map(
      stops.map((stop) => [stop.stop_id, stop.level_id ?? ''])
    );
    this.rows = new Map(stops.map((stop) => [stop.stop_id, stop]));
    this.bounds = null;
    const features: GeoJSON.Feature[] = [];
    for (const stop of stops) {
      const at = resolve(stop.stop_id);
      if (!at) {
        continue;
      }
      this.bounds = extendBBox(this.bounds, at[0], at[1]);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: at },
        properties: {
          stop_id: stop.stop_id,
          location_type: Number(stop.location_type || 0),
          level_id: stop.level_id ?? '',
          has_own_coords: hasValidCoords(stop),
        },
      });
    }
    this.stops = { type: 'FeatureCollection', features };
    this.crowded = pathways.length > CROWDED;
    this.internals.setData({
      ...data,
      pathways: addPathwayLevels(data.pathways, levelOf),
    });
    this.source(STOPS_SOURCE)?.setData(this.stops);
    this.internals.setExpandedStation(stops[0]?.stop_id ?? null);
    this.paint();
  }

  /** The selected station's paint: level and how crowded it is. */
  private paint(): void {
    if (!this.ready || !this.map.getLayer(STOPS_LAYER)) {
      return;
    }
    const { map, level, crowded } = this;
    for (const layer of STATION_INTERNALS_LAYERS) {
      if (!map.getLayer(layer)) {
        continue;
      }
      if (layer.startsWith('pathways-casing')) {
        const opacity = pathwayOpacity(level, crowded ? 0 : 0.8);
        map.setPaintProperty(layer, 'line-opacity', opacity);
      } else if (layer.startsWith('pathways-core')) {
        const opacity = pathwayOpacity(level, crowded ? 0.45 : 1);
        map.setPaintProperty(layer, 'line-opacity', opacity);
        map.setPaintProperty(layer, 'line-width', crowded ? 1.2 : 3);
      }
    }
    const icons = PATHWAYS_ICONS_LAYER;
    map.setPaintProperty(icons, 'icon-opacity', pathwayOpacity(level, 1));
    map.setLayoutProperty(icons, 'icon-allow-overlap', !crowded);
    map.setLayoutProperty(icons, 'icon-ignore-placement', !crowded);
    const opacity = stopOpacity(level);
    map.setPaintProperty(STOPS_LAYER, 'circle-opacity', opacity);
    map.setPaintProperty(STOPS_LAYER, 'circle-stroke-opacity', opacity);
    // The selected station's point would show through its own stops.
    map.setFilter(POINTS_LAYER, [
      'all',
      ['!', ['has', 'point_count']],
      ['!=', ['get', 'id'], this.entry && this.rows.size ? this.entry.id : ''],
    ]);
  }

  /** Adds every source and layer; a basemap change drops them all. */
  private addLayers(): void {
    const { map } = this;
    if (!this.ready || map.getLayer(STOPS_LAYER)) {
      return;
    }
    const accent = this.accent();
    map.addSource(STATIONS_SOURCE, {
      type: 'geojson',
      data: this.stations,
      cluster: true,
      clusterRadius: 45,
      clusterMaxZoom: 12,
    });
    map.addSource(STOPS_SOURCE, { type: 'geojson', data: this.stops });
    map.addLayer({
      id: CLUSTERS_LAYER,
      type: 'circle',
      source: STATIONS_SOURCE,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': accent,
        'circle-opacity': 0.85,
        'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 100, 22],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    });
    // The raster basemaps have no fonts to write with.
    if (map.getStyle().glyphs) {
      map.addLayer({
        id: CLUSTER_COUNTS_LAYER,
        type: 'symbol',
        source: STATIONS_SOURCE,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#111111',
          'text-halo-width': 0.8,
        },
      });
    }
    map.addLayer({
      id: POINTS_LAYER,
      type: 'circle',
      source: STATIONS_SOURCE,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': accent,
        'circle-radius': 6,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    });
    const shown = ['literal', 1] as unknown as ExpressionSpecification;
    map.addLayer({
      id: STOPS_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      layout: stopsBackgroundLayout(),
      paint: stopsBackgroundPaint(
        {
          accent,
          backgroundColor: '#ffffff',
          strokeColor: '#37474f',
          strokeWidth: 2,
          radius: 5.5,
        },
        shown
      ),
    });
    map.addLayer({
      id: STATION_DOT_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      filter: ['==', ['get', 'location_type'], 1],
      paint: stationDotPaint(shown),
    });
    this.internals.addLayers();
    this.paint();
  }
}
