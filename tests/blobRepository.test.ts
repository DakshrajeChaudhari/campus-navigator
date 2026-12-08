import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface StoredBlob {
  url: string;
  pathname: string;
  uploadedAt: Date;
  body: string;
}

const { store } = vi.hoisted(() => ({
  store: new Map<string, StoredBlob>(),
}));

vi.mock('@vercel/blob', () => ({
  put: vi.fn(async (pathname: string, body: string) => {
    const url = `https://blob.test/${pathname}`;
    store.set(url, { url, pathname, uploadedAt: new Date(), body });
    return { url, pathname, contentType: 'application/json' };
  }),
  list: vi.fn(async ({ prefix }: { prefix: string }) => ({
    blobs: [...store.values()]
      .filter((blob) => blob.pathname.startsWith(prefix))
      .map((blob) => ({
        url: blob.url,
        downloadUrl: blob.url,
        pathname: blob.pathname,
        size: blob.body.length,
        uploadedAt: blob.uploadedAt,
        etag: 'etag',
      })),
    hasMore: false,
  })),
  del: vi.fn(async (urls: string[]) => {
    for (const url of urls) {
      store.delete(url);
    }
  }),
}));

import { BlobCampusRepository } from '@/repositories';
import type { ObstacleReport } from '@/repositories';

function buildReport(id: string): ObstacleReport {
  const sequence = id.slice(-1).padStart(2, '0');
  const createdAt = `2026-01-01T00:00:${sequence}.000Z`;
  return {
    id,
    edgeId: 'edge-library-main',
    edgeLabel: 'Library walkway',
    nodeId: 'library',
    title: 'Blocked ramp',
    description: 'Ramp blocked by construction barriers',
    category: 'blocked-path',
    status: 'pending',
    dedupeKey: `edge-library-main:blocked-path`,
    reportCount: 1,
    createdAt,
    updatedAt: createdAt,
    reviewedAt: null,
  } as ObstacleReport;
}

describe('BlobCampusRepository', () => {
  const repo = new BlobCampusRepository('test-token');

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('fetch', async (url: string) => {
      const blob = store.get(url);
      if (!blob) {
        return new Response('not found', { status: 404 });
      }
      return new Response(blob.body, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('seeds the graph on first read and reports persistent mode', async () => {
    expect(repo.isDemoMode()).toBe(false);

    const graph = await repo.getGraph();
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(store.size).toBe(1);

    const again = await repo.getGraph();
    expect(again.version).toBe(graph.version);
    expect(store.size).toBe(1);
  });

  it('round-trips obstacle reports and keeps a single blob version', async () => {
    await repo.saveReport(buildReport('report-1'));
    await repo.saveReport(buildReport('report-2'));

    const reports = await repo.getReports();
    expect(reports.map((report) => report.id)).toEqual(['report-2', 'report-1']);

    const found = await repo.getReportById('report-1');
    expect(found?.title).toBe('Blocked ramp');
    expect(store.size).toBe(1);
  });

  it('increments rate-limit buckets until the window is exhausted', async () => {
    const first = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(first).toMatchObject({ allowed: true, remaining: 1 });

    const second = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(second.allowed).toBe(true);

    const third = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(third).toMatchObject({ allowed: false, remaining: 0 });
  });

  it('accumulates reroute stats across reads', async () => {
    await repo.recordRerouteImpact({
      affectedByVerifiedObstacle: true,
      extraDistanceM: 45.4,
      avoidedObstacleLabels: ['Library lift out of service'],
    });
    const stats = await repo.recordRerouteImpact({
      affectedByVerifiedObstacle: false,
      extraDistanceM: 0,
      avoidedObstacleLabels: [],
    });

    expect(stats.totalRouteRequests).toBe(2);
    expect(stats.affectedRouteRequests).toBe(1);
    expect(stats.totalExtraDistanceM).toBe(45);
    expect(stats.avoidedObstacleCounts['Library lift out of service']).toBe(1);
  });
});
