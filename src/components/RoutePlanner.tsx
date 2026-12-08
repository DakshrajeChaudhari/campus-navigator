'use client';

import { useMemo, type FormEvent } from 'react';
import { PROFILE_IDS, type ProfileId } from '@/config/constants';
import type { CampusGraph } from '@/lib/routing';

const PROFILE_LABELS: Record<ProfileId, string> = {
  wheelchair: 'Wheelchair (step-free, <=8% slope, >=1.2m width)',
  crutches: 'Crutches / Injury (avoids steep slopes & gravel)',
  stroller: 'Stroller (step-free, >=1.0m width)',
  'low-vision': 'Low Vision (prefers lit & tactile paths)',
  default: 'Standard / Default',
};

interface RoutePlannerProps {
  graph: CampusGraph;
  verifiedObstacles: Array<{ edgeId: string; edgeLabel: string; title: string }>;
  startId: string;
  endId: string;
  profile: ProfileId;
  loading: boolean;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
  onProfileChange: (value: ProfileId) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

/** Renders controlled route inputs and the verified obstacle notice. */
export function RoutePlanner({
  graph, verifiedObstacles, startId, endId, profile, loading,
  onStartChange, onEndChange, onProfileChange, onSubmit,
}: RoutePlannerProps) {
  const sortedNodes = useMemo(() => [...graph.nodes].sort((a, b) => a.name.localeCompare(b.name)), [graph.nodes]);
  return (
    <section className="card" aria-labelledby="route-form-heading">
      <h2 id="route-form-heading">Plan an Accessible Route</h2>
      <p className="muted">Routes automatically avoid verified campus obstacles.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="start-node">Start Location (required)</label>
          <select id="start-node" required value={startId} onChange={(event) => onStartChange(event.target.value)}>
            {sortedNodes.map((node) => <option key={node.id} value={node.id}>{node.name} ({node.kind})</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="end-node">Destination (required)</label>
          <select id="end-node" required value={endId} onChange={(event) => onEndChange(event.target.value)}>
            {sortedNodes.map((node) => <option key={node.id} value={node.id}>{node.name} ({node.kind})</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="accessibility-profile">Accessibility Profile (required)</label>
          <select id="accessibility-profile" required value={profile} onChange={(event) => onProfileChange(event.target.value as ProfileId)}>
            {PROFILE_IDS.map((id) => <option key={id} value={id}>{PROFILE_LABELS[id]}</option>)}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Routing...' : 'Find Accessible Route'}
        </button>
      </form>
      {verifiedObstacles.length > 0 && (
        <div className="alert alert-info" style={{ marginTop: '1rem' }}>
          <strong>Active Verified Obstacles:</strong>
          <ul className="reasons-list">
            {verifiedObstacles.map((obstacle) => <li key={`${obstacle.edgeId}-${obstacle.title}`}>{obstacle.edgeLabel}: {obstacle.title}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
