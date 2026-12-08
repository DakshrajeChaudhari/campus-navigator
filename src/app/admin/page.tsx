'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { DemoBanner } from '@/components/DemoBanner';
import type { ObstacleReport } from '@/repositories';
import type { HotspotEntry } from '@/services/reportService';

interface AdminReportsResponse {
  reports: ObstacleReport[];
  hotspots: HotspotEntry[];
  demoMode: boolean;
  nextCursor: number | null;
}

/** Renders the authenticated facilities dashboard and its report actions. */
export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [secret, setSecret] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [data, setData] = useState<AdminReportsResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState('');
  const [cursor, setCursor] = useState(0);
  const authErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (authError) authErrorRef.current?.focus();
  }, [authError]);

  const loadReports = useCallback(async (pageCursor = 0, status = reportStatus) => {
    setCursor(pageCursor);
    setCheckingAuth(true);
    try {
      const params = new URLSearchParams({ limit: '50', cursor: String(pageCursor) });
      if (status) params.set('status', status);
      const res = await fetch(`/api/admin/reports?${params}`, { cache: 'no-store' });
      if (res.status === 401) {
        setAuthenticated(false);
        setData(null);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as AdminReportsResponse;
        setData(json);
        setAuthenticated(true);
      }
    } catch {
      setAuthError('Unable to reach admin API.');
    } finally {
      setCheckingAuth(false);
    }
  }, [reportStatus]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    setActionMessage(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAuthError(json.error ?? 'Login failed.');
        return;
      }
      setSecret('');
      await loadReports();
    } catch {
      setAuthError('Network error during login.');
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false);
    setData(null);
    setActionMessage(null);
  }

  async function handleReview(reportId: string, action: 'verify' | 'reject' | 'resolve') {
    setBusyId(reportId);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMessage(json.error ?? 'Failed to update report.');
        return;
      }
      setActionMessage(action === 'verify'
        ? 'Report verified. Affected campus path is now blocked in routing.'
        : action === 'reject' ? 'Report rejected. Campus path remains open.'
        : 'Report resolved. The affected campus path is open again.');
      await loadReports();
    } catch {
      setActionMessage('Network error while updating report.');
    } finally {
      setBusyId(null);
    }
  }

  if (checkingAuth && !authenticated) {
    return (
      <section className="card">
        <h1>Admin Dashboard</h1>
        <p className="muted">Checking admin session...</p>
      </section>
    );
  }

  if (!authenticated) {
    return (
      <section
        className="card"
        style={{ maxWidth: '460px', margin: '1rem auto' }}
        aria-labelledby="admin-login-heading"
      >
        <h1 id="admin-login-heading">Campus Facilities Admin Login</h1>
        <p className="muted">
          Sign in with the campus admin secret to verify obstacle reports and
          view accessibility hotspots.
        </p>

        <form onSubmit={handleLogin}>
          <div className="field">
            <label htmlFor="admin-secret">Admin Secret (required)</label>
            <input
              id="admin-secret"
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="current-password"
              required
              aria-invalid={authError ? true : undefined}
              aria-describedby={authError ? 'admin-login-error' : undefined}
            />
          </div>

          <button type="submit" className="btn btn-primary">
            Sign In
          </button>

          {authError && (
            <div id="admin-login-error" className="alert alert-error" role="alert" tabIndex={-1} ref={authErrorRef}>
              {authError}
            </div>
          )}
        </form>
      </section>
    );
  }

  const reports = data?.reports ?? [];
  const hotspots = data?.hotspots ?? [];
  const pendingCount = reports.filter((r) => r.status === 'pending').length;

  return (
    <div>
      <DemoBanner demoMode={data?.demoMode ?? false} />

      <div className="card admin-heading">
        <div>
          <h1>
            Facilities Admin Dashboard
          </h1>
          <p className="muted" aria-live="polite">
            {pendingCount} pending report{pendingCount === 1 ? '' : 's'} •{' '}
            {reports.length} total
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleLogout}
        >
          Log Out
        </button>
      </div>

      <section className="stats-grid" aria-label="Report statistics">
        <div className="stat-card"><span>◷ Pending reports</span><strong>{pendingCount}</strong></div>
        <div className="stat-card"><span>⛔ Active obstacles</span><strong>{reports.filter((r) => r.status === 'verified').length}</strong></div>
        <div className="stat-card"><span>✓ Fixed reports</span><strong>{reports.filter((r) => r.status === 'resolved').length}</strong></div>
        <div className="stat-card"><span>— Rejected reports</span><strong>{reports.filter((r) => r.status === 'rejected').length}</strong></div>
      </section>

      {actionMessage && (
        <div
          className="alert alert-info"
          role="status"
          aria-live="polite"
          style={{ marginTop: '1rem' }}
        >
          {actionMessage}
        </div>
      )}

      <section
        className="card"
        style={{ marginTop: '1.25rem' }}
        aria-labelledby="hotspots-heading"
      >
        <h2 id="hotspots-heading">Accessibility Hotspots (Chronic Issues)</h2>
        {hotspots.length === 0 ? (
          <p className="muted">
            No locations have reached the repeated-report threshold yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Path / Facility</th>
                  <th>Total Reports</th>
                  <th>Verified</th>
                  <th>Pending</th>
                  <th>Latest Issue</th>
                </tr>
              </thead>
              <tbody>
                {hotspots.map((spot) => (
                  <tr key={spot.edgeId}>
                    <td>{spot.edgeLabel}</td>
                    <td>{spot.totalReports}</td>
                    <td>{spot.verifiedCount}</td>
                    <td>{spot.pendingCount}</td>
                    <td>{spot.latestTitle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        className="card"
        style={{ marginTop: '1.25rem' }}
        aria-labelledby="queue-heading"
      >
        <h2 id="queue-heading">Obstacle Reports Queue</h2>
        <div className="field">
          <label htmlFor="report-status-filter">Filter by status</label>
          <select id="report-status-filter" value={reportStatus} onChange={(event) => {
            const status = event.target.value;
            setReportStatus(status);
            void loadReports(0, status);
          }}>
            <option value="">All reports</option>
            <option value="pending">Pending</option><option value="verified">Verified</option>
            <option value="resolved">Resolved</option><option value="rejected">Rejected</option>
          </select>
        </div>
        {reports.length === 0 ? (
          <p className="muted">No obstacle reports submitted yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Location</th>
                  <th>Summary &amp; Details</th>
                  <th>Reports</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <span className={`badge badge-${report.status}`}>
                        {report.status === 'verified' ? '⛔ Verified' : report.status === 'resolved' ? '✓ Resolved' : report.status === 'pending' ? '◷ Pending' : '— Rejected'}
                      </span>
                    </td>
                    <td>
                      <strong>{report.edgeLabel}</strong>
                      <div className="muted">{report.category}</div>
                    </td>
                    <td>
                      <div>
                        <strong>{report.title}</strong>
                      </div>
                      <div className="muted">{report.description}</div>
                    </td>
                    <td>{report.reportCount}</td>
                    <td>
                      {report.status === 'pending' ? (
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn btn-success"
                            disabled={busyId === report.id}
                            onClick={() => handleReview(report.id, 'verify')}
                          >
                            Verify &amp; Block Path
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger"
                            disabled={busyId === report.id}
                            onClick={() => handleReview(report.id, 'reject')}
                          >
                            Reject
                          </button>
                        </div>
                      ) : report.status === 'verified' ? (
                        <div className="action-row">
                          <button type="button" className="btn btn-success" disabled={busyId === report.id} onClick={() => handleReview(report.id, 'resolve')}>
                            Mark as fixed
                          </button>
                        </div>
                      ) : (
                        <span className="muted">
                          {report.status === 'resolved' ? 'Resolved' : 'Reviewed'}{' '}
                          {(report.resolvedAt ?? report.reviewedAt)
                            ? new Date(report.resolvedAt ?? report.reviewedAt ?? '').toLocaleString()
                            : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <nav className="action-row" aria-label="Report pages">
        <button type="button" className="btn btn-secondary" disabled={cursor === 0 || checkingAuth} onClick={() => void loadReports(Math.max(0, cursor - 50))}>Previous reports</button>
        <button type="button" className="btn btn-secondary" disabled={!data?.nextCursor || checkingAuth} onClick={() => void loadReports(data?.nextCursor ?? cursor + 50)}>Next reports</button>
      </nav>
    </div>
  );
}
