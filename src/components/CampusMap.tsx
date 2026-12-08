import { memo } from 'react';
import type { CampusEdge, CampusGraph } from '@/lib/routing';
import { CampusMapEdge } from './CampusMapEdge';
import { MapAccessibilitySummary } from './MapAccessibilitySummary';

interface CampusMapProps {
  graph: CampusGraph;
  activePath: readonly string[];
  startId: string;
  endId: string;
}

/** Draws the campus network and provides a text equivalent for blocked paths. */
export const CampusMap = memo(function CampusMap({
  graph,
  activePath,
  startId,
  endId,
}: CampusMapProps) {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const activeSegments = new Set<string>();
  for (let i = 0; i < activePath.length - 1; i += 1) {
    const a = activePath[i];
    const b = activePath[i + 1];
    if (a && b) {
      activeSegments.add(`${a}->${b}`);
      activeSegments.add(`${b}->${a}`);
    }
  }

  // Render primary edges only (avoid drawing duplicate -rev lines)
  const primaryEdges: CampusEdge[] = graph.edges.filter(
    (e) => !e.id.endsWith('-rev'),
  );

  return (
    <section className="card" aria-labelledby="map-heading">
      <h2 id="map-heading">Campus Accessibility Map</h2>
      <div className="map-wrapper">
        <svg
          viewBox="0 0 1000 580"
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label="Schematic map of campus buildings, lifts, ramps, and path statuses"
        >
          <title>Campus accessibility map</title>
          <desc>Solid grey lines show open paths, dashed blue lines show the selected route, and dashed red lines with an X show blocked paths. Dotted paths indicate stairs.</desc>
          <rect x="0" y="0" width="1000" height="580" fill="var(--map-bg)" />

          {primaryEdges.map((edge) => {
            const fromNode = nodeById.get(edge.from);
            const toNode = nodeById.get(edge.to);
            if (!fromNode || !toNode) {
              return null;
            }
            const isBlocked = edge.status === 'blocked';
            const isActive =
              activeSegments.has(`${edge.from}->${edge.to}`) && !isBlocked;

            return (
              <CampusMapEdge key={edge.id} edge={edge} from={fromNode} to={toNode} active={isActive} />
            );
          })}

          {graph.nodes.map((node) => {
            const isStart = node.id === startId;
            const isEnd = node.id === endId;
            const onPath = activePath.includes(node.id);

            const fill = isStart
              ? 'var(--success)'
              : isEnd
                ? 'var(--primary)'
                : onPath
                  ? 'var(--primary-hover)'
                  : 'var(--surface)';
            const textColor =
              isStart || isEnd || onPath ? 'var(--on-color)' : 'var(--text)';
            const strokeColor =
              isStart || isEnd || onPath ? 'var(--text)' : 'var(--map-line)';

            return (
              <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                <circle
                  r={isStart || isEnd ? 11 : 8}
                  fill={fill}
                  stroke={strokeColor}
                  strokeWidth="2"
                />
                <text
                  x="0"
                  y="-13"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isStart || isEnd || onPath ? '700' : '600'}
                  fill="var(--text)"
                >
                  {node.name}
                </text>
                {(isStart || isEnd) && (
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={textColor}
                  >
                    {isStart ? 'S' : 'E'}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <MapAccessibilitySummary edges={primaryEdges} />
    </section>
  );
});
