import { WALKING_SPEED_MPS, type ProfileId } from '@/config/constants';
import { getCachedGraphIndex, type GraphIndex } from './graph';
import { MinHeap } from './heap';
import { evaluateEdgeForProfile } from './profiles';
import {
  UnknownNodeError,
  type AvoidedReason,
  type CampusEdge,
  type CampusGraph,
  type RouteResult,
  type RouteStep,
} from './types';

interface ShortestPathInternal {
  reachable: boolean;
  path: string[];
  edgesUsed: CampusEdge[];
  totalDistanceM: number;
  blockedOrIneligibleReasons: AvoidedReason[];
  penalisedReasons: AvoidedReason[];
}

/**
 * Finds the optimal accessible route between two campus nodes using Dijkstra's
 * algorithm with a binary min-heap priority queue (skipping stale entries),
 * running in O((V + E) log V) time.
 *
 * Also computes the unrestricted `default` baseline distance on the same graph
 * (ignoring verified/blocked status only if needed? No — baseline uses `default`
 * profile on the current graph, or open baseline if `default` is blocked) to
 * report detour impact.
 *
 * @throws {UnknownNodeError} When `startId` or `endId` does not exist in `graph`.
 */
export function findAccessibleRoute(
  graph: CampusGraph,
  startId: string,
  endId: string,
  profile: ProfileId,
  obstacleReasons?: ReadonlyMap<string, string>,
): RouteResult {
  const index = getCachedGraphIndex(graph);
  if (!index.nodeMap.has(startId)) {
    throw new UnknownNodeError(startId);
  }
  if (!index.nodeMap.has(endId)) {
    throw new UnknownNodeError(endId);
  }

  if (startId === endId) {
    return {
      reachable: true,
      profile,
      startId,
      endId,
      path: [startId],
      totalDistanceM: 0,
      baselineDistanceM: 0,
      detourExtraM: 0,
      detourPct: 0,
      steps: [],
      avoidedReasons: [],
      blockingSummary: null,
      comparison: { unrestrictedDistanceM: 0, unrestrictedSteps: 0, accessibleSteps: 0, extraDistanceM: 0, steepestSlopePct: 0, estimatedWalkingMinutes: 0, walkingSpeedMps: WALKING_SPEED_MPS[profile] },
    };
  }

  const accessible = runDijkstra(index, startId, endId, profile, obstacleReasons);

  // Compute unrestricted baseline (default profile on unblocked graph) for detour impact
  const baseline = runDijkstra(index, startId, endId, 'default', undefined, true);
  const baselineDistanceM = baseline.reachable ? baseline.totalDistanceM : null;

  if (!accessible.reachable) {
    const blockedReasons = collectRelevantBlockers(
      graph.edges,
      profile,
      obstacleReasons,
    );
    const summaryParts = blockedReasons
      .filter((r) => r.kind === 'blocked')
      .map((r) => r.reason);
    const blockingSummary =
      summaryParts.length > 0
        ? `No accessible route available for profile "${profile}". Blocking obstacles: ${summaryParts.join('; ')}.`
        : `No accessible route available from "${startId}" to "${endId}" for profile "${profile}".`;

    return {
      reachable: false,
      profile,
      startId,
      endId,
      path: [],
      totalDistanceM: 0,
      baselineDistanceM,
      detourExtraM: null,
      detourPct: null,
      steps: [],
      avoidedReasons: blockedReasons,
      blockingSummary,
      comparison: { unrestrictedDistanceM: baselineDistanceM, unrestrictedSteps: baseline.reachable ? baseline.edgesUsed.length : null, accessibleSteps: null, extraDistanceM: null, steepestSlopePct: null, estimatedWalkingMinutes: null, walkingSpeedMps: WALKING_SPEED_MPS[profile] },
    };
  }

  const steps = buildRouteSteps(accessible.edgesUsed, index);
  const avoidedReasons = deduplicateReasons([
    ...accessible.blockedOrIneligibleReasons,
    ...accessible.penalisedReasons,
  ]);

  const detourExtraM =
    baselineDistanceM !== null
      ? Math.max(0, Math.round(accessible.totalDistanceM - baselineDistanceM))
      : null;
  const detourPct =
    baselineDistanceM !== null && baselineDistanceM > 0 && detourExtraM !== null
      ? Math.round((detourExtraM / baselineDistanceM) * 100)
      : baselineDistanceM === 0
        ? 0
        : null;

  return {
    reachable: true,
    profile,
    startId,
    endId,
    path: accessible.path,
    totalDistanceM: Math.round(accessible.totalDistanceM),
    baselineDistanceM: baselineDistanceM !== null ? Math.round(baselineDistanceM) : null,
    detourExtraM,
    detourPct,
    steps,
    avoidedReasons,
    blockingSummary: null,
    comparison: {
      unrestrictedDistanceM: baselineDistanceM,
      unrestrictedSteps: baseline.reachable ? baseline.edgesUsed.length : null,
      accessibleSteps: accessible.edgesUsed.length,
      extraDistanceM: detourExtraM,
      steepestSlopePct: Math.max(0, ...accessible.edgesUsed.map((edge) => edge.slope_pct)),
      estimatedWalkingMinutes: Math.round((accessible.totalDistanceM / WALKING_SPEED_MPS[profile] / 60) * 10) / 10,
      walkingSpeedMps: WALKING_SPEED_MPS[profile],
    },
  };
}

function runDijkstra(
  index: GraphIndex,
  startId: string,
  endId: string,
  profile: ProfileId,
  obstacleReasons?: ReadonlyMap<string, string>,
  ignoreStatusForBaseline = false,
): ShortestPathInternal {
  const bestCost = new Map<string, number>();
  const prevNode = new Map<string, string>();
  const prevEdge = new Map<string, CampusEdge>();
  const heap = new MinHeap<string>();
  const blockedOrIneligibleReasons: AvoidedReason[] = [];
  const penalisedByEdge = new Map<string, AvoidedReason>();

  bestCost.set(startId, 0);
  heap.push(0, startId);

  while (!heap.isEmpty()) {
    const current = heap.pop();
    if (!current) {
      break;
    }
    const { priority: currentCost, value: nodeId } = current;
    const knownBest = bestCost.get(nodeId);

    // Skip stale priority queue entries
    if (knownBest === undefined || currentCost > knownBest) {
      continue;
    }

    if (nodeId === endId) {
      break;
    }

    const outgoing = index.adjacency.get(nodeId) ?? [];
    for (const edge of outgoing) {
      const evaluation = ignoreStatusForBaseline
        ? { eligible: true, weight: edge.distance_m }
        : evaluateEdgeForProfile(edge, profile, obstacleReasons);

      if (!evaluation.eligible) {
        if (evaluation.avoidedReason) {
          blockedOrIneligibleReasons.push(evaluation.avoidedReason);
        }
        continue;
      }

      if (evaluation.avoidedReason?.kind === 'penalised') {
        penalisedByEdge.set(edge.id, evaluation.avoidedReason);
      }

      const nextCost = currentCost + evaluation.weight;
      const existingCost = bestCost.get(edge.to);
      if (existingCost === undefined || nextCost < existingCost) {
        bestCost.set(edge.to, nextCost);
        prevNode.set(edge.to, nodeId);
        prevEdge.set(edge.to, edge);
        heap.push(nextCost, edge.to);
      }
    }
  }

  if (!bestCost.has(endId)) {
    return {
      reachable: false,
      path: [],
      edgesUsed: [],
      totalDistanceM: 0,
      blockedOrIneligibleReasons,
      penalisedReasons: [],
    };
  }

  const path: string[] = [];
  const edgesUsed: CampusEdge[] = [];
  let cursor: string | undefined = endId;

  while (cursor !== undefined) {
    path.push(cursor);
    if (cursor === startId) {
      break;
    }
    const edge = prevEdge.get(cursor);
    if (edge) {
      edgesUsed.push(edge);
    }
    cursor = prevNode.get(cursor);
  }

  path.reverse();
  edgesUsed.reverse();

  const totalDistanceM = edgesUsed.reduce((sum, e) => sum + e.distance_m, 0);
  const usedPenalties = edgesUsed
    .map((e) => penalisedByEdge.get(e.id))
    .filter((r): r is AvoidedReason => r !== undefined);

  return {
    reachable: true,
    path,
    edgesUsed,
    totalDistanceM,
    blockedOrIneligibleReasons,
    penalisedReasons: usedPenalties,
  };
}

function buildRouteSteps(
  edges: readonly CampusEdge[],
  index: GraphIndex,
): RouteStep[] {
  return edges.map((edge) => {
    const fromName = index.nodeMap.get(edge.from)?.name ?? edge.from;
    const toName = index.nodeMap.get(edge.to)?.name ?? edge.to;
    const traits: string[] = [`${edge.distance_m}m`, edge.surface];
    traits.push(edge.step_free ? 'step-free' : 'stairs');
    if (edge.has_lift) {
      traits.push('lift');
    }
    if (!edge.lit) {
      traits.push('unlit');
    }

    return {
      edgeId: edge.id,
      fromId: edge.from,
      fromName,
      toId: edge.to,
      toName,
      label: edge.label,
      distanceM: edge.distance_m,
      instruction: `From ${fromName}, take ${edge.label} to ${toName} (${traits.join(', ')}).`,
      stepFree: edge.step_free,
      hasLift: edge.has_lift,
      surface: edge.surface,
      lit: edge.lit,
      slopePct: edge.slope_pct,
    };
  });
}

function collectRelevantBlockers(
  edges: readonly CampusEdge[],
  profile: ProfileId,
  obstacleReasons?: ReadonlyMap<string, string>,
): AvoidedReason[] {
  const reasons: AvoidedReason[] = [];
  for (const edge of edges) {
    const evalResult = evaluateEdgeForProfile(edge, profile, obstacleReasons);
    if (!evalResult.eligible && evalResult.avoidedReason) {
      reasons.push(evalResult.avoidedReason);
    }
  }
  return deduplicateReasons(reasons);
}

function deduplicateReasons(reasons: readonly AvoidedReason[]): AvoidedReason[] {
  const seen = new Set<string>();
  const result: AvoidedReason[] = [];
  for (const r of reasons) {
    const key = `${r.kind}:${r.edgeLabel}:${r.reason}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(r);
    }
  }
  return result;
}
