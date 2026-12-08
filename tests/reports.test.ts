import { describe, expect, it, beforeEach } from 'vitest';
import { InMemoryCampusRepository } from '@/repositories';
import {
  computeHotspots,
  RateLimitExceededError,
  submitObstacleReport,
  UnknownEdgeError,
} from '@/services/reportService';
import { SECURITY_CONFIG } from '@/config/constants';
import type { ObstacleReport } from '@/repositories';

describe('Reporting & Hotspots Service (S2)', () => {
  let repo: InMemoryCampusRepository;

  beforeEach(() => {
    repo = new InMemoryCampusRepository();
  });

  it('creates a pending report for a valid edge', async () => {
    const result = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Elevator doors are stuck on ground floor.',
        category: 'lift_outage',
      },
      '10.0.0.1',
    );

    expect(result.deduplicated).toBe(false);
    expect(result.report.status).toBe('pending');
    expect(result.report.reportCount).toBe(1);
    expect(result.report.edgeLabel).toBe('Library Lift');

    const stored = await repo.getReports();
    expect(stored).toHaveLength(1);
  });

  it('deduplicates near-identical reports and increments reportCount', async () => {
    const first = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Lift is not responding.',
        category: 'lift_outage',
      },
      '10.0.0.1',
    );

    const second = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: '  library lift   out of service! ',
        description: 'Still broken at noon.',
        category: 'lift_outage',
      },
      '10.0.0.2',
    );

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.report.id).toBe(first.report.id);
    expect(second.report.reportCount).toBe(2);

    const stored = await repo.getReports();
    expect(stored).toHaveLength(1);
  });

  it('rejects unknown edgeId', async () => {
    await expect(
      submitObstacleReport(
        repo,
        {
          edgeId: 'e-does-not-exist',
          title: 'Broken ramp',
          description: 'Ramp is blocked.',
          category: 'blocked_ramp',
        },
        '10.0.0.1',
      ),
    ).rejects.toThrow(UnknownEdgeError);
  });

  it('enforces rate limiting on report submissions', async () => {
    for (let i = 0; i < SECURITY_CONFIG.reportRateLimitMax; i += 1) {
      await submitObstacleReport(
        repo,
        {
          edgeId: 'e-lib-plaza-lift',
          title: `Unique obstacle report ${i}`,
          description: 'Testing rate limit boundary.',
          category: 'construction',
        },
        '10.0.0.99',
      );
    }

    await expect(
      submitObstacleReport(
        repo,
        {
          edgeId: 'e-lib-plaza-lift',
          title: 'One report too many',
          description: 'Should be rate limited.',
          category: 'construction',
        },
        '10.0.0.99',
      ),
    ).rejects.toThrow(RateLimitExceededError);
  });

  it('computes hotspots for edges with repeated reports', async () => {
    await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Stuck on level 1.',
        category: 'lift_outage',
      },
      '10.0.0.1',
    );
    await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Still stuck.',
        category: 'lift_outage',
      },
      '10.0.0.2',
    );
    await submitObstacleReport(
      repo,
      {
        edgeId: 'e-main-central',
        title: 'Puddle on main walkway',
        description: 'Minor puddle.',
        category: 'surface_hazard',
      },
      '10.0.0.3',
    );

    const reports = await repo.getReports();
    const hotspots = computeHotspots(reports);

    expect(hotspots).toHaveLength(1);
    expect(hotspots[0]?.edgeId).toBe('e-lib-plaza-lift');
    expect(hotspots[0]?.totalReports).toBe(2);
  });

  it('aggregates pending and verified reports, skips rejected reports, and applies the threshold', () => {
    const make = (id: string, status: ObstacleReport['status'], reportCount: number, updatedAt: string): ObstacleReport => ({
      id, edgeId: id === 'small' ? 'edge-2' : 'edge-1', edgeLabel: 'Path One', nodeId: 'node-1', title: id,
      description: 'A report description.', category: 'construction', status,
      dedupeKey: id, reportCount, createdAt: updatedAt, updatedAt, reviewedAt: null, resolvedAt: null,
    });
    expect(computeHotspots([], 1)).toEqual([]);
    const results = computeHotspots([
      make('verified', 'verified', 2, '2026-01-01'),
      make('pending', 'pending', 1, '2026-01-02'),
      make('rejected', 'rejected', 20, '2026-01-03'),
      make('small', 'pending', 1, '2026-01-04'),
    ], 3);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ totalReports: 3, verifiedCount: 1, pendingCount: 1, latestTitle: 'pending' });
  });
});
