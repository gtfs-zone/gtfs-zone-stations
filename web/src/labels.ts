/** Words for the dataset and the page, beside web-common's for what is in a station. */

import type { StationEntry } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import {
  stopTypeLabel,
  type BreadcrumbItem,
} from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import {
  levelName,
  modeName,
  shapeKindName,
  shapeName,
  stopName,
  stopType,
} from 'gtfs-zone-web-common/gtfs/station/station-labels';
import type { PathwayRow } from 'gtfs-zone-web-common/gtfs/station/station-rows';
import {
  pathwayRow,
  type Direction,
  type StationGraph,
} from 'gtfs-zone-web-common/gtfs/station/station-graph';
import type { StationShape } from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import { t } from './i18n/messages';
import type { PageState } from './page-state';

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

export function directionName(direction: Direction): string {
  return t(`direction.${direction}`);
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
        typeLabel: shape ? shapeKindName(shape.kind) : t('crumb.shape'),
        label: shape ? shapeName(shape) : state.shape_id,
        pageState: state,
      });
      break;
  }
  return trail;
}
