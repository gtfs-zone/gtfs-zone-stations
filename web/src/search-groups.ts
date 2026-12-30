/** What the search box finds: the nodes of the focused station, then stations. */

import type { StationEntry } from 'gtfs-zone-web-common/gtfs/station/station-catalog';
import { stopRowIcon } from 'gtfs-zone-web-common/gtfs/stop-mark';
import { stopIcon } from 'gtfs-zone-web-common/marks/svg';
import type {
  SearchEntry,
  SearchGroup,
} from 'gtfs-zone-web-common/ui/search-controller';
import {
  stopLevel,
  stopName,
  stopType,
} from 'gtfs-zone-web-common/gtfs/station/station-labels';
import { t } from './i18n/messages';
import { sourceName, stationName } from './labels';
import { stopState, type PageState } from './page-state';
import type { PublishedGraph } from './published-station';

/** Lower case without accents, so that "sud" finds "Süd". */
function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** The text as published and folded: either way of typing it matches. */
function haystack(...parts: Array<string | null | undefined>): string {
  const text = parts.filter(Boolean).join(' ');
  const folded = foldText(text);
  return folded === text.toLowerCase() ? text : `${text} ${folded}`;
}

export function stationEntries(
  stations: Iterable<StationEntry>
): SearchEntry<PageState>[] {
  const icon = stopIcon(1);
  return Array.from(stations, (entry) => ({
    payload: { type: 'station', station: entry.id },
    icon,
    primary: stationName(entry),
    secondary: sourceName(entry),
    // A bundle id ends with the station's stop_id.
    haystack: haystack(entry.name, entry.id, sourceName(entry)),
  }));
}

function nodeEntries(graph: PublishedGraph): SearchEntry<PageState>[] {
  return graph.rows.stops
    .filter((stop) => stop !== graph.station)
    .map((stop) => ({
      payload: stopState(graph, stop),
      icon: stopRowIcon(stop),
      primary: stopName(graph, stop),
      secondary: [stopType(stop), stopLevel(graph, stop)]
        .filter(Boolean)
        .join(', '),
      haystack: haystack(
        stop.stop_name,
        stop.stop_desc,
        stop.platform_name,
        stop.platform_code,
        stop.stop_code,
        stop.stop_id
      ),
    }));
}

// The search asks for its groups on every query.
const nodeCache = new WeakMap<PublishedGraph, SearchEntry<PageState>[]>();

export function searchGroups(
  stations: SearchEntry<PageState>[],
  graph: PublishedGraph | null
): SearchGroup<PageState>[] {
  const groups = [{ label: t('search.stations'), entries: stations }];
  if (graph) {
    let nodes = nodeCache.get(graph);
    if (!nodes) {
      nodeCache.set(graph, (nodes = nodeEntries(graph)));
    }
    groups.unshift({ label: t('search.nodes'), entries: nodes });
  }
  return groups;
}
