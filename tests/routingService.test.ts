import { describe, expect, it } from 'vitest';
import { InMemoryCampusRepository } from '@/repositories';
import { getCampusSnapshot, calculateRoute, buildObstacleReasonMap } from '@/services/routingService';
import type { ObstacleReport } from '@/repositories';

function report(status: ObstacleReport['status'], title: string, edgeId = 'e-lib-plaza-lift'): ObstacleReport {
  return {
    id: `${status}-${title}`, edgeId, edgeLabel: 'Library Lift', nodeId: 'library-lift',
    title, description: 'Lift is unavailable today.', category: 'lift_outage', status,
    dedupeKey: title, reportCount: 1, createdAt: '2026-01-01', updatedAt: '2026-01-02',
    reviewedAt: null, resolvedAt: null,
  };
}

describe('routing services', () => {
  it('builds a snapshot with only verified obstacles and status counts', async () => {
    const repo = new InMemoryCampusRepository();
    await repo.saveReport(report('verified', 'Library Lift: out of service'));
    await repo.saveReport(report('pending', 'Possible issue', 'e-main-central'));
    await repo.saveReport(report('rejected', 'False alarm', 'e-east-north'));
    const snapshot = await getCampusSnapshot(repo);
    expect(snapshot.verifiedObstacles).toHaveLength(1);
    expect(snapshot.statusStrip).toEqual({ activeVerifiedObstacles: 1, pendingReports: 1 });
    expect(snapshot.demoMode).toBe(true);
  });

  it('routes using only verified reports and maps reasons to reverse segments', async () => {
    const repo = new InMemoryCampusRepository();
    const pending = report('pending', 'Library Lift: still broken');
    await repo.saveReport(pending);
    expect((await calculateRoute(repo, 'main-gate', 'library', 'wheelchair')).path).toContain('library-lift');
    const verified = { ...pending, status: 'verified' as const, title: 'Library Lift - out of order' };
    const graph = await repo.getGraph();
    const reasons = buildObstacleReasonMap(graph, [verified, { ...verified, status: 'rejected' }]);
    expect(reasons.get('e-lib-plaza-lift')).toBe('out of order');
    expect(reasons.get('e-lib-plaza-lift-rev')).toBe('out of order');
    expect(buildObstacleReasonMap(graph, [{ ...verified, title: 'Lift broken', edgeId: 'unknown-edge' }]).get('unknown-edge')).toBe('Lift broken');
    const reverseReport = { ...verified, edgeId: 'e-lib-plaza-lift-rev', title: 'Different wording' };
    expect(buildObstacleReasonMap(graph, [reverseReport]).get('e-lib-plaza-lift')).toBe('Different wording');
  });
});
