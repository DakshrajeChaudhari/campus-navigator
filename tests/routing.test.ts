import { describe, expect, it, beforeEach } from 'vitest';
import seedData from '@/data/campus-seed.json';
import {
  clearGraphIndexCache,
  findAccessibleRoute,
  UnknownNodeError,
  type CampusGraph,
} from '@/lib/routing';
import type { ProfileId } from '@/config/constants';

const baseGraph = seedData as CampusGraph;

function cloneGraph(overrides?: {
  version?: number;
  blockEdgeIds?: string[];
}): CampusGraph {
  const blocked = new Set(overrides?.blockEdgeIds ?? []);
  return {
    version: overrides?.version ?? baseGraph.version,
    nodes: baseGraph.nodes.map((n) => ({ ...n })),
    edges: baseGraph.edges.map((e) => ({
      ...e,
      status: blocked.has(e.id) ? 'blocked' : e.status,
    })),
  };
}

describe('Routing Engine (S1)', () => {
  beforeEach(() => {
    clearGraphIndexCache();
  });

  it('finds the shortest path for default profile from main-gate to library', () => {
    const graph = cloneGraph();
    const result = findAccessibleRoute(graph, 'main-gate', 'library', 'default');

    expect(result.reachable).toBe(true);
    expect(result.path).toEqual([
      'main-gate',
      'central-quad',
      'library-plaza',
      'library-stairs',
      'library',
    ]);
    expect(result.totalDistanceM).toBe(260);
    expect(result.detourExtraM).toBe(0);
    expect(result.steps).toHaveLength(4);
    expect(result.comparison.extraDistanceM).toBe(0);
    expect(result.comparison.unrestrictedDistanceM).toBe(result.totalDistanceM);
  });

  it('handles start === end cleanly with 0m distance and 1-node path', () => {
    const graph = cloneGraph();
    const result = findAccessibleRoute(graph, 'library', 'library', 'wheelchair');

    expect(result.reachable).toBe(true);
    expect(result.path).toEqual(['library']);
    expect(result.totalDistanceM).toBe(0);
    expect(result.detourExtraM).toBe(0);
    expect(result.steps).toEqual([]);
    expect(result.comparison.accessibleSteps).toBe(0);
    expect(result.comparison.estimatedWalkingMinutes).toBe(0);
  });

  it('throws UnknownNodeError for unknown start or end node', () => {
    const graph = cloneGraph();
    expect(() =>
      findAccessibleRoute(graph, 'nonexistent', 'library', 'default'),
    ).toThrow(UnknownNodeError);
    expect(() =>
      findAccessibleRoute(graph, 'main-gate', 'nonexistent', 'wheelchair'),
    ).toThrow(UnknownNodeError);
  });

  it('returns reachable: false when destination is disconnected', () => {
    const graph: CampusGraph = {
      version: 99,
      nodes: [
        { id: 'a', name: 'Node A', kind: 'gate', x: 0, y: 0 },
        { id: 'b', name: 'Node B', kind: 'building', x: 100, y: 100 },
      ],
      edges: [],
    };

    const result = findAccessibleRoute(graph, 'a', 'b', 'wheelchair');
    expect(result.reachable).toBe(false);
    expect(result.path).toEqual([]);
    expect(result.blockingSummary).toBeTruthy();
  });

  it('never uses a blocked edge in any profile route', () => {
    const graph = cloneGraph({
      blockEdgeIds: ['e-lib-plaza-lift', 'e-lib-plaza-lift-rev'],
    });
    const profiles: ProfileId[] = [
      'wheelchair',
      'crutches',
      'stroller',
      'low-vision',
      'default',
    ];

    for (const profile of profiles) {
      const result = findAccessibleRoute(graph, 'main-gate', 'library', profile);
      expect(result.reachable).toBe(true);
      expect(result.path).not.toContain('library-lift');
      for (const step of result.steps) {
        expect(step.edgeId).not.toBe('e-lib-plaza-lift');
      }
    }
  });

  it('reroutes wheelchair user via Library Ramp when Library Lift is out of service and explains why', () => {
    const graph = cloneGraph({
      version: 2,
      blockEdgeIds: ['e-lib-plaza-lift', 'e-lib-plaza-lift-rev'],
    });
    const reasons = new Map<string, string>([
      ['e-lib-plaza-lift', 'out of service'],
      ['e-lib-plaza-lift-rev', 'out of service'],
    ]);

    const result = findAccessibleRoute(
      graph,
      'main-gate',
      'library',
      'wheelchair',
      reasons,
    );

    expect(result.reachable).toBe(true);
    expect(result.path).toEqual([
      'main-gate',
      'central-quad',
      'library-plaza',
      'library-ramp',
      'library',
    ]);
    expect(result.totalDistanceM).toBe(310);
    expect(result.baselineDistanceM).toBe(260);
    expect(result.detourExtraM).toBe(50);
    expect(result.comparison.extraDistanceM).toBe(50);
    expect(result.comparison.unrestrictedDistanceM).toBe(260);
    expect(result.comparison.unrestrictedSteps).toBe(4);
    expect(result.comparison.accessibleSteps).toBe(4);
    expect(result.comparison.estimatedWalkingMinutes).toBeGreaterThan(0);
    expect(result.avoidedReasons.some((r) => r.reason === 'Avoided Library Lift: out of service')).toBe(true);
  });

  it('returns reachable: false and lists blocking obstacles when all routes to destination are blocked', () => {
    const graph = cloneGraph({
      blockEdgeIds: [
        'e-lib-stairs-lib',
        'e-lib-stairs-lib-rev',
        'e-lib-lift-lib',
        'e-lib-lift-lib-rev',
        'e-lib-ramp-lib',
        'e-lib-ramp-lib-rev',
        'e-lib-east-cross',
        'e-lib-east-cross-rev',
        'e-lib-arts',
        'e-lib-arts-rev',
      ],
    });
    const reasons = new Map<string, string>([
      ['e-lib-lift-lib', 'out of service'],
      ['e-lib-ramp-lib', 'blocked by scaffolding'],
    ]);

    const result = findAccessibleRoute(
      graph,
      'main-gate',
      'library',
      'wheelchair',
      reasons,
    );

    expect(result.reachable).toBe(false);
    expect(result.blockingSummary).toContain('out of service');
    expect(result.blockingSummary).toContain('blocked by scaffolding');
    expect(result.comparison.accessibleSteps).toBeNull();
  });

  it('produces distinct valid routes across profiles where data allows', () => {
    const graph = cloneGraph();

    // From main-gate to science-hall:
    // - default: main-gate -> cobble-lane -> science-stairs -> science-hall (265m)
    // - wheelchair: main-gate -> central-quad -> quad-ramp -> science-lift -> science-hall (320m)
    // - low-vision: main-gate -> west-crossing -> north-plaza -> library-plaza -> library-lift -> library -> east-crossing -> science-hall (tactile + lit)
    const defaultRoute = findAccessibleRoute(graph, 'main-gate', 'science-hall', 'default');
    const wheelchairRoute = findAccessibleRoute(graph, 'main-gate', 'science-hall', 'wheelchair');
    const strollerRoute = findAccessibleRoute(graph, 'main-gate', 'science-hall', 'stroller');
    const crutchesRoute = findAccessibleRoute(graph, 'main-gate', 'science-hall', 'crutches');
    const lowVisionRoute = findAccessibleRoute(graph, 'main-gate', 'science-hall', 'low-vision');

    expect(defaultRoute.reachable).toBe(true);
    expect(wheelchairRoute.reachable).toBe(true);
    expect(strollerRoute.reachable).toBe(true);
    expect(crutchesRoute.reachable).toBe(true);
    expect(lowVisionRoute.reachable).toBe(true);

    // Check that profiles actually differentiate
    expect(defaultRoute.path).not.toEqual(wheelchairRoute.path);
    expect(lowVisionRoute.path).not.toEqual(defaultRoute.path);
    expect(crutchesRoute.path).not.toEqual(defaultRoute.path);

    // Wheelchair vs Stroller: main-gate -> cobble-lane (1.1m wide, 9% slope)
    const wcToCobble = findAccessibleRoute(graph, 'main-gate', 'cobble-lane', 'wheelchair');
    const strollerToCobble = findAccessibleRoute(graph, 'main-gate', 'cobble-lane', 'stroller');
    expect(wcToCobble.reachable).toBe(true);
    expect(strollerToCobble.reachable).toBe(true);
    expect(strollerToCobble.path).toEqual(['main-gate', 'cobble-lane']);
    expect(wcToCobble.path).toEqual(['main-gate', 'central-quad', 'south-plaza', 'cobble-lane']);
  });

  it('rebuilds cached adjacency list when graph version changes and works with cold cache', () => {
    const v1 = cloneGraph({ version: 1 });
    const coldResult = findAccessibleRoute(v1, 'main-gate', 'library', 'wheelchair');
    expect(coldResult.path).toContain('library-lift');

    const v2 = cloneGraph({
      version: 2,
      blockEdgeIds: ['e-lib-plaza-lift', 'e-lib-plaza-lift-rev'],
    });
    const updatedResult = findAccessibleRoute(v2, 'main-gate', 'library', 'wheelchair');
    expect(updatedResult.path).toContain('library-ramp');
    expect(updatedResult.path).not.toContain('library-lift');
  });

  it('routes safely for every profile and every seed node pair', () => {
    const graph = cloneGraph();
    const profiles: ProfileId[] = ['wheelchair', 'crutches', 'stroller', 'low-vision', 'default'];
    for (const profile of profiles) {
      for (const start of graph.nodes) {
        for (const end of graph.nodes) {
          const route = findAccessibleRoute(graph, start.id, end.id, profile);
          expect(route.totalDistanceM).toBeGreaterThanOrEqual(0);
          if (route.reachable) {
            expect(route.path[0]).toBe(start.id);
            expect(route.path.at(-1)).toBe(end.id);
          } else {
            expect(route.path).toEqual([]);
          }
          if (start.id === end.id) expect(route.steps).toHaveLength(0);
        }
      }
    }
  });
});
