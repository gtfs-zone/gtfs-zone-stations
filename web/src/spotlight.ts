/** What the map lights for a focus; everything else in the station is dimmed. */

import type { PageState } from './page-state';
import {
  levelIndex,
  linksOf,
  parentOf,
  type Connection,
  type StationGraph,
} from './station-graph';
import { stopsWithin } from './shape-relations';
import type { StationShape } from './station-shapes';

export interface Spotlight {
  /** The focused stop, the station's own included. */
  node: string | null;
  /** The focused pathway, by the id of the row that is drawn. */
  pathway: string | null;
  /** The focused OSM shape. */
  shape: string | null;
  /** The focus and its neighbours; null when nothing is dimmed. */
  lit: { nodes: ReadonlySet<string>; pathways: ReadonlySet<string> } | null;
}

export const NO_SPOTLIGHT: Spotlight = {
  node: null,
  pathway: null,
  shape: null,
  lit: null,
};

const drawnIds = (connections: readonly Connection[]) =>
  new Set(connections.map(({ row }) => row.pathway_id));

/** The `level_index` of the focused level or of the focused node's level. */
export function focusedLevel(
  graph: StationGraph,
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

/** @param shape the shape in focus, once it is loaded */
export function spotlightOf(
  graph: StationGraph,
  state: PageState,
  shape: StationShape | null = null
): Spotlight {
  switch (state.type) {
    case 'home':
      return NO_SPOTLIGHT;
    case 'station':
      return { ...NO_SPOTLIGHT, node: graph.station.stop_id };
    case 'node': {
      const { stop_id: id } = state;
      const links = linksOf(graph, id);
      const stop = graph.stops.get(id);
      const parent = stop && parentOf(graph, stop);
      return {
        ...NO_SPOTLIGHT,
        node: id,
        lit: {
          nodes: new Set([
            id,
            ...links.map(({ otherId }) => otherId),
            ...(graph.children.get(id) ?? []).map(({ stop_id }) => stop_id),
            ...(parent ? [parent.stop_id] : []),
          ]),
          pathways: drawnIds(links.map(({ connection }) => connection)),
        },
      };
    }
    case 'pathway': {
      const connection = graph.pathways.get(state.pathway_id);
      const row = connection?.row;
      return {
        ...NO_SPOTLIGHT,
        pathway: row?.pathway_id ?? null,
        lit: {
          nodes: new Set(row ? [row.from_stop_id, row.to_stop_id] : []),
          pathways: drawnIds(connection ? [connection] : []),
        },
      };
    }
    case 'level': {
      const nodes = new Set(
        graph.bundle.stops
          .filter(({ level_id }) => level_id === state.level_id)
          .map(({ stop_id }) => stop_id)
      );
      return {
        ...NO_SPOTLIGHT,
        lit: {
          nodes,
          // Either end is enough, so that the stairs off the level stay lit.
          pathways: drawnIds(
            graph.connections.filter(
              ({ row }) =>
                nodes.has(row.from_stop_id) || nodes.has(row.to_stop_id)
            )
          ),
        },
      };
    }
    case 'shape':
      return shape
        ? {
            ...NO_SPOTLIGHT,
            shape: shape.id,
            lit: {
              nodes: new Set(
                stopsWithin(graph, shape).map(({ stop_id }) => stop_id)
              ),
              pathways: new Set(),
            },
          }
        : NO_SPOTLIGHT;
  }
}
