import type { ProfileId } from '@/config/constants';
import {
  findAccessibleRoute,
  type CampusGraph,
  type RouteResult,
} from '@/lib/routing';
import type { CampusRepository, ObstacleReport } from '@/repositories';

export interface CampusSnapshot {
  graph: CampusGraph;
  demoMode: boolean;
  verifiedObstacles: Array<{
    edgeId: string;
    edgeLabel: string;
    title: string;
    category: string;
    reviewedAt: string | null;
  }>;
  statusStrip: { activeVerifiedObstacles: number; pendingReports: number };
}

/** Summarizes active verified obstacles and pending reports for the home page. */
export function getCampusStatusStrip(reports: readonly ObstacleReport[]): CampusSnapshot['statusStrip'] {
  return {
    activeVerifiedObstacles: reports.filter((report) => report.status === 'verified').length,
    pendingReports: reports.filter((report) => report.status === 'pending').length,
  };
}

/**
 * Returns the current campus graph, demo mode flag, and active verified obstacles.
 */
export async function getCampusSnapshot(
  repo: CampusRepository,
): Promise<CampusSnapshot> {
  const [graph, reports] = await Promise.all([
    repo.getGraph(),
    repo.getReports({ statuses: ['verified', 'pending'] }),
  ]);

  const verifiedObstacles = reports
    .filter((r) => r.status === 'verified')
    .map((r) => ({
      edgeId: r.edgeId,
      edgeLabel: r.edgeLabel,
      title: r.title,
      category: r.category,
      reviewedAt: r.reviewedAt,
    }));

  return {
    graph,
    demoMode: repo.isDemoMode(),
    verifiedObstacles,
    statusStrip: getCampusStatusStrip(reports),
  };
}

/**
 * Computes an accessible route between two campus nodes, avoiding all
 * verified obstacles and profile-ineligible edges, plus detour impact.
 */
export async function calculateRoute(
  repo: CampusRepository,
  startId: string,
  endId: string,
  profile: ProfileId,
): Promise<RouteResult> {
  const [graph, reports] = await Promise.all([
    repo.getGraph(),
    repo.getReports({ status: 'verified' }),
  ]);

  const obstacleReasons = buildObstacleReasonMap(graph, reports);
  return findAccessibleRoute(graph, startId, endId, profile, obstacleReasons);
}

/**
 * Maps verified obstacle reports to affected edge IDs (both forward and `-rev` pairs).
 */
export function buildObstacleReasonMap(
  graph: CampusGraph,
  reports: readonly ObstacleReport[],
): Map<string, string> {
  const edgeIds = new Set(graph.edges.map((e) => e.id));
  const reasons = new Map<string, string>();

  for (const report of reports) {
    if (report.status !== 'verified') {
      continue;
    }
    const reason = formatObstacleReason(report.edgeLabel, report.title);
    reasons.set(report.edgeId, reason);
    const reverseId = report.edgeId.endsWith('-rev')
      ? report.edgeId.slice(0, -4)
      : `${report.edgeId}-rev`;
    if (edgeIds.has(reverseId)) {
      reasons.set(reverseId, reason);
    }
  }

  return reasons;
}

function formatObstacleReason(edgeLabel: string, title: string): string {
  const normalizedLabel = edgeLabel.trim().toLowerCase();
  const trimmedTitle = title.trim();
  if (trimmedTitle.toLowerCase().startsWith(normalizedLabel)) {
    const remainder = trimmedTitle
      .slice(normalizedLabel.length)
      .replace(/^[:\-\s]+/, '')
      .trim();
    if (remainder.length > 0) {
      return remainder;
    }
  }
  return trimmedTitle;
}
