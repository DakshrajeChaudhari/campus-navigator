import seedData from '@/data/campus-seed.json';
import type { CampusGraph } from '@/lib/routing';
import {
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

  public async getReports(): Promise<ObstacleReport[]> {
    const list = Array.from(this.reports.values()).map((r) => ({ ...r }));
    return parseStoredReports(list).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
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
