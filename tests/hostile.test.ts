import { describe, expect, it } from 'vitest';
import seedData from '@/data/campus-seed.json';
import { findAccessibleRoute, type CampusGraph } from '@/lib/routing';
import { InMemoryCampusRepository } from '@/repositories';
import { submitObstacleReport, UnknownEdgeError } from '@/services/reportService';
import {
  adminReportListQuerySchema,
  createReportSchema,
  MalformedJsonError,
  PayloadTooLargeError,
  readJsonWithLimit,
  routeQuerySchema,
  UnsupportedMediaTypeError,
} from '@/validators/schemas';
import { createSessionToken, verifySessionToken } from '@/services/adminService';

const graph = seedData as CampusGraph;
const validReport = {
  edgeId: 'e-lib-plaza-lift',
  title: 'Library lift outage',
  description: 'The lift has stopped working today.',
  category: 'lift_outage' as const,
};

describe('hostile input and routing cases', () => {
  it('rejects an empty start id', () => {
    expect(() => routeQuerySchema.parse({ startId: '', endId: 'library', profile: 'default' })).toThrow();
  });
  it('rejects oversized location identifiers', () => {
    expect(() => routeQuerySchema.parse({ startId: 'x'.repeat(65), endId: 'library', profile: 'default' })).toThrow();
  });
  it('rejects an unknown accessibility profile', () => {
    expect(() => routeQuerySchema.parse({ startId: 'main-gate', endId: 'library', profile: 'unrestricted-admin' })).toThrow();
  });
  it('rejects unexpected request properties', () => {
    expect(() => routeQuerySchema.parse({ startId: 'main-gate', endId: 'library', profile: 'default', isAdmin: true })).toThrow();
  });
  it('rejects emoji floods that exceed the report title limit', () => {
    expect(() => createReportSchema.parse({ ...validReport, title: '😀'.repeat(61) })).toThrow();
  });
  it('rejects unicode description floods beyond the server limit', () => {
    expect(() => createReportSchema.parse({ ...validReport, description: '界'.repeat(501) })).toThrow();
  });
  it('rejects titles emptied by control-character sanitization', () => {
    expect(() => createReportSchema.parse({ ...validReport, title: '\u0000\u0001' })).toThrow();
  });
  it('rejects negative pagination cursors', () => {
    expect(() => adminReportListQuerySchema.parse({ cursor: '-1' })).toThrow();
  });
  it('rejects extreme pagination limits', () => {
    expect(() => adminReportListQuerySchema.parse({ limit: '1000000000' })).toThrow();
  });
  it('rejects unrecognized report status filters', () => {
    expect(() => adminReportListQuerySchema.parse({ status: 'pending;drop' })).toThrow();
  });
  it('rejects non-JSON request media types', async () => {
    await expect(readJsonWithLimit(new Request('https://campus.test', { method: 'POST', body: 'x', headers: { 'content-type': 'text/plain' } }))).rejects.toThrow(UnsupportedMediaTypeError);
  });
  it('rejects a declared body size above the parser limit', async () => {
    await expect(readJsonWithLimit(new Request('https://campus.test', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'content-length': '50000' } }))).rejects.toThrow(PayloadTooLargeError);
  });
  it('rejects malformed JSON bodies', async () => {
    await expect(readJsonWithLimit(new Request('https://campus.test', { method: 'POST', body: '{', headers: { 'content-type': 'application/json' } }))).rejects.toThrow(MalformedJsonError);
  });
  it('deduplicates repeated reports on the same path', async () => {
    const repo = new InMemoryCampusRepository();
    const first = await submitObstacleReport(repo, validReport, 'hostile-test');
    const second = await submitObstacleReport(repo, validReport, 'hostile-test');
    expect(second.deduplicated).toBe(true);
    expect(second.report.id).toBe(first.report.id);
    expect(second.report.reportCount).toBe(2);
  });
  it('rejects reports that reference nonexistent path segments', async () => {
    const repo = new InMemoryCampusRepository();
    await expect(submitObstacleReport(repo, { ...validReport, edgeId: 'does-not-exist' }, 'hostile-test')).rejects.toThrow(UnknownEdgeError);
  });
  it('handles start equal to destination and disconnected destinations', () => {
    expect(findAccessibleRoute(graph, 'library', 'library', 'wheelchair').totalDistanceM).toBe(0);
    const isolated: CampusGraph = {
      version: 1,
      nodes: [
        { id: 'a', name: 'A', kind: 'gate', x: 0, y: 0 },
        { id: 'b', name: 'B', kind: 'building', x: 1, y: 1 },
      ],
      edges: [],
    };
    expect(findAccessibleRoute(isolated, 'a', 'b', 'default').reachable).toBe(false);
  });
  it('rejects expired and tampered signed sessions', () => {
    const now = 1_700_000_000_000;
    const token = createSessionToken('hostile-session-secret', now, 60);
    expect(verifySessionToken(token, 'hostile-session-secret', now + 61_000)).toBe(false);
    expect(verifySessionToken(`${token.slice(0, -1)}x`, 'hostile-session-secret', now)).toBe(false);
  });
});
