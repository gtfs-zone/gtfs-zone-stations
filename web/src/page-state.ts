/**
 * What the reader is looking at: nothing (home), a station, or one thing in
 * it. The panel, the map, the breadcrumbs, the title and the URL all follow
 * from this one value.
 */

import {
  createPageStateCodec,
  type WithModal,
} from 'gtfs-zone-web-common/ui/page-state-schema';
import {
  focusedShape as shapeInFocus,
  type StationFocus,
} from 'gtfs-zone-web-common/gtfs/station/spotlight';
import type { StopRow } from 'gtfs-zone-web-common/gtfs/station/station-rows';
import { levelIndex } from 'gtfs-zone-web-common/gtfs/station/station-graph';
import type {
  StationShape,
  StationShapes,
} from 'gtfs-zone-web-common/gtfs/station/station-shapes';
import type { PublishedGraph } from './published-station';

type PageLocation =
  | { type: 'home' }
  /** `station` is the bundle id in every variant. */
  | { type: 'station'; station: string }
  /** A stop of any `location_type` inside the station. */
  | { type: 'node'; station: string; stop_id: string }
  | { type: 'pathway'; station: string; pathway_id: string }
  | { type: 'level'; station: string; level_id: string }
  /** An OSM element at the station, as way/123. */
  | { type: 'shape'; station: string; shape_id: string };

/** No modal lives in the hash. */
export type PageState = WithModal<PageLocation, never>;

export const pageStateCodec = createPageStateCodec<PageLocation, never>({
  pages: {
    station: { station: 'station' },
    node: { station: 'station', stop_id: 'stop' },
    pathway: { station: 'station', pathway_id: 'pathway' },
    level: { station: 'station', level_id: 'level' },
    shape: { station: 'station', shape_id: 'shape' },
  },
  modals: {},
  typeParam: 'type',
  untypedPages: ['node', 'pathway', 'level', 'shape', 'station'],
});

/** The state that shows a stop: the station's own row is the station. */
export function stopState(graph: PublishedGraph, stop: StopRow): PageState {
  const station = graph.bundle.id;
  return stop.stop_id === graph.station.stop_id
    ? { type: 'station', station }
    : { type: 'node', station, stop_id: stop.stop_id };
}

/** What a state has in focus within its station; null at home. */
export function focusIn(state: PageState): StationFocus | null {
  switch (state.type) {
    case 'home':
      return null;
    case 'station':
      return { type: 'station' };
    case 'node':
      return { type: 'node', id: state.stop_id };
    case 'pathway':
      return { type: 'pathway', id: state.pathway_id };
    case 'level':
      return { type: 'level', id: state.level_id };
    case 'shape':
      return { type: 'shape', id: state.shape_id };
  }
}

/** The reverse, for a station's bundle id. */
export function stateOf(station: string, focus: StationFocus): PageState {
  switch (focus.type) {
    case 'station':
      return { type: 'station', station };
    case 'node':
      return { type: 'node', station, stop_id: focus.id };
    case 'pathway':
      return { type: 'pathway', station, pathway_id: focus.id };
    case 'level':
      return { type: 'level', station, level_id: focus.id };
    case 'shape':
      return { type: 'shape', station, shape_id: focus.id };
  }
}

/** The shape in focus; null while it is not loaded, and for other states. */
export function focusedShape(
  state: PageState,
  shapes: StationShapes | null | undefined
): StationShape | null {
  const focus = focusIn(state);
  return focus && shapeInFocus(focus, shapes);
}

/** The `level_index` of the focused level or of the focused node's level. */
export function focusedLevel(
  graph: PublishedGraph,
  state: PageState
): number | null {
  const id =
    state.type === 'level'
      ? state.level_id
      : state.type === 'node'
        ? graph.stops.get(state.stop_id)?.level_id
        : undefined;
  return levelIndex(graph.levels.get(id ?? ''));
}

/** Where a click on empty space leads: from a thing to its station, then home. */
export function stateAbove(state: PageState): PageState {
  return state.type === 'home' || state.type === 'station'
    ? { type: 'home' }
    : { type: 'station', station: state.station };
}

interface Resolved {
  state: PageState;
  /** The id that does not exist, when the state had to fall back. */
  missing: string | null;
}

/**
 * The state itself, or its nearest parent that exists. Without a graph the
 * station's rows are not loaded, and what is in it is taken at its word; so is
 * a shape while `shapes` is undefined. Null says that there are none.
 */
export function resolveState(
  state: PageState,
  hasStation: (id: string) => boolean,
  graph: PublishedGraph | null,
  shapes?: StationShapes | null
): Resolved {
  if (state.type === 'home') {
    return { state, missing: null };
  }
  const { station } = state;
  if (!hasStation(station)) {
    return { state: { type: 'home' }, missing: station };
  }
  if (state.type === 'station' || !graph) {
    return { state, missing: null };
  }
  const parent: PageState = { type: 'station', station };
  switch (state.type) {
    case 'node': {
      const stop = graph.stops.get(state.stop_id);
      return stop
        ? { state: stopState(graph, stop), missing: null }
        : { state: parent, missing: state.stop_id };
    }
    case 'pathway':
      return graph.pathways.has(state.pathway_id)
        ? { state, missing: null }
        : { state: parent, missing: state.pathway_id };
    case 'level':
      return graph.levels.has(state.level_id)
        ? { state, missing: null }
        : { state: parent, missing: state.level_id };
    case 'shape':
      return shapes === undefined || focusedShape(state, shapes)
        ? { state, missing: null }
        : { state: parent, missing: state.shape_id };
  }
}
