import { describe, expect, it } from 'vitest';
import type { ObstacleReport } from '@/repositories';
import { getCampusStatusStrip } from '@/services/routingService';

function report(status: ObstacleReport['status'], id: string): ObstacleReport {
  return {
    id, edgeId: `edge-${id}`, edgeLabel: 'Test path', nodeId: 'main-gate',
    title: 'Test issue', description: 'Test description', category: 'construction',
    status, dedupeKey: id, reportCount: 1, createdAt: '', updatedAt: '',
    reviewedAt: null, resolvedAt: null,
  };
}

describe('campus status strip', () => {
  it('summarizes zero reports', () => {
    expect(getCampusStatusStrip([])).toEqual({ activeVerifiedObstacles: 0, pendingReports: 0 });
  });
  it('counts active and pending reports', () => {
    expect(getCampusStatusStrip([report('verified', 'a'), report('verified', 'b'), report('pending', 'c')])).toEqual({ activeVerifiedObstacles: 2, pendingReports: 1 });
  });
  it('shows zero active obstacles when reports are only pending', () => {
    expect(getCampusStatusStrip([report('pending', 'a')])).toEqual({ activeVerifiedObstacles: 0, pendingReports: 1 });
  });
});
