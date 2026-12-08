import type { RouteResult } from '@/lib/routing';

interface RouteDirectionsProps {
  route: RouteResult | null;
  error: string | null;
  loading: boolean;
}

export function RouteDirections({
  route,
  error,
  loading,
}: RouteDirectionsProps) {
  return (
    <section
      className="card"
      aria-labelledby="directions-heading"
      aria-live="polite"
    >
      <h2 id="directions-heading">Route &amp; Text Directions</h2>

      {loading && <p className="muted">Calculating accessible route...</p>}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && !route && (
        <p className="muted">
          Select a start location, destination, and accessibility profile, then
          choose <strong>Find Accessible Route</strong>.
        </p>
      )}

      {!loading && !error && route && !route.reachable && (
        <div className="alert alert-error" role="alert">
          <p style={{ marginTop: 0, fontWeight: 700 }}>
            No accessible route found
          </p>
          <p>{route.blockingSummary}</p>
          {route.avoidedReasons.length > 0 && (
            <ul className="reasons-list">
              {route.avoidedReasons.map((item) => (
                <li key={`${item.edgeId}-${item.reason}`}>{item.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!loading && !error && route && route.reachable && (
        <div>
          <div className="metrics-row">
            <div className="metric-box">
              <div className="metric-label">Accessible Distance</div>
              <div className="metric-value">{route.totalDistanceM} m</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Standard Baseline</div>
              <div className="metric-value">
                {route.baselineDistanceM !== null
                  ? `${route.baselineDistanceM} m`
                  : 'N/A'}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Detour Impact</div>
              <div className="metric-value">
                {route.detourExtraM !== null && route.detourExtraM > 0
                  ? `+${route.detourExtraM} m (+${route.detourPct ?? 0}%)`
                  : '0 m (Direct)'}
              </div>
            </div>
          </div>

          {route.avoidedReasons.length > 0 && (
            <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
              <strong>Path decisions &amp; avoided obstacles:</strong>
              <ul className="reasons-list">
                {route.avoidedReasons.map((item) => (
                  <li key={`${item.edgeId}-${item.kind}-${item.reason}`}>
                    {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h3>Step-by-step Directions</h3>
          {route.steps.length === 0 ? (
            <p className="muted">
              You are already at your destination ({route.startId}).
            </p>
          ) : (
            <ol className="steps-list">
              {route.steps.map((step, index) => (
                <li key={`${step.edgeId}-${index}`}>{step.instruction}</li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
