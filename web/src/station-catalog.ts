/**
 * Reads the published station dataset: the index, then one bundle per station.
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

export class StationCatalog {
  private readonly base: string;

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

  private async load<T>(path: string, signal?: AbortSignal): Promise<T> {
    const url = `${this.base}${path}`;
    const response = await this.fetcher(url, { signal });
    if (!response.ok) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }
    const file = (await response.json()) as T & { schemaVersion?: unknown };
    if (file.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`${url}: schemaVersion ${String(file.schemaVersion)}`);
    }
    return file;
  }
}
