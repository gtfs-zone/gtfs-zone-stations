/**
 * Reads the published station dataset: the index, then one bundle per station,
 * and what OpenStreetMap has at it, which is in files of its own.
 * The files are described by the JSON Schemas in schema/.
 *
 * Self-contained, with no import and no DOM, so that any tool can take it.
 */

const SCHEMA_VERSION = 1;

export type StationSource = 'gtfs' | 'osm';

/** Rows by kind; a row with an unknown `location_type` is in none. */
export interface StationCounts {
  platforms: number;
  entrances: number;
  genericNodes: number;
  boardingAreas: number;
  levels: number;
  pathways: number;
}

/** What the source says; unknown when `urls` and `spdxIds` are both empty. */
export interface StationLicense {
  urls: string[];
  spdxIds: string[];
  /** The Transitland Atlas flags, under their own names. */
  flags: Record<string, 'yes' | 'no' | 'unknown'>;
}

/** Routes that look the same, as one. Values are as published. */
export interface StationLine {
  /** The short name, or the long name when there is no short one. */
  label: string;
  /** The `route_type`. */
  type: string;
  /** Absent, as the next two, when the feed gives none. */
  color?: string;
  textColor?: string;
  sortOrder?: string;
}

/** The columns of routes.txt that the dataset takes; one the file lacks is absent. */
export interface RouteRow {
  route_id: string;
  agency_id?: string;
  route_short_name?: string;
  route_long_name?: string;
  route_type?: string;
  route_color?: string;
  route_text_color?: string;
  route_sort_order?: string;
}

export interface StationEntry {
  id: string;
  /** The bundle's key, relative to the index. */
  path: string;
  name: string;
  /** Null, with `lon`, when the source gives no usable position. */
  lat: number | null;
  lon: number | null;
  /** ISO 3166-1 alpha-2. */
  country: string | null;
  source: StationSource;
  feedId: string | null;
  feedName: string | null;
  counts: StationCounts;
  license: StationLicense;
  near: string[];
  /** All of them, in order. Absent when the source does not say what calls here. */
  lines?: StationLine[];
}

/** A CSV row by column name, every column as published. */
export type GtfsRow = Record<string, string>;
export type StopRow = GtfsRow & { stop_id: string };
export type LevelRow = GtfsRow & { level_id: string };
export type PathwayRow = GtfsRow & { from_stop_id: string; to_stop_id: string };

interface BundleFields {
  id: string;
  country: string | null;
  license: StationLicense;
  attribution: string | null;
  counts: StationCounts;
  /** The station itself comes first. */
  stops: StopRow[];
  levels: LevelRow[];
  pathways: PathwayRow[];
  /** What calls here, by id. Absent, with `stopRoutes`, when the source does not say. */
  routes?: RouteRow[];
  /** By stop_id, the ids of the routes that call at that very stop. */
  stopRoutes?: Record<string, string[]>;
}

export type StationBundle = BundleFields &
  (
    | { source: 'gtfs'; provenance: { feedId: string; feedName: string } }
    | {
        source: 'osm';
        provenance: {
          elements: string[];
          extract: string;
          extractDate: string;
        };
      }
  );

export interface OsmShape {
  /** The OSM element, as way/123. */
  id: string;
  geometry:
    GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon | GeoJSON.MultiPolygon;
  properties: {
    /** Anyone's text: escape it. */
    tags: Record<string, string>;
    /** Floors in OSM's numbers, which need not be the feed's `level_index`. */
    levels: number[];
    repeatOn?: number[];
  };
}

/** The shapes at one GTFS station, a GeoJSON file under OSM's license. */
export interface OsmShapes {
  id: string;
  license: StationLicense;
  features: OsmShape[];
}

const SHAPES_FOLDER = 'osm-shapes/';

class HttpError extends Error {
  constructor(
    url: string,
    readonly status: number
  ) {
    super(`${url}: HTTP ${status}`);
  }
}

export class StationCatalog {
  private readonly base: string;
  /** The stations that have shapes. */
  private withShapes: Promise<ReadonlySet<string>> | null = null;

  /** @param base URL of the folder that holds index.json */
  constructor(
    base: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args)
  ) {
    this.base = base.endsWith('/') ? base : `${base}/`;
  }

  async loadIndex(signal?: AbortSignal): Promise<StationEntry[]> {
    const index = await this.load<{ stations: StationEntry[] }>(
      'index.json',
      signal
    );
    return index.stations;
  }

  loadBundle(
    entry: Pick<StationEntry, 'path'>,
    signal?: AbortSignal
  ): Promise<StationBundle> {
    return this.load<StationBundle>(entry.path, signal);
  }

  bundleUrl(entry: Pick<StationEntry, 'path'>): string {
    return `${this.base}${entry.path}`;
  }

  /** Null when the station has none; the list of those that have is read once. */
  async loadShapes(
    entry: Pick<StationEntry, 'id' | 'path'>,
    signal?: AbortSignal
  ): Promise<OsmShapes | null> {
    // Without the signal, since the list is for the stations after this one too.
    this.withShapes ??= this.load<{ stations: string[] }>(
      `${SHAPES_FOLDER}index.json`
    ).then(
      ({ stations }) => new Set(stations),
      (error: unknown) => {
        if (error instanceof HttpError && error.status === 404) {
          return new Set<string>();
        }
        this.withShapes = null;
        throw error;
      }
    );
    return (await this.withShapes).has(entry.id)
      ? this.load<OsmShapes>(`${SHAPES_FOLDER}${entry.path}`, signal)
      : null;
  }

  shapesUrl(entry: Pick<StationEntry, 'path'>): string {
    return `${this.base}${SHAPES_FOLDER}${entry.path}`;
  }

  private async load<T>(path: string, signal?: AbortSignal): Promise<T> {
    const url = `${this.base}${path}`;
    const response = await this.fetcher(url, { signal });
    if (!response.ok) {
      throw new HttpError(url, response.status);
    }
    const file = (await response.json()) as T & { schemaVersion?: unknown };
    if (file.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`${url}: schemaVersion ${String(file.schemaVersion)}`);
    }
    return file;
  }
}
