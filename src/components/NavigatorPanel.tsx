'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PROFILE_IDS, type ProfileId } from '@/config/constants';
import type { CampusGraph, RouteResult } from '@/lib/routing';
import { CampusMap } from './CampusMap';
import { DemoBanner } from './DemoBanner';
import { ReportForm } from './ReportForm';
import { RouteDirections } from './RouteDirections';

interface SnapshotResponse {
  graph: CampusGraph;
  demoMode: boolean;
  verifiedObstacles: Array<{
    edgeId: string;
    edgeLabel: string;
    title: string;
  }>;
  statusStrip: { activeVerifiedObstacles: number; pendingReports: number };
}

const PROFILE_LABELS: Record<ProfileId, string> = {
  wheelchair: 'Wheelchair (step-free, <=8% slope, >=1.2m width)',
  crutches: 'Crutches / Injury (avoids steep slopes & gravel)',
  stroller: 'Stroller (step-free, >=1.0m width)',
  'low-vision': 'Low Vision (prefers lit & tactile paths)',
  default: 'Standard / Default',
};

export function NavigatorPanel({
  initialSnapshot,
}: {
  initialSnapshot: SnapshotResponse;
}) {
  const [snapshot, setSnapshot] = useState<SnapshotResponse>(initialSnapshot);
  const [startId, setStartId] = useState<string>('main-gate');
  const [endId, setEndId] = useState<string>('library');
  const [profile, setProfile] = useState<ProfileId>('wheelchair');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [loadingRoute, setLoadingRoute] = useState<boolean>(false);

  const refreshGraph = useCallback(async () => {
    try {
      const res = await fetch('/api/graph', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as SnapshotResponse;
        setSnapshot(data);
      }
    } catch {
      // Keep existing snapshot on transient error
    }
  }, []);

  const fetchRoute = useCallback(
    async (sId: string, eId: string, prof: ProfileId) => {
      setLoadingRoute(true);
      setRouteError(null);
      try {
        const res = await fetch('/api/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startId: sId,
            endId: eId,
            profile: prof,
          }),
        });
        const data = (await res.json()) as RouteResult & { error?: string };
        if (!res.ok) {
          setRouteError(data.error ?? 'Failed to calculate route.');
          setRoute(null);
          return;
        }
        setRoute(data);
      } catch {
        setRouteError('Network error while calculating route.');
        setRoute(null);
      } finally {
        setLoadingRoute(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchRoute(startId, endId, profile);
  }, [startId, endId, profile, fetchRoute]);

  function handleRouteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchRoute(startId, endId, profile);
  }

  const sortedNodes = [...snapshot.graph.nodes].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <div>
      <DemoBanner demoMode={snapshot.demoMode} />

      <section className="hero" aria-labelledby="hero-title">
        <p className="eyebrow">CAMPUS ACCESSIBILITY, AT A GLANCE</p>
        <h1 id="hero-title">Get there with confidence.</h1>
        <p>Plan a route that reflects the paths people can use today.</p>
        <ol className="process-strip"><li><span>1</span>Report</li><li><span>2</span>Verify</li><li><span>3</span>Reroute</li></ol>
      </section>

      <section className="status-strip" aria-label="Campus status">
        <strong>{snapshot.statusStrip.activeVerifiedObstacles === 0 ? '✓ All paths open' : `⛔ ${snapshot.statusStrip.activeVerifiedObstacles} active verified obstacle${snapshot.statusStrip.activeVerifiedObstacles === 1 ? '' : 's'}`}</strong>
        <span aria-hidden="true">·</span>
        <span>{snapshot.statusStrip.pendingReports} pending report{snapshot.statusStrip.pendingReports === 1 ? '' : 's'}</span>
        <span className="sr-only">Campus status: {snapshot.statusStrip.activeVerifiedObstacles} active verified obstacles and {snapshot.statusStrip.pendingReports} pending reports.</span>
      </section>

      <div className="grid-main">
        <div>
          <section className="card" aria-labelledby="route-form-heading">
            <h1 id="route-form-heading">Plan an Accessible Route</h1>
            <p className="muted">
              Routes automatically avoid verified campus obstacles.
            </p>

            <form onSubmit={handleRouteSubmit}>
              <div className="field">
                <label htmlFor="start-node">Start Location</label>
                <select
                  id="start-node"
                  value={startId}
                  onChange={(e) => setStartId(e.target.value)}
                >
                  {sortedNodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name} ({node.kind})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="end-node">Destination</label>
                <select
                  id="end-node"
                  value={endId}
                  onChange={(e) => setEndId(e.target.value)}
                >
                  {sortedNodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name} ({node.kind})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="accessibility-profile">
                  Accessibility Profile
                </label>
                <select
                  id="accessibility-profile"
                  value={profile}
                  onChange={(e) => setProfile(e.target.value as ProfileId)}
                >
                  {PROFILE_IDS.map((pid) => (
                    <option key={pid} value={pid}>
                      {PROFILE_LABELS[pid]}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={loadingRoute}
              >
                {loadingRoute ? 'Routing...' : 'Find Accessible Route'}
              </button>
            </form>

            {snapshot.verifiedObstacles.length > 0 && (
              <div className="alert alert-info" style={{ marginTop: '1rem' }}>
                <strong>Active Verified Obstacles:</strong>
                <ul className="reasons-list">
                  {snapshot.verifiedObstacles.map((obs) => (
                    <li key={`${obs.edgeId}-${obs.title}`}>
                      {obs.edgeLabel}: {obs.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <ReportForm
            edges={snapshot.graph.edges}
            onSubmitted={() => {
              void refreshGraph();
            }}
          />
        </div>

        <div>
          <CampusMap
            graph={snapshot.graph}
            activePath={route?.reachable ? route.path : []}
            startId={startId}
            endId={endId}
          />
          <RouteDirections
            route={route}
            error={routeError}
            loading={loadingRoute}
          />
        </div>
      </div>
    </div>
  );
}
