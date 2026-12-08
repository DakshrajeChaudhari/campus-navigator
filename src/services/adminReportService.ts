import type { CampusRepository, ObstacleReport, ReportQuery } from '@/repositories';
import type { CampusGraph } from '@/lib/routing';
import { computeHotspots, type HotspotEntry } from './reportService';
import { InvalidTransitionError, ObstacleResolutionStorageError, ReportNotFoundError } from './adminErrors';

/** Reads the requested reports and active hotspot summaries for admin views. */
export async function getAdminDashboardData(repo: CampusRepository, query: ReportQuery = { limit: 50 }): Promise<{
  reports: ObstacleReport[];
  hotspots: HotspotEntry[];
  demoMode: boolean;
}> {
  const [reports, activeReports] = await Promise.all([
    repo.getReports(query),
    repo.getReports({ statuses: ['pending', 'verified'], limit: 500 }),
  ]);
  return { reports, hotspots: computeHotspots(activeReports), demoMode: repo.isDemoMode() };
}

/** Verifies, rejects, or resolves a report and synchronizes blocked graph edges. */
export async function reviewObstacleReport(
  repo: CampusRepository,
  reportId: string,
  action: 'verify' | 'reject' | 'resolve',
): Promise<ObstacleReport> {
  const report = await repo.getReportById(reportId);
  if (!report) throw new ReportNotFoundError(reportId);
  if (action === 'resolve' ? report.status !== 'verified' : report.status !== 'pending') {
    throw new InvalidTransitionError(report.status, action);
  }
  const now = new Date().toISOString();
  const nextStatus = action === 'verify' ? 'verified' : action === 'reject' ? 'rejected' : 'resolved';
  const updatedReport: ObstacleReport = {
    ...report,
    status: nextStatus,
    updatedAt: now,
    reviewedAt: now,
    resolvedAt: action === 'resolve' ? now : report.resolvedAt,
  };

  let transitioned: boolean;
  try {
    transitioned = await repo.transitionReport(updatedReport, report.status);
  } catch (error) {
    if (action === 'resolve') throw new ObstacleResolutionStorageError();
    throw error;
  }
  if (!transitioned) {
    const current = await repo.getReportById(reportId);
    if (!current) throw new ReportNotFoundError(reportId);
    throw new InvalidTransitionError(current.status, action);
  }

  if (action === 'verify' || action === 'resolve') {
    let graph: CampusGraph | undefined;
    try {
      graph = await repo.getGraph();
      const reverseId = report.edgeId.endsWith('-rev') ? report.edgeId.slice(0, -4) : `${report.edgeId}-rev`;
      const otherActiveReport = action === 'resolve' && (await repo.getReports({ status: 'verified' })).some(
        (item) => item.id !== report.id && item.status === 'verified' &&
          (item.edgeId === report.edgeId || item.edgeId === reverseId),
      );
      const updatedGraph = {
        ...graph,
        version: graph.version + 1,
        edges: graph.edges.map((edge) => {
          if (edge.id !== report.edgeId && edge.id !== reverseId) return edge;
          return { ...edge, status: action === 'verify' || otherActiveReport ? 'blocked' as const : 'open' as const };
        }),
      };
      await repo.saveGraph(updatedGraph);
    } catch (error) {
      if (action === 'resolve') {
        if (graph) {
          try {
            await repo.saveGraph(graph);
          } catch {
            console.error('[admin] failed to restore graph after obstacle resolution error');
          }
        }
        try {
          await repo.transitionReport(report, 'resolved');
        } catch {
          console.error('[admin] failed to restore report after obstacle resolution error');
        }
        throw new ObstacleResolutionStorageError();
      }
      try {
        await repo.transitionReport(report, 'verified');
      } catch {
        console.error('[admin] failed to restore report after verification error');
      }
      throw error;
    }
  }
  return updatedReport;
}
