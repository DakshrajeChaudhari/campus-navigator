import type { CampusEdge, CampusGraph, CampusNode } from './types';

export interface GraphIndex {
  readonly version: number;
  readonly nodeMap: ReadonlyMap<string, CampusNode>;
  readonly adjacency: ReadonlyMap<string, readonly CampusEdge[]>;
}

const MAX_CACHE_ENTRIES = 8;
const indexCache = new Map<string, GraphIndex>();

/**
 * Builds a deterministic node lookup map and adjacency list from a CampusGraph.
 * Pure function with no external side effects.
 */
export function buildGraphIndex(graph: CampusGraph): GraphIndex {
  const nodeMap = new Map<string, CampusNode>();
  const adjacency = new Map<string, CampusEdge[]>();

  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
    adjacency.set(node.id, []);
  }

  for (const edge of graph.edges) {
    const list = adjacency.get(edge.from);
    if (list) {
      list.push(edge);
    } else {
      adjacency.set(edge.from, [edge]);
    }
  }

  return {
    version: graph.version,
    nodeMap,
    adjacency,
  };
}

/**
 * Returns a cached GraphIndex keyed by graph version and node/edge counts.
 * Rebuilds automatically when the graph version changes; safe when cold in serverless.
 */
export function getCachedGraphIndex(graph: CampusGraph): GraphIndex {
  const cacheKey = `${graph.version}:${graph.nodes.length}:${graph.edges.length}`;
  const cached = indexCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const built = buildGraphIndex(graph);
  if (indexCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = indexCache.keys().next().value;
    if (oldestKey !== undefined) {
      indexCache.delete(oldestKey);
    }
  }
  indexCache.set(cacheKey, built);
  return built;
}

/**
 * Clears the in-process graph index cache. Useful for deterministic testing.
 */
export function clearGraphIndexCache(): void {
  indexCache.clear();
}
