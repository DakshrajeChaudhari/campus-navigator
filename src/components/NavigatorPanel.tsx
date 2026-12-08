'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ProfileId } from '@/config/constants';
import type { CampusGraph, RouteResult } from '@/lib/routing';
import { CampusIntro } from './CampusIntro';
import { CampusMap } from './CampusMap';
import { DemoBanner } from './DemoBanner';
import { ReportForm } from './ReportForm';
import { RouteDirections } from './RouteDirections';
import { RoutePlanner } from './RoutePlanner';

interface SnapshotResponse {
  graph: CampusGraph;
  demoMode: boolean;
  verifiedObstacles: Array<{ edgeId: string; edgeLabel: string; title: string }>;
  statusStrip: { activeVerifiedObstacles: number; pendingReports: number };
}

const EMPTY_PATH: readonly string[] = [];

/** Renders the campus route planner, map, results, and report form. */
export function NavigatorPanel({ initialSnapshot }: { initialSnapshot: SnapshotResponse }) {
  const [snapshot, setSnapshot] = useState<SnapshotResponse>(initialSnapshot);
  const [startId, setStartId] = useState<string>('main-gate');
  const [endId, setEndId] = useState<string>('library');
  const [profile, setProfile] = useState<ProfileId>('wheelchair');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [loadingRoute, setLoadingRoute] = useState<boolean>(false);

  const refreshGraph = useCallback(async () => {
    try {
      const response = await fetch('/api/graph', { cache: 'no-store' });
      if (response.ok) setSnapshot((await response.json()) as SnapshotResponse);
    } catch {
      // Retain the current snapshot during transient network failures.
    }
  }, []);

  const fetchRoute = useCallback(async (start: string, end: string, selectedProfile: ProfileId) => {
    setLoadingRoute(true);
    setRouteError(null);
    try {
      const response = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startId: start, endId: end, profile: selectedProfile }),
      });
      const data = (await response.json()) as RouteResult & { error?: string };
      if (!response.ok) {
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
  }, []);

  useEffect(() => { void fetchRoute(startId, endId, profile); }, [startId, endId, profile, fetchRoute]);

  function handleRouteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchRoute(startId, endId, profile);
  }

  return (
    <div>
      <DemoBanner demoMode={snapshot.demoMode} />
      <CampusIntro status={snapshot.statusStrip} />
      <div className="grid-main">
        <div>
          <RoutePlanner
            graph={snapshot.graph}
            verifiedObstacles={snapshot.verifiedObstacles}
            startId={startId}
            endId={endId}
            profile={profile}
            loading={loadingRoute}
            onStartChange={setStartId}
            onEndChange={setEndId}
            onProfileChange={setProfile}
            onSubmit={handleRouteSubmit}
          />
          <ReportForm edges={snapshot.graph.edges} onSubmitted={() => { void refreshGraph(); }} />
        </div>
        <div>
          <CampusMap graph={snapshot.graph} activePath={route?.reachable ? route.path : EMPTY_PATH} startId={startId} endId={endId} />
          <RouteDirections route={route} error={routeError} loading={loadingRoute} />
        </div>
      </div>
    </div>
  );
}
