import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { POST as submitReportPost } from '@/app/api/reports/route';
import { POST as adminLoginPost } from '@/app/api/admin/login/route';
import { GET as adminReportsGet } from '@/app/api/admin/reports/route';
import { PATCH as adminReportPatch } from '@/app/api/admin/reports/[id]/route';
import { POST as routePost } from '@/app/api/route/route';
import { POST as adminLogoutPost } from '@/app/api/admin/logout/route';

describe('HTTP Route Handlers End-to-End Integration', () => {
  const originalAdminSecret = process.env.ADMIN_SECRET;

  beforeEach(() => {
    process.env.ADMIN_SECRET = 'integration-test-admin-secret';
  });

  afterEach(() => {
    process.env.ADMIN_SECRET = originalAdminSecret;
  });

  it('executes the full HTTP demo workflow with signed HttpOnly SameSite=Strict cookie', async () => {
    // 1. Submit report via POST /api/reports
    const reportRes = await submitReportPost(
      new Request('http://localhost/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          edgeId: 'e-lib-plaza-lift',
          title: 'Library lift out of service',
          description: 'Lift is out of service today.',
          category: 'lift_outage',
        }),
      }),
    );
    expect(reportRes.status).toBe(201);
    const reportJson = (await reportRes.json()) as {
      report: { id: string; status: string };
    };
    expect(reportJson.report.status).toBe('pending');

    // 2. Admin logs in via POST /api/admin/login
    const loginRes = await adminLoginPost(
      new Request('http://localhost/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: 'integration-test-admin-secret' }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=strict');

    const cookiePair = setCookie.split(';')[0] ?? '';

    // 3. Admin views pending report via GET /api/admin/reports
    const listRes = await adminReportsGet(
      new Request('http://localhost/api/admin/reports', {
        headers: { cookie: cookiePair },
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      reports: Array<{ id: string; status: string }>;
    };
    expect(listJson.reports.some((r) => r.id === reportJson.report.id)).toBe(
      true,
    );

    // 4. Admin verifies report via PATCH /api/admin/reports/[id]
    const patchRes = await adminReportPatch(
      new Request(`http://localhost/api/admin/reports/${reportJson.report.id}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: cookiePair,
        },
        body: JSON.stringify({ action: 'verify' }),
      }),
      { params: Promise.resolve({ id: reportJson.report.id }) },
    );
    expect(patchRes.status).toBe(200);

    // 5. Wheelchair user requests route via POST /api/route
    const routeRes = await routePost(
      new Request('http://localhost/api/route', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          startId: 'main-gate',
          endId: 'library',
          profile: 'wheelchair',
        }),
      }),
    );
    expect(routeRes.status).toBe(200);
    const routeJson = (await routeRes.json()) as {
      reachable: boolean;
      path: string[];
      detourExtraM: number | null;
      avoidedReasons: Array<{ reason: string }>;
    };
    expect(routeJson.reachable).toBe(true);
    expect(routeJson.path).toContain('library-ramp');
    expect(routeJson.path).not.toContain('library-lift');
    expect(routeJson.detourExtraM).toBeGreaterThan(0);
    expect(
      routeJson.avoidedReasons.some(
        (r) => r.reason === 'Avoided Library Lift: out of service',
      ),
    ).toBe(true);

    const logoutRes = await adminLogoutPost(new Request('http://localhost/api/admin/logout', {
      method: 'POST', headers: { cookie: cookiePair },
    }));
    expect(logoutRes.status).toBe(200);
    const afterLogout = await adminReportsGet(new Request('http://localhost/api/admin/reports', { headers: { cookie: cookiePair } }));
    expect(afterLogout.status).toBe(401);
  });

  it('rejects cross-origin state-changing requests', async () => {
    const response = await submitReportPost(new Request('http://localhost/api/reports', {
      method: 'POST', headers: { origin: 'https://attacker.example', 'content-type': 'application/json' },
      body: JSON.stringify({ edgeId: 'e-lib-plaza-lift', title: 'Lift out', description: 'The campus lift stopped working.', category: 'lift_outage' }),
    }));
    expect(response.status).toBe(403);
  });
});
