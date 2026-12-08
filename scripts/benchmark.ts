import { performance } from 'node:perf_hooks';
import {
  clearGraphIndexCache,
  findAccessibleRoute,
  type CampusEdge,
  type CampusGraph,
  type CampusNode,
} from '../src/lib/routing';

function buildSyntheticGraph(nodeCount: number): CampusGraph {
  const nodes: CampusNode[] = [];
  const edges: CampusEdge[] = [];

  for (let i = 0; i < nodeCount; i += 1) {
    nodes.push({
      id: `n-${i}`,
      name: `Node ${i}`,
      kind: i === 0 ? 'gate' : i === nodeCount - 1 ? 'building' : 'crossing',
      x: (i * 17) % 1000,
      y: (i * 31) % 600,
    });
  }

  let edgeIdx = 0;
  for (let i = 0; i < nodeCount - 1; i += 1) {
    const targets = [i + 1];
    if (i + 7 < nodeCount) targets.push(i + 7);
    if (i + 29 < nodeCount) targets.push(i + 29);

    for (const target of targets) {
      const isStepFree = edgeIdx % 5 !== 0;
      const distance = 25 + (edgeIdx % 80);
      edges.push({
        id: `e-${edgeIdx}`,
        from: `n-${i}`,
        to: `n-${target}`,
        label: `Segment ${edgeIdx}`,
        distance_m: distance,
        step_free: isStepFree,
        has_lift: edgeIdx % 11 === 0,
        slope_pct: isStepFree ? edgeIdx % 7 : 12,
        width_m: 1.5 + (edgeIdx % 3) * 0.5,
        surface: edgeIdx % 4 === 0 ? 'cobble' : 'paved',
        lit: edgeIdx % 6 !== 0,
        status: 'open',
      });
      edgeIdx += 1;
    }
  }

  return { version: nodeCount, nodes, edges };
}

function benchmarkSize(nodeCount: number): void {
  clearGraphIndexCache();
  const graph = buildSyntheticGraph(nodeCount);
  const startId = 'n-0';
  const endId = `n-${nodeCount - 1}`;

  const t0 = performance.now();
  const coldResult = findAccessibleRoute(graph, startId, endId, 'wheelchair');
  const t1 = performance.now();

  const warmRuns = 10;
  const t2 = performance.now();
  for (let i = 0; i < warmRuns; i += 1) {
    findAccessibleRoute(graph, startId, endId, 'wheelchair');
  }
  const t3 = performance.now();

  console.log(
    `[Benchmark] nodes=${graph.nodes.length}, edges=${graph.edges.length}, reachable=${coldResult.reachable}, pathLen=${coldResult.path.length}, coldMs=${(t1 - t0).toFixed(2)}ms, warmAvgMs=${((t3 - t2) / warmRuns).toFixed(2)}ms`,
  );
}

benchmarkSize(1000);
benchmarkSize(10000);
