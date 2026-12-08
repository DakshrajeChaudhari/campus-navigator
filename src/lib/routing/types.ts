import type {
  EdgeStatus,
  NodeKind,
  ProfileId,
  SurfaceType,
} from '@/config/constants';

export interface CampusNode {
  id: string;
  name: string;
  kind: NodeKind;
  x: number;
  y: number;
}

export interface CampusEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  distance_m: number;
  step_free: boolean;
  has_lift: boolean;
  slope_pct: number;
  width_m: number;
  surface: SurfaceType;
  lit: boolean;
  status: EdgeStatus;
}

export interface CampusGraph {
  version: number;
  nodes: readonly CampusNode[];
  edges: readonly CampusEdge[];
}

export interface AvoidedReason {
  edgeId: string;
  edgeLabel: string;
  kind: 'blocked' | 'ineligible' | 'penalised';
  reason: string;
}

export interface RouteStep {
  edgeId: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  label: string;
  distanceM: number;
  instruction: string;
  stepFree: boolean;
  hasLift: boolean;
  surface: SurfaceType;
  lit: boolean;
  slopePct: number;
}

export interface RouteResult {
  reachable: boolean;
  profile: ProfileId;
  startId: string;
  endId: string;
  path: string[];
  totalDistanceM: number;
  baselineDistanceM: number | null;
  detourExtraM: number | null;
  detourPct: number | null;
  steps: RouteStep[];
  avoidedReasons: AvoidedReason[];
  blockingSummary: string | null;
  comparison: {
    unrestrictedDistanceM: number | null;
    unrestrictedSteps: number | null;
    accessibleSteps: number | null;
    extraDistanceM: number | null;
    steepestSlopePct: number | null;
    estimatedWalkingMinutes: number | null;
    walkingSpeedMps: number;
  };
}

export class UnknownNodeError extends Error {
  public readonly nodeId: string;

  constructor(nodeId: string) {
    super(`Unknown campus node: "${nodeId}"`);
    this.name = 'UnknownNodeError';
    this.nodeId = nodeId;
  }
}
