import { Redis } from '@upstash/redis';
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

const GRAPH_KEY = 'acn:graph';
const REPORTS_KEY = 'acn:reports';
const REROUTE_STATS_KEY = 'acn:reroute-stats';

/**
 * Upstash Redis (REST) CampusRepository for persistent serverless deployment.
 */
export class UpstashCampusRepository implements CampusRepository {
  private readonly redis: Redis;

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

  public isDemoMode(): boolean {
    return false;
  }

  public async getGraph(): Promise<CampusGraph> {
    const stored = await this.redis.get(GRAPH_KEY);
    if (stored === null || stored === undefined) {
      const initial = structuredClone(seedData as CampusGraph);
      await this.redis.set(GRAPH_KEY, initial);
      return initial;
    }
    return parseStoredGraph(stored);
  }

  public async saveGraph(graph: CampusGraph): Promise<void> {
    const validated = parseStoredGraph(graph);
    await this.redis.set(GRAPH_KEY, validated);
  }

  public async getReports(): Promise<ObstacleReport[]> {
    const stored = await this.redis.get(REPORTS_KEY);
    if (stored === null || stored === undefined) {
      return [];
    }
    const reports = parseStoredReports(stored);
    return reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async getReportById(id: string): Promise<ObstacleReport | null> {
    const reports = await this.getReports();
    return reports.find((r) => r.id === id) ?? null;
  }

  public async saveReport(report: ObstacleReport): Promise<void> {
    const reports = await this.getReports();
    reports.push(report);
    await this.redis.set(REPORTS_KEY, reports);
  }

  public async updateReport(report: ObstacleReport): Promise<void> {
    const reports = await this.getReports();
    const index = reports.findIndex((r) => r.id === report.id);
    if (index >= 0) {
      reports[index] = report;
    } else {
      reports.push(report);
    }
    await this.redis.set(REPORTS_KEY, reports);
  }

  public async checkAndIncrementRateLimit(
    key: string,
    max: number,
    windowSec: number,
  ): Promise<RateLimitResult> {
    const rlKey = `acn:rl:${key}`;
    const count = await this.redis.incr(rlKey);
    if (count === 1) {
      await this.redis.expire(rlKey, windowSec);
    }
    const ttl = await this.redis.ttl(rlKey);
    const resetAtMs = Date.now() + Math.max(1, ttl) * 1000;
    return {
      allowed: count <= max,
      remaining: Math.max(0, max - count),
      resetAtMs,
    };
  }

  public async getRerouteStats(): Promise<RerouteStats> {
    const stored = await this.redis.get(REROUTE_STATS_KEY);
    if (stored === null || stored === undefined) {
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
        increment.avoidedObstacleLabels.map((l) => l.trim()).filter(Boolean),
      );
      for (const label of uniqueLabels) {
        current.avoidedObstacleCounts[label] =
          (current.avoidedObstacleCounts[label] ?? 0) + 1;
      }
    }

    const validated = parseStoredRerouteStats(current);
    await this.redis.set(REROUTE_STATS_KEY, validated);
    return validated;
  }
}
