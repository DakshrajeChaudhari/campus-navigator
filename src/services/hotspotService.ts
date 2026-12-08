import { HOTSPOT_MIN_REPORTS } from '@/config/constants';
import type { ObstacleReport } from '@/repositories';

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

/** Aggregates active reports by path segment for facilities hotspot summaries. */
export function computeHotspots(
  reports: readonly ObstacleReport[],
  minReports: number = HOTSPOT_MIN_REPORTS,
): HotspotEntry[] {
  const grouped = new Map<string, HotspotEntry>();
  for (const report of reports) {
    if (report.status === 'rejected') continue;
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
      continue;
    }
    existing.totalReports += report.reportCount;
    if (report.status === 'verified') existing.verifiedCount += 1;
    else if (report.status === 'pending') existing.pendingCount += 1;
    if (report.updatedAt > existing.latestAt) {
      existing.latestAt = report.updatedAt;
      existing.latestTitle = report.title;
    }
  }
  return Array.from(grouped.values())
    .filter((entry) => entry.totalReports >= minReports)
    .sort((a, b) => b.totalReports - a.totalReports);
}
