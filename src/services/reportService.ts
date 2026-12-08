import crypto from 'node:crypto';
import { HOTSPOT_MIN_REPORTS, SECURITY_CONFIG } from '@/config/constants';
import type { CampusRepository, ObstacleReport } from '@/repositories';
import type { CreateReportInput } from '@/validators/schemas';

export class UnknownEdgeError extends Error {
  constructor(edgeId: string) {
    super(`Unknown campus path segment: "${edgeId}"`);
    this.name = 'UnknownEdgeError';
  }
}

export class RateLimitExceededError extends Error {
  public readonly resetAtMs: number;

  constructor(resetAtMs: number) {
    super('Too many obstacle reports submitted. Please try again shortly.');
    this.name = 'RateLimitExceededError';
    this.resetAtMs = resetAtMs;
  }
}

export interface SubmitReportResult {
  report: ObstacleReport;
  deduplicated: boolean;
}

export interface HotspotEntry {
  edgeId: string;
  edgeLabel: string;
  nodeId: string;
  totalReports: number;
  verifiedCount: number;
  pendingCount: number;
  latestTitle: string;
  latestAt: string;
}

/**
 * Builds a normalized deduplication key for near-identical obstacle reports.
 */
export function buildReportDedupeKey(
  edgeId: string,
  category: string,
  title: string,
): string {
  const normalizedTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${edgeId}:${category}:${normalizedTitle}`;
}

/**
 * Validates rate limits, deduplicates near-identical reports, and persists
 * a new pending obstacle report.
 */
export async function submitObstacleReport(
  repo: CampusRepository,
  input: CreateReportInput,
  clientIp: string,
): Promise<SubmitReportResult> {
  const rateLimit = await repo.checkAndIncrementRateLimit(
    `report:${clientIp}`,
    SECURITY_CONFIG.reportRateLimitMax,
    SECURITY_CONFIG.reportRateLimitWindowSec,
  );
  if (!rateLimit.allowed) {
    throw new RateLimitExceededError(rateLimit.resetAtMs);
  }

  const graph = await repo.getGraph();
  const edge = graph.edges.find((e) => e.id === input.edgeId);
  if (!edge) {
    throw new UnknownEdgeError(input.edgeId);
  }

  const dedupeKey = buildReportDedupeKey(
    input.edgeId,
    input.category,
    input.title,
  );
  const existingReports = await repo.getReports();
  const existing = existingReports.find(
    (r) =>
      r.dedupeKey === dedupeKey &&
      (r.status === 'pending' || r.status === 'verified'),
  );

  const now = new Date().toISOString();
  if (existing) {
    const updated: ObstacleReport = {
      ...existing,
      reportCount: existing.reportCount + 1,
      updatedAt: now,
    };
    await repo.updateReport(updated);
    return { report: updated, deduplicated: true };
  }

  const newReport: ObstacleReport = {
    id: crypto.randomUUID(),
    edgeId: edge.id,
    edgeLabel: edge.label,
    nodeId: edge.to,
    title: input.title,
    description: input.description,
    category: input.category,
    status: 'pending',
    dedupeKey,
    reportCount: 1,
    createdAt: now,
    updatedAt: now,
    reviewedAt: null,
    resolvedAt: null,
  };

  await repo.saveReport(newReport);
  return { report: newReport, deduplicated: false };
}

/**
 * Aggregates reports by path segment to highlight chronic accessibility hotspots.
 */
export function computeHotspots(
  reports: readonly ObstacleReport[],
  minReports: number = HOTSPOT_MIN_REPORTS,
): HotspotEntry[] {
  const grouped = new Map<string, HotspotEntry>();

  for (const report of reports) {
    if (report.status === 'rejected') {
      continue;
    }
    const existing = grouped.get(report.edgeId);
    if (!existing) {
      grouped.set(report.edgeId, {
        edgeId: report.edgeId,
        edgeLabel: report.edgeLabel,
        nodeId: report.nodeId,
        totalReports: report.reportCount,
        verifiedCount: report.status === 'verified' ? 1 : 0,
        pendingCount: report.status === 'pending' ? 1 : 0,
        latestTitle: report.title,
        latestAt: report.updatedAt,
      });
    } else {
      existing.totalReports += report.reportCount;
      if (report.status === 'verified') {
        existing.verifiedCount += 1;
      } else if (report.status === 'pending') {
        existing.pendingCount += 1;
      }
      if (report.updatedAt > existing.latestAt) {
        existing.latestAt = report.updatedAt;
        existing.latestTitle = report.title;
      }
    }
  }

  return Array.from(grouped.values())
    .filter((entry) => entry.totalReports >= minReports)
    .sort((a, b) => b.totalReports - a.totalReports);
}
