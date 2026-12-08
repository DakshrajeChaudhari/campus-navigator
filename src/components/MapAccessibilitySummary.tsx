import type { CampusEdge } from '@/lib/routing';

/** Explains map line patterns and lists blocked segments in plain text. */
export function MapAccessibilitySummary({ edges }: { edges: readonly CampusEdge[] }) {
  const blockedEdges = edges.filter((edge) => edge.status === 'blocked');
  return (
    <>
      <div className="map-legend">
        <span><strong>Dashed Blue:</strong> Selected accessible route</span>
        <span><strong>Dashed Red (X):</strong> Blocked obstacle</span>
        <span><strong>Dotted Grey:</strong> Stairs (not step-free)</span>
        <span><strong>S / E:</strong> Start / Destination</span>
      </div>
      <div className="blocked-segments" aria-label="Blocked path segments">
        <strong>Blocked path segments</strong>
        {blockedEdges.length === 0
          ? <p className="muted">No blocked segments.</p>
          : <ul>{blockedEdges.map((edge) => <li key={edge.id}>Blocked: {edge.label} ({edge.from} to {edge.to})</li>)}</ul>}
      </div>
    </>
  );
}
