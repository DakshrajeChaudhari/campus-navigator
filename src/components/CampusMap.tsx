import type { CampusEdge, CampusGraph } from '@/lib/routing';

interface CampusMapProps {
  graph: CampusGraph;
  activePath: readonly string[];
  startId: string;
  endId: string;
}

export function CampusMap({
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

            const stroke = isBlocked
              ? 'var(--danger)'
              : isActive
                ? 'var(--primary)'
                : 'var(--map-line)';
            const strokeWidth = isActive ? 5 : isBlocked ? 3 : 2;
            const dashArray = isBlocked
              ? '7 5'
              : !edge.step_free
                ? '3 3'
                : undefined;

            const midX = (fromNode.x + toNode.x) / 2;
            const midY = (fromNode.y + toNode.y) / 2;

            return (
              <g key={edge.id}>
                <line
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dashArray}
                />
                {isBlocked && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <circle r="10" fill="var(--danger)" />
                    <text
                      x="0"
                      y="4"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--on-color)"
                    >
                      X
                    </text>
                  </g>
                )}
              </g>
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
      <div className="map-legend">
        <span>
          <strong>Solid Blue:</strong> Selected accessible route
        </span>
        <span>
          <strong>Dashed Red (X):</strong> Blocked obstacle
        </span>
        <span>
          <strong>Dotted Grey:</strong> Stairs (not step-free)
        </span>
        <span>
          <strong>S / E:</strong> Start / Destination
        </span>
      </div>
    </section>
  );
}
