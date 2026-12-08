import { describe, expect, it, beforeEach } from 'vitest';
import { InMemoryCampusRepository } from '@/repositories';
import {
  AdminAuthError,
  InvalidTransitionError,
  loginAdmin,
  ReportNotFoundError,
  resolveSigningKey,
  reviewObstacleReport,
  verifySessionToken,
} from '@/services/adminService';
import { submitObstacleReport } from '@/services/reportService';
import { calculateRoute } from '@/services/routingService';

const TEST_ENV = {
  adminSecret: 'super-secret-hackathon-admin-key',
  sessionSecret: 'super-secret-session-signing-key',
};

describe('Admin Workflow & End-to-End Demo Flow (S2)', () => {
  let repo: InMemoryCampusRepository;

  beforeEach(() => {
    repo = new InMemoryCampusRepository();
  });

  it('completes the full demo workflow: report -> pending -> admin verify -> wheelchair rerouted via ramp', async () => {
    // 1. Before report: wheelchair uses Library Lift
    const initialRoute = await calculateRoute(
      repo,
      'main-gate',
      'library',
      'wheelchair',
    );
    expect(initialRoute.reachable).toBe(true);
    expect(initialRoute.path).toContain('library-lift');

    // 2. User reports "Library lift out of service"
    const submitted = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Lift is out of order with maintenance sign.',
        category: 'lift_outage',
      },
      '127.0.0.1',
    );
    expect(submitted.report.status).toBe('pending');

    // Pending report must NOT block routing before admin verification
    const whilePendingRoute = await calculateRoute(
      repo,
      'main-gate',
      'library',
      'wheelchair',
    );
    expect(whilePendingRoute.path).toContain('library-lift');

    // 3. Admin logs in and verifies the report
    const session = await loginAdmin(
      repo,
      TEST_ENV.adminSecret,
      '127.0.0.1',
      TEST_ENV,
    );
    expect(
      verifySessionToken(session.token, resolveSigningKey(TEST_ENV)),
    ).toBe(true);

    const verified = await reviewObstacleReport(
      repo,
      submitted.report.id,
      'verify',
    );
    expect(verified.status).toBe('verified');
    expect(verified.reviewedAt).toBeTruthy();

    // Graph version incremented and edge + reverse edge blocked
    const updatedGraph = await repo.getGraph();
    expect(updatedGraph.version).toBe(2);
    const liftEdge = updatedGraph.edges.find((e) => e.id === 'e-lib-plaza-lift');
    const liftEdgeRev = updatedGraph.edges.find(
      (e) => e.id === 'e-lib-plaza-lift-rev',
    );
    expect(liftEdge?.status).toBe('blocked');
    expect(liftEdgeRev?.status).toBe('blocked');

    // 4. Wheelchair user requests route to Library and is rerouted via Library Ramp
    const rerouted = await calculateRoute(
      repo,
      'main-gate',
      'library',
      'wheelchair',
    );
    expect(rerouted.reachable).toBe(true);
    expect(rerouted.path).toEqual([
      'main-gate',
      'central-quad',
      'library-plaza',
      'library-ramp',
      'library',
    ]);
    expect(rerouted.avoidedReasons.some((r) => r.reason === 'Avoided Library Lift: out of service')).toBe(true);
    expect(rerouted.detourExtraM).toBeGreaterThan(0);
  });

  it('rejects a pending report without blocking the campus edge', async () => {
    const submitted = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'False alarm on lift',
        description: 'Actually working fine.',
        category: 'lift_outage',
      },
      '127.0.0.1',
    );

    const rejected = await reviewObstacleReport(
      repo,
      submitted.report.id,
      'reject',
    );
    expect(rejected.status).toBe('rejected');

    const graph = await repo.getGraph();
    expect(graph.version).toBe(1);
    const edge = graph.edges.find((e) => e.id === 'e-lib-plaza-lift');
    expect(edge?.status).toBe('open');
  });

  it('prevents invalid state transitions and missing report reviews', async () => {
    await expect(
      reviewObstacleReport(repo, 'missing-id', 'verify'),
    ).rejects.toThrow(ReportNotFoundError);

    const submitted = await submitObstacleReport(
      repo,
      {
        edgeId: 'e-lib-plaza-lift',
        title: 'Library lift out of service',
        description: 'Out of service.',
        category: 'lift_outage',
      },
      '127.0.0.1',
    );
    await reviewObstacleReport(repo, submitted.report.id, 'reject');

    await expect(
      reviewObstacleReport(repo, submitted.report.id, 'verify'),
    ).rejects.toThrow(InvalidTransitionError);
  });

  it('rejects invalid admin secret', async () => {
    await expect(
      loginAdmin(repo, 'wrong-secret', '127.0.0.1', TEST_ENV),
    ).rejects.toThrow(AdminAuthError);
  });

  it('resolves a verified obstacle and reopens its edge for routing', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Library lift out of service',
      description: 'Lift is not working.', category: 'lift_outage',
    }, '127.0.0.1');
    await reviewObstacleReport(repo, submitted.report.id, 'verify');
    const resolved = await reviewObstacleReport(repo, submitted.report.id, 'resolve');
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolvedAt).toBeTruthy();
    const graph = await repo.getGraph();
    expect(graph.edges.find((edge) => edge.id === 'e-lib-plaza-lift')?.status).toBe('open');
    const route = await calculateRoute(repo, 'main-gate', 'library', 'wheelchair');
    expect(route.path).toContain('library-lift');
    await expect(reviewObstacleReport(repo, submitted.report.id, 'resolve')).rejects.toThrow(InvalidTransitionError);
    await expect(reviewObstacleReport(repo, 'unknown-id', 'resolve')).rejects.toThrow(ReportNotFoundError);
  });

  it('keeps the shared path blocked when another verified report covers its reverse edge', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Library lift outage',
      description: 'The lift is not working.', category: 'lift_outage',
    }, '127.0.0.1');
    const verified = await reviewObstacleReport(repo, submitted.report.id, 'verify');
    await repo.saveReport({
      ...verified,
      id: 'reverse-edge-report',
      edgeId: 'e-lib-plaza-lift-rev',
      status: 'verified',
      dedupeKey: 'reverse-edge-report',
    });

    const resolved = await reviewObstacleReport(repo, submitted.report.id, 'resolve');
    expect(resolved.status).toBe('resolved');
    const graph = await repo.getGraph();
    expect(graph.edges.find((edge) => edge.id === 'e-lib-plaza-lift')?.status).toBe('blocked');
    expect(graph.edges.find((edge) => edge.id === 'e-lib-plaza-lift-rev')?.status).toBe('blocked');
  });

  it('allows only one simultaneous review transition for a pending report', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Concurrent lift report',
      description: 'The lift is currently out of service.', category: 'lift_outage',
    }, '127.0.0.1');
    const results = await Promise.allSettled([
      reviewObstacleReport(repo, submitted.report.id, 'verify'),
      reviewObstacleReport(repo, submitted.report.id, 'reject'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('restores the pending status when graph persistence fails during verification', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Verification storage fault',
      description: 'The lift is currently out of service.', category: 'lift_outage',
    }, '127.0.0.1');
    repo.saveGraph = async () => { throw new Error('graph storage failure'); };
    await expect(reviewObstacleReport(repo, submitted.report.id, 'verify')).rejects.toThrow('graph storage failure');
    expect((await repo.getReportById(submitted.report.id))?.status).toBe('pending');
  });

  it('restores the pending status when graph lookup fails during verification', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Graph read fault',
      description: 'The lift is currently out of service.', category: 'lift_outage',
    }, '127.0.0.1');
    repo.getGraph = async () => { throw new Error('graph unavailable'); };
    await expect(reviewObstacleReport(repo, submitted.report.id, 'verify')).rejects.toThrow('graph unavailable');
    expect((await repo.getReportById(submitted.report.id))?.status).toBe('pending');
  });

  it('reports a resolution storage failure when compare-and-set storage rejects', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Resolution storage fault',
      description: 'The lift is currently out of service.', category: 'lift_outage',
    }, '127.0.0.1');
    await reviewObstacleReport(repo, submitted.report.id, 'verify');
    repo.transitionReport = async () => { throw new Error('storage unavailable'); };
    await expect(reviewObstacleReport(repo, submitted.report.id, 'resolve')).rejects.toThrow('Could not save the resolved obstacle');
  });

  it('refuses to resolve pending and rejected reports', async () => {
    const pending = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Lift not working',
      description: 'The lift is still broken.', category: 'lift_outage',
    }, '127.0.0.1');
    await expect(reviewObstacleReport(repo, pending.report.id, 'resolve')).rejects.toThrow(InvalidTransitionError);
    const rejected = await submitObstacleReport(repo, {
      edgeId: 'e-lib-stairs-lib', title: 'False alarm',
      description: 'This report is incorrect.', category: 'construction',
    }, '127.0.0.2');
    await reviewObstacleReport(repo, rejected.report.id, 'reject');
    await expect(reviewObstacleReport(repo, rejected.report.id, 'resolve')).rejects.toThrow(InvalidTransitionError);
  });

  it('restores the blocked graph and returns a clear error when resolution storage fails', async () => {
    const submitted = await submitObstacleReport(repo, {
      edgeId: 'e-lib-plaza-lift', title: 'Library lift out of service',
      description: 'Lift is not working.', category: 'lift_outage',
    }, '127.0.0.1');
    await reviewObstacleReport(repo, submitted.report.id, 'verify');
    const saveGraph = repo.saveGraph.bind(repo);
    let failNextSave = true;
    repo.saveGraph = async (graph) => {
      if (failNextSave) {
        failNextSave = false;
        throw new Error('storage rejected write');
      }
      await saveGraph(graph);
    };
    await expect(reviewObstacleReport(repo, submitted.report.id, 'resolve')).rejects.toThrow('Could not save the resolved obstacle');
    expect((await repo.getReportById(submitted.report.id))?.status).toBe('verified');
    expect((await repo.getGraph()).edges.find((edge) => edge.id === 'e-lib-plaza-lift')?.status).toBe('blocked');
  });
});
