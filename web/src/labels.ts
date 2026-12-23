/** Words for values of the data, in the page's language. */

import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import {
  stopTypeLabel,
  type BreadcrumbItem,
} from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { t } from './i18n/messages';
import type { PageState } from './page-state';
import type {
  LevelRow,
  PathwayRow,
  StationEntry,
  StopRow,
} from './station-catalog';
import { pathwayRow, type Direction, type StationGraph } from './station-graph';
import type { StationShape } from './station-shapes';

let regions: Intl.DisplayNames | undefined;

export function countryName(code: string | null): string {
  if (code === null) {
    return t('station.unknownCountry');
  }
  regions ??= new Intl.DisplayNames(getLocale(), { type: 'region' });
  return regions.of(code) ?? code;
}

export function sourceName(entry: StationEntry): string {
  return entry.feedName ?? entry.feedId ?? t('source.osm');
}

export function stationName(entry: StationEntry): string {
  return entry.name || t('station.unnamed');
}

export function modeName(mode = ''): string {
  switch (mode) {
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
    case '7':
      return t(`mode.${mode}`);
    case '':
      return t('mode.none');
    default:
      return t('mode.other', { mode });
  }
}

export function directionName(direction: Direction): string {
  return t(`direction.${direction}`);
}

export function stopType(stop: StopRow): string {
  const type = Number(stop.location_type || 0);
  return type === 0 ? t('stop.platform') : stopTypeLabel(type);
}

/**
 * Feeds often give every stop the station's name, so a name that says no more
 * than that gives way to the next column that does.
 */
export function stopName(graph: StationGraph, stop: StopRow): string {
  const { stop_name: name, stop_desc, platform_name, stop_id } = stop;
  const own = name === graph.station.stop_name ? '' : name;
  return own || stop_desc || platform_name || stop_id;
}

function levelIndex({ level_index: index = '' }: LevelRow): string {
  const value = Number(index);
  return index.trim() !== '' && Number.isFinite(value)
    ? formatNumber(value)
    : index;
}

export function levelName(level: LevelRow): string {
  const index = levelIndex(level);
  const name = level.level_name || level.level_id;
  return index ? `${index}: ${name}` : name;
}

/** The level of a stop, by id when the bundle has no such level; or null. */
export function stopLevel(
  graph: StationGraph,
  stop: StopRow | null
): string | null {
  const id = stop?.level_id;
  if (!id) {
    return null;
  }
  const level = graph.levels.get(id);
  return level ? levelName(level) : id;
}

/**
 * Length, time and steps of a pathway row, those it gives. `reversed` reads
 * the row from its far end, where the steps up are steps down.
 */
export function measures(row: PathwayRow, reversed: boolean): string[] {
  const value = (column: string) => {
    const text = row[column]?.trim();
    const number = Number(text);
    return text && Number.isFinite(number) ? number : null;
  };
  const [length, seconds, stairs] = [
    value('length'),
    value('traversal_time'),
    value('stair_count'),
  ];
  const parts: string[] = [];
  if (length !== null) {
    parts.push(t('measure.length', { length: formatNumber(length) }));
  }
  if (seconds !== null) {
    parts.push(t('measure.time', { seconds: formatNumber(seconds) }));
  }
  if (stairs) {
    const count = Math.abs(stairs);
    parts.push(
      stairs > 0 === !reversed
        ? t('measure.stepsUp', { count })
        : t('measure.stepsDown', { count })
    );
  }
  return parts;
}

/** An OSM shape's name, else its kind with its reference, else its kind. */
export function shapeName({ kind, tags }: StationShape): string {
  const { name, ref, local_ref } = tags;
  const type = t(`shape.${kind}`);
  const reference = ref || local_ref;
  return name || (reference ? `${type} ${reference}` : type);
}

/** The levels in OSM's own numbers. */
export function shapeLevels({ osmLevels: levels }: StationShape): string {
  return levels.length
    ? t('shape.levels', {
        levels: [...levels]
          .sort((a, b) => a - b)
          .map((level) => formatNumber(level))
          .join(', '),
      })
    : t('shape.noLevel');
}

/** Floors in OSM's own numbers. */
export const floorMark = (floors: readonly number[]): string =>
  t('floors.osm', {
    floors: floors.map((floor) => formatNumber(floor)).join(', '),
  });

/** What it is besides its name. */
export function shapeAbout(shape: StationShape): string {
  const type = shape.tags.name ? t(`shape.${shape.kind}`) : '';
  return [type, shapeLevels(shape)].filter(Boolean).join(' · ');
}

/** Lines of text beside the pointer. */
export const shapeTip = (shape: StationShape): string[] => [
  shapeName(shape),
  shapeAbout(shape),
];

/** The trail to a state; ids stand in for names until the bundle is loaded. */
export function breadcrumbsOf(
  state: PageState,
  entry: StationEntry | null,
  graph: StationGraph | null,
  shape: StationShape | null = null
): BreadcrumbItem<PageState>[] {
  if (state.type === 'home' || !entry) {
    return [];
  }
  const trail: BreadcrumbItem<PageState>[] = [
    {
      typeLabel: t('crumb.home'),
      label: t('crumb.allStations'),
      pageState: { type: 'home' },
    },
    {
      typeLabel: stopTypeLabel(1),
      label: stationName(entry),
      pageState: { type: 'station', station: entry.id },
    },
  ];
  switch (state.type) {
    case 'station':
      break;
    case 'node': {
      const stop = graph?.stops.get(state.stop_id);
      trail.push({
        typeLabel: stop ? stopType(stop) : stopTypeLabel(3),
        label: graph && stop ? stopName(graph, stop) : state.stop_id,
        pageState: state,
      });
      break;
    }
    case 'pathway': {
      const row = graph && pathwayRow(graph, state.pathway_id);
      trail.push({
        typeLabel: t('crumb.pathway'),
        label: row ? modeName(row.pathway_mode) : state.pathway_id,
        pageState: state,
      });
      break;
    }
    case 'level': {
      const level = graph?.levels.get(state.level_id);
      trail.push({
        typeLabel: t('crumb.level'),
        label: level ? levelName(level) : state.level_id,
        pageState: state,
      });
      break;
    }
    case 'shape':
      trail.push({
        typeLabel: shape ? t(`shape.${shape.kind}`) : t('crumb.shape'),
        label: shape ? shapeName(shape) : state.shape_id,
        pageState: state,
      });
      break;
  }
  return trail;
}
