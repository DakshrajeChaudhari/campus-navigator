import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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
  type ReportQuery,
  type RateLimitResult,
  type RerouteImpactIncrement,
  type RerouteStats,
} from './campusRepository';

const STATE_TABLE = 'campus_state';
const REPORTS_TABLE = 'campus_reports';

const STATE_KEY = {
  graph: 'graph',
  rerouteStats: 'reroute_stats',
  rateLimits: 'rate_limits',
  revokedSessions: 'revoked_sessions',
} as const;

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

export interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

/**
 * Wraps Supabase errors into the storage error the API layer already maps to a
 * clean "storage temporarily unavailable" response.
 */
function storageError(action: string, message: string): CorruptedStorageError {
  return new CorruptedStorageError(`Supabase ${action} failed: ${message}`);
}

/**
 * Supabase (Postgres) backed CampusRepository.
 *
 * `campus_state` holds small JSON documents (graph, stats, rate-limit buckets)
 * while `campus_reports` stores one row per report so concurrent submissions
 * cannot overwrite each other.
 */
export class SupabaseCampusRepository implements CampusRepository {
  private readonly client: SupabaseClient;

  public constructor(config: SupabaseConfig | SupabaseClient) {
    this.client =
      typeof (config as SupabaseClient).from === 'function'
        ? (config as SupabaseClient)
        : createClient(
            (config as SupabaseConfig).url,
            (config as SupabaseConfig).serviceRoleKey,
            { auth: { persistSession: false, autoRefreshToken: false } },
          );
  }

  public isDemoMode(): boolean {
    return false;
  }

  public async getGraph(): Promise<CampusGraph> {
    const stored = await this.readState(STATE_KEY.graph);
    if (stored === null) {
      const initial = structuredClone(seedData as CampusGraph);
      await this.writeState(STATE_KEY.graph, initial);
      return initial;
    }
    return parseStoredGraph(stored);
  }

  public async saveGraph(graph: CampusGraph): Promise<void> {
    const validated = parseStoredGraph(graph);
    await this.writeState(STATE_KEY.graph, validated);
  }

  public async getReports(query: ReportQuery = {}): Promise<ObstacleReport[]> {
    let request = this.client.from(REPORTS_TABLE).select('payload').order('updated_at', { ascending: false });
    if (query.status) request = request.eq('payload->>status', query.status);
    else if (query.statuses) request = request.in('payload->>status', [...query.statuses]);
    if (query.limit !== undefined) {
      const offset = query.offset ?? 0;
      request = request.range(offset, offset + query.limit - 1);
    }
    const { data, error } = await request;

    if (error) {
      throw storageError('read', error.message);
    }

    const payloads = (data ?? []).map(
      (row) => (row as { payload: unknown }).payload,
    );
    return parseStoredReports(payloads).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getReportById(id: string): Promise<ObstacleReport | null> {
    const { data, error } = await this.client
      .from(REPORTS_TABLE)
      .select('payload')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw storageError('read', error.message);
    }
    if (!data) {
      return null;
    }

    const [report] = parseStoredReports([
      (data as { payload: unknown }).payload,
    ]);
    return report ?? null;
  }

  public async saveReport(report: ObstacleReport): Promise<void> {
    await this.upsertReport(report);
  }

  public async updateReport(report: ObstacleReport): Promise<void> {
    await this.upsertReport(report);
  }

  /** Atomically updates a report only when its stored status still matches. */
  public async transitionReport(report: ObstacleReport, expectedStatus: ObstacleReport['status']): Promise<boolean> {
    const { data, error } = await this.client.from(REPORTS_TABLE)
      .update({ payload: report, updated_at: new Date().toISOString() })
      .eq('id', report.id)
      .eq('payload->>status', expectedStatus)
      .select('id');
    if (error) throw storageError('transition', error.message);
    return Array.isArray(data) && data.length > 0;
  }

  public async checkAndIncrementRateLimit(
    key: string,
    max: number,
    windowSec: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const stored = await this.readState(STATE_KEY.rateLimits);
    const buckets: Record<string, RateLimitBucket> = {};

    if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
      for (const [bucketKey, value] of Object.entries(
        stored as Record<string, unknown>,
      )) {
        const bucket = value as Partial<RateLimitBucket> | null;
        if (
          bucket &&
          typeof bucket.count === 'number' &&
          typeof bucket.resetAtMs === 'number' &&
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
      await this.writeState(STATE_KEY.rateLimits, buckets);
      return { allowed: true, remaining: Math.max(0, max - 1), resetAtMs };
    }

    existing.count += 1;
    await this.writeState(STATE_KEY.rateLimits, buckets);
    return {
      allowed: existing.count <= max,
      remaining: Math.max(0, max - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  public async getRateLimitStatus(key: string, max: number): Promise<RateLimitResult | null> {
    const stored = await this.readState(STATE_KEY.rateLimits);
    if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return null;
    const bucket = (stored as Record<string, unknown>)[key] as Partial<RateLimitBucket> | undefined;
    if (!bucket || typeof bucket.count !== 'number' || typeof bucket.resetAtMs !== 'number' || Date.now() >= bucket.resetAtMs) return null;
    return { allowed: bucket.count < max, remaining: Math.max(0, max - bucket.count), resetAtMs: bucket.resetAtMs };
  }

  public async revokeSession(token: string, expiresAtMs: number): Promise<void> {
    const stored = await this.readState(STATE_KEY.revokedSessions);
    const sessions = typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? { ...(stored as Record<string, number>) } : {};
    for (const [savedToken, expiry] of Object.entries(sessions)) {
      if (expiry <= Date.now()) delete sessions[savedToken];
    }
    sessions[token] = expiresAtMs;
    await this.writeState(STATE_KEY.revokedSessions, sessions);
  }

  public async isSessionRevoked(token: string): Promise<boolean> {
    const stored = await this.readState(STATE_KEY.revokedSessions);
    if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return false;
    const expiry = (stored as Record<string, unknown>)[token];
    return typeof expiry === 'number' && expiry > Date.now();
  }

  public async getRerouteStats(): Promise<RerouteStats> {
    const stored = await this.readState(STATE_KEY.rerouteStats);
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
        increment.avoidedObstacleLabels
          .map((label) => label.trim())
          .filter(Boolean),
      );
      for (const label of uniqueLabels) {
        current.avoidedObstacleCounts[label] =
          (current.avoidedObstacleCounts[label] ?? 0) + 1;
      }
    }

    const validated = parseStoredRerouteStats(current);
    await this.writeState(STATE_KEY.rerouteStats, validated);
    return validated;
  }

  private async readState(key: string): Promise<unknown | null> {
    const { data, error } = await this.client
      .from(STATE_TABLE)
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (error) {
      throw storageError('read', error.message);
    }
    if (!data) {
      return null;
    }
    return (data as { value: unknown }).value;
  }

  private async writeState(key: string, value: unknown): Promise<void> {
    const { error } = await this.client.from(STATE_TABLE).upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      throw storageError('write', error.message);
    }
  }

  private async upsertReport(report: ObstacleReport): Promise<void> {
    const { error } = await this.client.from(REPORTS_TABLE).upsert({
      id: report.id,
      payload: report,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      throw storageError('write', error.message);
    }
  }
}
