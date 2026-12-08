import crypto from 'node:crypto';
import { SECURITY_CONFIG } from '@/config/constants';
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

export { computeHotspots } from './hotspotService';
export type { HotspotEntry } from './hotspotService';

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
  const existingReports = await repo.getReports({ statuses: ['pending', 'verified'] });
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

