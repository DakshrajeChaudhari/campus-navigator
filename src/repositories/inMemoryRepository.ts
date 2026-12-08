import seedData from '@/data/campus-seed.json';
import type { CampusGraph } from '@/lib/routing';
import {
  createEmptyRerouteStats,
  parseStoredGraph,
  parseStoredReports,
  parseStoredRerouteStats,
  type CampusRepository,
  type ObstacleReport,
  type ReportQuery,
  type RateLimitResult,
  type RerouteImpactIncrement,
  type RerouteStats,
} from './campusRepository';

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

/**
 * In-memory CampusRepository used for local demo mode and unit/integration tests.
 */
export class InMemoryCampusRepository implements CampusRepository {
  private graph: CampusGraph;
  private readonly reports = new Map<string, ObstacleReport>();
  private readonly rateLimits = new Map<string, RateLimitBucket>();
  private readonly revokedSessions = new Map<string, number>();
  private rerouteStats: RerouteStats = createEmptyRerouteStats();

  constructor(initialGraph?: CampusGraph) {
    const source = initialGraph ?? (seedData as CampusGraph);
    this.graph = structuredClone(source);
  }

  public isDemoMode(): boolean {
    return true;
  }

  public async getGraph(): Promise<CampusGraph> {
    return structuredClone(this.graph);
  }

  public async saveGraph(graph: CampusGraph): Promise<void> {
    this.graph = parseStoredGraph(structuredClone(graph));
  }

  public async getReports(query: ReportQuery = {}): Promise<ObstacleReport[]> {
    const statuses = query.statuses ?? (query.status ? [query.status] : undefined);
    const list = Array.from(this.reports.values()).map((r) => ({ ...r }));
    const filtered = parseStoredReports(list)
      .filter((report) => !statuses || statuses.includes(report.status))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const offset = query.offset ?? 0;
    return query.limit === undefined ? filtered.slice(offset) : filtered.slice(offset, offset + query.limit);
  }

  public async getReportById(id: string): Promise<ObstacleReport | null> {
    const found = this.reports.get(id);
    return found ? { ...found } : null;
  }

  public async saveReport(report: ObstacleReport): Promise<void> {
    this.reports.set(report.id, { ...report });
  }

  public async updateReport(report: ObstacleReport): Promise<void> {
    this.reports.set(report.id, { ...report });
  }

  /** Atomically updates a report only while it has the expected status. */
  public async transitionReport(report: ObstacleReport, expectedStatus: ObstacleReport['status']): Promise<boolean> {
    const current = this.reports.get(report.id);
    if (!current || current.status !== expectedStatus) return false;
    this.reports.set(report.id, { ...report });
    return true;
  }

  public async checkAndIncrementRateLimit(
    key: string,
    max: number,
    windowSec: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const existing = this.rateLimits.get(key);

    if (!existing || now >= existing.resetAtMs) {
      const resetAtMs = now + windowSec * 1000;
      this.rateLimits.set(key, { count: 1, resetAtMs });
      return {
        allowed: true,
        remaining: Math.max(0, max - 1),
        resetAtMs,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= max;
    return {
      allowed,
      remaining: Math.max(0, max - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  public async getRateLimitStatus(key: string, max: number): Promise<RateLimitResult | null> {
    const bucket = this.rateLimits.get(key);
    if (!bucket || Date.now() >= bucket.resetAtMs) return null;
    return { allowed: bucket.count < max, remaining: Math.max(0, max - bucket.count), resetAtMs: bucket.resetAtMs };
  }

  public async revokeSession(token: string, expiresAtMs: number): Promise<void> {
    this.revokedSessions.set(token, expiresAtMs);
  }

  public async isSessionRevoked(token: string): Promise<boolean> {
    for (const [savedToken, expiry] of this.revokedSessions) {
      if (Date.now() >= expiry) this.revokedSessions.delete(savedToken);
    }
    return this.revokedSessions.has(token);
  }

  public async getRerouteStats(): Promise<RerouteStats> {
    return parseStoredRerouteStats(structuredClone(this.rerouteStats));
  }

  public async recordRerouteImpact(
    increment: RerouteImpactIncrement,
  ): Promise<RerouteStats> {
    const next = structuredClone(this.rerouteStats);
    next.totalRouteRequests += 1;

    if (increment.affectedByVerifiedObstacle) {
      next.affectedRouteRequests += 1;
      const safeExtra =
        Number.isFinite(increment.extraDistanceM) && increment.extraDistanceM > 0
          ? Math.round(increment.extraDistanceM)
          : 0;
      next.totalExtraDistanceM += safeExtra;

      const uniqueLabels = new Set(
        increment.avoidedObstacleLabels.map((l) => l.trim()).filter(Boolean),
      );
      for (const label of uniqueLabels) {
        next.avoidedObstacleCounts[label] =
          (next.avoidedObstacleCounts[label] ?? 0) + 1;
      }
    }

    this.rerouteStats = parseStoredRerouteStats(next);
    return structuredClone(this.rerouteStats);
  }
}
