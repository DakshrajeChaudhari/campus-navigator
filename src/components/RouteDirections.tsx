import { useEffect, useRef, useState } from 'react';
import type { RouteResult } from '@/lib/routing';

interface RouteDirectionsProps {
  route: RouteResult | null;
  error: string | null;
  loading: boolean;
}

/** Presents route comparison, avoided obstacles, and copyable directions. */
export function RouteDirections({
  route,
  error,
  loading,
}: RouteDirectionsProps) {
  const [copyMessage, setCopyMessage] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading && (route || error)) headingRef.current?.focus();
    wasLoading.current = loading;
  }, [loading, route, error]);
  async function copyDirections() {
    const text = route?.steps.map((step, index) => `${index + 1}. ${step.instruction}`).join('\n') ?? '';
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopyMessage('Copied.');
    } catch {
      setCopyMessage('Clipboard unavailable. Select and copy the directions manually.');
    }
  }

  return (
    <section
      className="card"
      aria-labelledby="directions-heading"
      aria-live="polite"
    >
      <h2 id="directions-heading" tabIndex={-1} ref={headingRef}>Route &amp; Text Directions</h2>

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

          <section className="comparison-card" aria-label="Route comparison">
            <h3>Route comparison</h3>
            <div className="comparison-grid">
              <div><strong>Accessible route</strong><span>{route.totalDistanceM} m · {route.comparison.accessibleSteps ?? 0} steps</span></div>
              <div><strong>Unrestricted shortest</strong><span>{route.comparison.unrestrictedDistanceM === null ? 'Unavailable' : `${route.comparison.unrestrictedDistanceM} m · ${route.comparison.unrestrictedSteps ?? 0} steps`}</span></div>
              <div><strong>Extra distance</strong><span>{route.comparison.extraDistanceM === null ? '—' : `${route.comparison.extraDistanceM} m`}</span></div>
              <div><strong>Steepest slope</strong><span>{route.comparison.steepestSlopePct === null ? '—' : `${route.comparison.steepestSlopePct}%`}</span></div>
              <div><strong>Estimated walking time</strong><span>{route.comparison.estimatedWalkingMinutes === null ? '—' : `${route.comparison.estimatedWalkingMinutes} min (${route.comparison.walkingSpeedMps} m/s)`}</span></div>
            </div>
          </section>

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
          {route.steps.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => void copyDirections()}>Copy directions</button>}
          <p className="sr-only" aria-live="polite">{copyMessage}</p>
          {route.steps.length === 0 ? (
            <p className="muted">
              {route.startId === route.endId ? 'You are already at your destination.' : 'No steps are needed.'}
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
