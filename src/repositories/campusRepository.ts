import type { ReportCategory, ReportStatus } from '@/config/constants';
import type { CampusGraph } from '@/lib/routing';

export interface ObstacleReport {
  id: string;
  edgeId: string;
  edgeLabel: string;
  nodeId: string;
  title: string;
  description: string;
  category: ReportCategory;
  status: ReportStatus;
  dedupeKey: string;
  reportCount: number;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  resolvedAt: string | null;
}

export interface ReportQuery {
  status?: ReportStatus;
  statuses?: readonly ReportStatus[];
  limit?: number;
  offset?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export interface RerouteStats {
  totalRouteRequests: number;
  affectedRouteRequests: number;
  totalExtraDistanceM: number;
  avoidedObstacleCounts: Record<string, number>;
}

export interface RerouteImpactIncrement {
  affectedByVerifiedObstacle: boolean;
  extraDistanceM: number;
  avoidedObstacleLabels: readonly string[];
}

export class CorruptedStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptedStorageError';
  }
}

/**
 * Storage abstraction for campus graph state, obstacle reports, and rate limiting.
 */
export interface CampusRepository {
  isDemoMode(): boolean;
  getGraph(): Promise<CampusGraph>;
  saveGraph(graph: CampusGraph): Promise<void>;
  getReports(query?: ReportQuery): Promise<ObstacleReport[]>;
  getReportById(id: string): Promise<ObstacleReport | null>;
  saveReport(report: ObstacleReport): Promise<void>;
  updateReport(report: ObstacleReport): Promise<void>;
  /** Atomically updates a report only while it has the expected status. */
  transitionReport(report: ObstacleReport, expectedStatus: ReportStatus): Promise<boolean>;
  checkAndIncrementRateLimit(
    key: string,
    max: number,
    windowSec: number,
  ): Promise<RateLimitResult>;
  getRateLimitStatus(key: string, max: number): Promise<RateLimitResult | null>;
  revokeSession(token: string, expiresAtMs: number): Promise<void>;
  isSessionRevoked(token: string): Promise<boolean>;
  getRerouteStats(): Promise<RerouteStats>;
  recordRerouteImpact(increment: RerouteImpactIncrement): Promise<RerouteStats>;
}

/**
 * Validates and parses a serialized CampusGraph payload from storage.
 * Throws CorruptedStorageError if the structure is invalid.
 */
export function parseStoredGraph(raw: unknown): CampusGraph {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      throw new CorruptedStorageError('Stored graph JSON is malformed');
    }
  }

  if (
    typeof raw !== 'object' ||
    raw === null ||
    typeof (raw as CampusGraph).version !== 'number' ||
    !Array.isArray((raw as CampusGraph).nodes) ||
    !Array.isArray((raw as CampusGraph).edges)
  ) {
    throw new CorruptedStorageError('Stored graph structure is invalid');
  }

  return raw as CampusGraph;
}

/**
 * Validates and parses a serialized ObstacleReport array from storage.
 * Throws CorruptedStorageError if the structure is invalid.
 */
export function parseStoredReports(raw: unknown): ObstacleReport[] {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      throw new CorruptedStorageError('Stored reports JSON is malformed');
    }
  }

  if (!Array.isArray(raw)) {
    throw new CorruptedStorageError('Stored reports payload is not an array');
  }

  for (const item of raw) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as ObstacleReport).id !== 'string' ||
      typeof (item as ObstacleReport).edgeId !== 'string' ||
      typeof (item as ObstacleReport).status !== 'string'
    ) {
      throw new CorruptedStorageError('Stored report entry is malformed');
    }
  }

  return raw as ObstacleReport[];
}

/**
 * Creates an empty RerouteStats object.
 */
export function createEmptyRerouteStats(): RerouteStats {
  return {
    totalRouteRequests: 0,
    affectedRouteRequests: 0,
    totalExtraDistanceM: 0,
    avoidedObstacleCounts: {},
  };
}

/**
 * Validates and parses serialized anonymous RerouteStats from storage.
 * Throws CorruptedStorageError if any counter is malformed or negative.
 */
export function parseStoredRerouteStats(raw: unknown): RerouteStats {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      throw new CorruptedStorageError('Stored reroute stats JSON is malformed');
    }
  }

  if (typeof raw !== 'object' || raw === null) {
    throw new CorruptedStorageError('Stored reroute stats structure is invalid');
  }

  const candidate = raw as Partial<RerouteStats>;
  if (
    typeof candidate.totalRouteRequests !== 'number' ||
    !Number.isInteger(candidate.totalRouteRequests) ||
    candidate.totalRouteRequests < 0 ||
    typeof candidate.affectedRouteRequests !== 'number' ||
    !Number.isInteger(candidate.affectedRouteRequests) ||
    candidate.affectedRouteRequests < 0 ||
    typeof candidate.totalExtraDistanceM !== 'number' ||
    !Number.isFinite(candidate.totalExtraDistanceM) ||
    candidate.totalExtraDistanceM < 0 ||
    typeof candidate.avoidedObstacleCounts !== 'object' ||
    candidate.avoidedObstacleCounts === null ||
    Array.isArray(candidate.avoidedObstacleCounts)
  ) {
    throw new CorruptedStorageError('Stored reroute stats counters are invalid');
  }

  const counts: Record<string, number> = {};
  for (const [label, value] of Object.entries(candidate.avoidedObstacleCounts)) {
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < 0
    ) {
      throw new CorruptedStorageError('Stored obstacle count is invalid');
    }
    counts[label] = value;
  }

  return {
    totalRouteRequests: candidate.totalRouteRequests,
    affectedRouteRequests: candidate.affectedRouteRequests,
    totalExtraDistanceM: candidate.totalExtraDistanceM,
    avoidedObstacleCounts: counts,
  };
}
