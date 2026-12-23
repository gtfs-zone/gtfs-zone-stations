/** What the map lights for a focus; everything else in the station is dimmed. */

import type { PageState } from './page-state';
import {
  levelIndex,
  linksOf,
  parentOf,
  type Connection,
  type StationGraph,
} from './station-graph';

export interface Spotlight {
  /** The focused stop, the station's own included. */
  node: string | null;
  /** The focused pathway, by the id of the row that is drawn. */
  pathway: string | null;
  /** The focus and its neighbours; null when nothing is dimmed. */
  lit: { nodes: ReadonlySet<string>; pathways: ReadonlySet<string> } | null;
}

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

export function spotlightOf(graph: StationGraph, state: PageState): Spotlight {
  switch (state.type) {
    case 'home':
      return { node: null, pathway: null, lit: null };
    case 'station':
      return { node: graph.station.stop_id, pathway: null, lit: null };
    case 'node': {
      const { stop_id: id } = state;
      const links = linksOf(graph, id);
      const stop = graph.stops.get(id);
      const parent = stop && parentOf(graph, stop);
      return {
        node: id,
        pathway: null,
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
        node: null,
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
        node: null,
        pathway: null,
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
  }
}
