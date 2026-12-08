import {
  PROFILE_PENALTIES,
  PROFILE_THRESHOLDS,
  type ProfileId,
} from '@/config/constants';
import type { AvoidedReason, CampusEdge } from './types';

export interface EdgeEvaluation {
  eligible: boolean;
  weight: number;
  avoidedReason?: AvoidedReason;
}

/**
 * Evaluates whether a campus edge is eligible for a given accessibility profile
 * and computes its weighted traversal cost.
 *
 * Verified obstacles and blocked edges are always excluded for all profiles.
 */
export function evaluateEdgeForProfile(
  edge: CampusEdge,
  profile: ProfileId,
  obstacleReasons?: ReadonlyMap<string, string>,
): EdgeEvaluation {
  const obstacleText = obstacleReasons?.get(edge.id);
  if (edge.status === 'blocked' || obstacleText !== undefined) {
    const detail = obstacleText ?? 'currently blocked';
    return {
      eligible: false,
      weight: Infinity,
      avoidedReason: {
        edgeId: edge.id,
        edgeLabel: edge.label,
        kind: 'blocked',
        reason: `Avoided ${edge.label}: ${detail}`,
      },
    };
  }

  switch (profile) {
    case 'wheelchair':
      return evaluateWheelchair(edge);
    case 'crutches':
      return evaluateCrutches(edge);
    case 'stroller':
      return evaluateStroller(edge);
    case 'low-vision':
      return evaluateLowVision(edge);
    case 'default':
      return { eligible: true, weight: edge.distance_m };
  }
}

function evaluateWheelchair(edge: CampusEdge): EdgeEvaluation {
  if (!edge.step_free) {
    return ineligible(edge, `Avoided ${edge.label}: has steps (not step-free)`);
  }
  if (edge.slope_pct > PROFILE_THRESHOLDS.wheelchairMaxSlopePct) {
    return ineligible(
      edge,
      `Avoided ${edge.label}: slope ${edge.slope_pct}% exceeds ${PROFILE_THRESHOLDS.wheelchairMaxSlopePct}% wheelchair limit`,
    );
  }
  if (edge.width_m < PROFILE_THRESHOLDS.wheelchairMinWidthM) {
    return ineligible(
      edge,
      `Avoided ${edge.label}: width ${edge.width_m}m is narrower than ${PROFILE_THRESHOLDS.wheelchairMinWidthM}m`,
    );
  }
  if (edge.surface === 'gravel') {
    return ineligible(edge, `Avoided ${edge.label}: loose gravel surface`);
  }

  let multiplier = 1;
  const notes: string[] = [];
  if (edge.surface === 'cobble') {
    multiplier *= PROFILE_PENALTIES.wheelchairCobble;
    notes.push('cobblestone surface');
  }
  if (edge.slope_pct > PROFILE_THRESHOLDS.wheelchairModerateSlopePct) {
    multiplier *= PROFILE_PENALTIES.wheelchairModerateSlope;
    notes.push(`${edge.slope_pct}% incline`);
  }

  return weightedResult(edge, multiplier, notes);
}

function evaluateCrutches(edge: CampusEdge): EdgeEvaluation {
  if (edge.slope_pct > PROFILE_THRESHOLDS.crutchesMaxSlopePct) {
    return ineligible(
      edge,
      `Avoided ${edge.label}: slope ${edge.slope_pct}% exceeds ${PROFILE_THRESHOLDS.crutchesMaxSlopePct}% limit`,
    );
  }
  if (edge.surface === 'gravel') {
    return ineligible(edge, `Avoided ${edge.label}: loose gravel surface`);
  }

  let multiplier = 1;
  const notes: string[] = [];
  if (!edge.step_free) {
    multiplier *= PROFILE_PENALTIES.crutchesStairs;
    notes.push('stairs require extra effort');
  }
  if (edge.surface === 'cobble') {
    multiplier *= PROFILE_PENALTIES.crutchesCobble;
    notes.push('uneven cobblestone');
  }
  if (edge.slope_pct > PROFILE_THRESHOLDS.crutchesModerateSlopePct) {
    multiplier *= PROFILE_PENALTIES.crutchesModerateSlope;
    notes.push(`${edge.slope_pct}% incline`);
  }

  return weightedResult(edge, multiplier, notes);
}

function evaluateStroller(edge: CampusEdge): EdgeEvaluation {
  if (!edge.step_free) {
    return ineligible(edge, `Avoided ${edge.label}: has steps (not step-free)`);
  }
  if (edge.width_m < PROFILE_THRESHOLDS.strollerMinWidthM) {
    return ineligible(
      edge,
      `Avoided ${edge.label}: width ${edge.width_m}m is narrower than ${PROFILE_THRESHOLDS.strollerMinWidthM}m`,
    );
  }
  if (edge.slope_pct > PROFILE_THRESHOLDS.strollerMaxSlopePct) {
    return ineligible(
      edge,
      `Avoided ${edge.label}: slope ${edge.slope_pct}% exceeds ${PROFILE_THRESHOLDS.strollerMaxSlopePct}% limit`,
    );
  }

  let multiplier = 1;
  const notes: string[] = [];
  if (edge.surface === 'gravel') {
    multiplier *= PROFILE_PENALTIES.strollerGravel;
    notes.push('gravel surface');
  }
  if (edge.surface === 'cobble') {
    multiplier *= PROFILE_PENALTIES.strollerCobble;
    notes.push('bumpy cobblestone');
  }

  return weightedResult(edge, multiplier, notes);
}

function evaluateLowVision(edge: CampusEdge): EdgeEvaluation {
  let multiplier = 1;
  const notes: string[] = [];

  if (!edge.lit) {
    multiplier *= PROFILE_PENALTIES.lowVisionUnlit;
    notes.push('unlit path');
  }
  if (edge.surface === 'gravel') {
    multiplier *= PROFILE_PENALTIES.lowVisionGravel;
    notes.push('gravel surface');
  } else if (edge.surface === 'cobble') {
    multiplier *= PROFILE_PENALTIES.lowVisionCobble;
    notes.push('uneven cobblestone');
  } else if (edge.surface !== 'tactile') {
    multiplier *= PROFILE_PENALTIES.lowVisionNonTactile;
  }
  if (!edge.step_free) {
    multiplier *= PROFILE_PENALTIES.lowVisionStairs;
    notes.push('unmarked steps');
  }

  return weightedResult(edge, multiplier, notes);
}

function ineligible(edge: CampusEdge, reason: string): EdgeEvaluation {
  return {
    eligible: false,
    weight: Infinity,
    avoidedReason: {
      edgeId: edge.id,
      edgeLabel: edge.label,
      kind: 'ineligible',
      reason,
    },
  };
}

function weightedResult(
  edge: CampusEdge,
  multiplier: number,
  notes: string[],
): EdgeEvaluation {
  const weight = edge.distance_m * multiplier;
  if (notes.length === 0) {
    return { eligible: true, weight };
  }
  return {
    eligible: true,
    weight,
    avoidedReason: {
      edgeId: edge.id,
      edgeLabel: edge.label,
      kind: 'penalised',
      reason: `Penalised ${edge.label}: ${notes.join(', ')}`,
    },
  };
}
