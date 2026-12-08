import type { CampusEdge } from '@/lib/routing';

interface CampusMapEdgeProps {
  edge: CampusEdge;
  from: { x: number; y: number };
  to: { x: number; y: number };
  active: boolean;
}

/** Draws one campus segment with status patterns and a blocked icon. */
export function CampusMapEdge({ edge, from, to, active }: CampusMapEdgeProps) {
  const blocked = edge.status === 'blocked';
  const stroke = blocked ? 'var(--danger)' : active ? 'var(--primary)' : 'var(--map-line)';
  const strokeWidth = active ? 5 : blocked ? 3 : 2;
  const dashArray = blocked ? '7 5' : !edge.step_free ? '3 3' : undefined;
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  return (
    <g>
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={active ? '10 4' : dashArray} />
      {blocked && (
        <g transform={`translate(${midX}, ${midY})`}>
          <circle r="10" fill="var(--danger)" />
          <text x="0" y="4" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--on-color)">X</text>
        </g>
      )}
    </g>
  );
}
