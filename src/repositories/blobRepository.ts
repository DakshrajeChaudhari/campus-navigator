import { randomUUID } from 'node:crypto';
import { del, list, put } from '@vercel/blob';
import seedData from '@/data/campus-seed.json';
import type { CampusGraph } from '@/lib/routing';
import {
  CorruptedStorageError,
  createEmptyRerouteStats,
  parseStoredGraph,
  parseStoredReports,
  parseStoredRerouteStats,
  type CampusRepository,
  type ObstacleReport,
  type RateLimitResult,
  type RerouteImpactIncrement,
  type RerouteStats,
} from './campusRepository';

/**
 * Each document family lives under its own prefix. Every write creates a brand
 * new blob (unique pathname) and deletes the previous versions, which avoids the
 * CDN staleness of overwriting a fixed blob URL.
 */
const PREFIX = {
  graph: 'campus-navigator/graph-',
  reports: 'campus-navigator/reports-',
  rerouteStats: 'campus-navigator/reroute-stats-',
  rateLimits: 'campus-navigator/rate-limits-',
} as const;

const LIST_LIMIT = 100;

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

/**
 * Reads the newest blob under a prefix, or null when nothing has been written yet.
 */
async function readLatestDocument(
  prefix: string,
  token: string,
): Promise<unknown | null> {
  const { blobs } = await list({ prefix, limit: LIST_LIMIT, token });
  if (blobs.length === 0) {
    return null;
  }

  const latest = blobs.reduce((newest, candidate) =>
    candidate.uploadedAt.getTime() > newest.uploadedAt.getTime()
      ? candidate
      : newest,
  );

  const response = await fetch(latest.url, { cache: 'no-store' });
  if (!response.ok) {
    throw new CorruptedStorageError(
      `Failed to read stored document (HTTP ${response.status})`,
    );
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new CorruptedStorageError('Stored document JSON is malformed');
  }
}

/**
 * Writes a new blob version for a document family and removes older versions.
 */
async function writeDocument(
  prefix: string,
  value: unknown,
  token: string,
): Promise<void> {
  const { blobs: previous } = await list({
    prefix,
    limit: LIST_LIMIT,
    token,
  });

  await put(
    `${prefix}${Date.now()}-${randomUUID()}.json`,
    JSON.stringify(value),
    {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      token,
    },
  );

  if (previous.length > 0) {
    await del(
      previous.map((blob) => blob.url),
      { token },
    );
  }
}

/**
 * Vercel Blob backed CampusRepository for serverless deployment on Vercel.
 * Enabled automatically when `BLOB_READ_WRITE_TOKEN` is present.
 */
export class BlobCampusRepository implements CampusRepository {
  public constructor(private readonly token: string) {}

  public isDemoMode(): boolean {
    return false;
  }

  public async getGraph(): Promise<CampusGraph> {
    const stored = await readLatestDocument(PREFIX.graph, this.token);
    if (stored === null) {
      const initial = structuredClone(seedData as CampusGraph);
      await writeDocument(PREFIX.graph, initial, this.token);
      return initial;
    }
    return parseStoredGraph(stored);
  }

  public async saveGraph(graph: CampusGraph): Promise<void> {
    const validated = parseStoredGraph(graph);
    await writeDocument(PREFIX.graph, validated, this.token);
  }

  public async getReports(): Promise<ObstacleReport[]> {
    const stored = await readLatestDocument(PREFIX.reports, this.token);
    if (stored === null) {
      return [];
    }
    return parseStoredReports(stored).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  public async getReportById(id: string): Promise<ObstacleReport | null> {
    const reports = await this.getReports();
    return reports.find((report) => report.id === id) ?? null;
  }

  public async saveReport(report: ObstacleReport): Promise<void> {
    const reports = await this.getReports();
    reports.push(report);
    await writeDocument(PREFIX.reports, reports, this.token);
  }

  public async updateReport(report: ObstacleReport): Promise<void> {
    const reports = await this.getReports();
    const index = reports.findIndex((item) => item.id === report.id);
    if (index >= 0) {
      reports[index] = report;
    } else {
      reports.push(report);
    }
    await writeDocument(PREFIX.reports, reports, this.token);
  }

  public async checkAndIncrementRateLimit(
    key: string,
    max: number,
    windowSec: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const stored = await readLatestDocument(PREFIX.rateLimits, this.token);
    const buckets: Record<string, RateLimitBucket> = {};

    if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
      for (const [bucketKey, value] of Object.entries(
        stored as Record<string, unknown>,
      )) {
        const bucket = value as Partial<RateLimitBucket> | null;
        if (
          bucket &&
          typeof bucket.resetAtMs === 'number' &&
          typeof bucket.count === 'number' &&
          bucket.resetAtMs > now
        ) {
          buckets[bucketKey] = {
            count: bucket.count,
            resetAtMs: bucket.resetAtMs,
          };
        }
      }
    }

    const existing = buckets[key];
    if (!existing) {
      const resetAtMs = now + windowSec * 1000;
      buckets[key] = { count: 1, resetAtMs };
      await writeDocument(PREFIX.rateLimits, buckets, this.token);
      return { allowed: true, remaining: Math.max(0, max - 1), resetAtMs };
    }

    existing.count += 1;
    await writeDocument(PREFIX.rateLimits, buckets, this.token);
    return {
      allowed: existing.count <= max,
      remaining: Math.max(0, max - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  public async getRerouteStats(): Promise<RerouteStats> {
    const stored = await readLatestDocument(PREFIX.rerouteStats, this.token);
    if (stored === null) {
      return createEmptyRerouteStats();
    }
    return parseStoredRerouteStats(stored);
  }

  public async recordRerouteImpact(
    increment: RerouteImpactIncrement,
  ): Promise<RerouteStats> {
    const current = await this.getRerouteStats();
    current.totalRouteRequests += 1;

    if (increment.affectedByVerifiedObstacle) {
      current.affectedRouteRequests += 1;
      const safeExtra =
        Number.isFinite(increment.extraDistanceM) && increment.extraDistanceM > 0
          ? Math.round(increment.extraDistanceM)
          : 0;
      current.totalExtraDistanceM += safeExtra;

      const uniqueLabels = new Set(
        increment.avoidedObstacleLabels.map((label) => label.trim()).filter(Boolean),
      );
      for (const label of uniqueLabels) {
        current.avoidedObstacleCounts[label] =
          (current.avoidedObstacleCounts[label] ?? 0) + 1;
      }
    }

    const validated = parseStoredRerouteStats(current);
    await writeDocument(PREFIX.rerouteStats, validated, this.token);
    return validated;
  }
}
