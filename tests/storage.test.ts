import { describe, expect, it, vi } from 'vitest';
import { adminReportListQuerySchema, PayloadTooLargeError, readJsonWithLimit } from '@/validators/schemas';
import {
  CorruptedStorageError,
  parseStoredGraph,
  parseStoredReports,
  parseStoredRerouteStats,
  InMemoryCampusRepository,
  getCampusRepository,
} from '@/repositories';

describe('Storage Resilience (S2)', () => {
  it('does not reparse the imported seed JSON during repeated graph reads', async () => {
    const repo = new InMemoryCampusRepository();
    const parse = vi.spyOn(JSON, 'parse');
    await repo.getGraph();
    await repo.getGraph();
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it('throws CorruptedStorageError on malformed graph JSON or structure', () => {
    expect(() => parseStoredGraph('{not-valid-json')).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredGraph({ version: 'bad' })).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredGraph(null)).toThrow(CorruptedStorageError);
  });

  it('throws CorruptedStorageError on malformed reports JSON or entries', () => {
    expect(() => parseStoredReports('{"not":"an-array"}')).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredReports('broken-json')).toThrow(
      CorruptedStorageError,
    );
    expect(() =>
      parseStoredReports([{ id: 123, edgeId: null }]),
    ).toThrow(CorruptedStorageError);
  });

  it('parses valid serialized graph and reports cleanly', () => {
    const graph = parseStoredGraph(
      JSON.stringify({ version: 1, nodes: [], edges: [] }),
    );
    expect(graph.version).toBe(1);

    const reports = parseStoredReports(
      JSON.stringify([
        { id: 'r1', edgeId: 'e1', status: 'pending' },
      ]),
    );
    expect(reports).toHaveLength(1);
  });

  it('rejects malformed reroute counters and accepts valid counters', () => {
    expect(() => parseStoredRerouteStats({ totalRouteRequests: -1 })).toThrow(CorruptedStorageError);
    expect(() => parseStoredRerouteStats({
      totalRouteRequests: 1, affectedRouteRequests: 0, totalExtraDistanceM: 0,
      avoidedObstacleCounts: { 'bad count': -1 },
    })).toThrow(CorruptedStorageError);
    expect(parseStoredRerouteStats({
      totalRouteRequests: 2, affectedRouteRequests: 1, totalExtraDistanceM: 7,
      avoidedObstacleCounts: { Lift: 1 },
    })).toMatchObject({ totalRouteRequests: 2, avoidedObstacleCounts: { Lift: 1 } });
  });

  it('tracks rate-limit state, session revocation, and reroute impacts in memory', async () => {
    const repo = new InMemoryCampusRepository();
    expect(await repo.getRateLimitStatus('admin-login:global', 40)).toBeNull();
    await repo.checkAndIncrementRateLimit('admin-login:global', 1, 60);
    expect(await repo.getRateLimitStatus('admin-login:global', 1)).toMatchObject({ allowed: false, remaining: 0 });
    await repo.revokeSession('expired-token', Date.now() - 1);
    await repo.revokeSession('valid-token', Date.now() + 60_000);
    expect(await repo.isSessionRevoked('expired-token')).toBe(false);
    expect(await repo.isSessionRevoked('valid-token')).toBe(true);
    await repo.recordRerouteImpact({ affectedByVerifiedObstacle: false, extraDistanceM: 10, avoidedObstacleLabels: [] });
    const stats = await repo.recordRerouteImpact({
      affectedByVerifiedObstacle: true, extraDistanceM: 25.7,
      avoidedObstacleLabels: ['Lift', 'Lift', ' '],
    });
    expect(stats).toMatchObject({ totalRouteRequests: 2, affectedRouteRequests: 1, totalExtraDistanceM: 26, avoidedObstacleCounts: { Lift: 1 } });
  });

  it('selects demo storage when Supabase configuration is incomplete', () => {
    const previousUrl = process.env.SUPABASE_URL;
    const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      delete process.env.SUPABASE_URL;
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-test-key';
      expect(getCampusRepository().isDemoMode()).toBe(true);
      process.env.SUPABASE_URL = ' https://placeholder.supabase.co/ ';
      process.env.SUPABASE_SERVICE_ROLE_KEY = ' "placeholder-test-key" ';
      expect(getCampusRepository().isDemoMode()).toBe(false);
    } finally {
      if (previousUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = previousUrl;
      if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
    }
  });

  it('accepts bounded admin query defaults and parses valid JSON with an invalid length header', async () => {
    expect(adminReportListQuerySchema.parse({})).toEqual({ limit: 50, cursor: 0 });
    expect(adminReportListQuerySchema.parse({ status: 'resolved', limit: '10', cursor: '2' }))
      .toEqual({ status: 'resolved', limit: 10, cursor: 2 });
    await expect(readJsonWithLimit(new Request('https://campus.test', {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 'invalid' }, body: '{"safe":true}',
    }))).resolves.toEqual({ safe: true });
    await expect(readJsonWithLimit(new Request('https://campus.test', {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '50000' }, body: '{}',
    }))).rejects.toBeInstanceOf(PayloadTooLargeError);
  });
});
