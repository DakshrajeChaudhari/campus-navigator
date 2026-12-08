export const PROFILE_IDS = [
  'wheelchair',
  'crutches',
  'stroller',
  'low-vision',
  'default',
] as const;

export type ProfileId = (typeof PROFILE_IDS)[number];

export const NODE_KINDS = [
  'gate',
  'building',
  'lift',
  'ramp',
  'crossing',
] as const;

export type NodeKind = (typeof NODE_KINDS)[number];

export const SURFACE_TYPES = [
  'paved',
  'tactile',
  'cobble',
  'gravel',
] as const;

export type SurfaceType = (typeof SURFACE_TYPES)[number];

export const EDGE_STATUSES = ['open', 'blocked'] as const;

export type EdgeStatus = (typeof EDGE_STATUSES)[number];

export const REPORT_CATEGORIES = [
  'lift_outage',
  'blocked_ramp',
  'construction',
  'surface_hazard',
  'lighting',
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_STATUSES = ['pending', 'verified', 'rejected', 'resolved'] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const PROFILE_THRESHOLDS = {
  wheelchairMaxSlopePct: 8,
  wheelchairMinWidthM: 1.2,
  wheelchairModerateSlopePct: 5,
  crutchesMaxSlopePct: 12,
  crutchesModerateSlopePct: 6,
  strollerMaxSlopePct: 10,
  strollerMinWidthM: 1.0,
} as const;

export const PROFILE_PENALTIES = {
  wheelchairCobble: 1.5,
  wheelchairModerateSlope: 1.25,
  crutchesStairs: 2.5,
  crutchesCobble: 1.4,
  crutchesModerateSlope: 1.3,
  strollerGravel: 1.8,
  strollerCobble: 1.4,
  lowVisionUnlit: 2.2,
  lowVisionGravel: 1.6,
  lowVisionCobble: 1.3,
  lowVisionStairs: 1.2,
  lowVisionNonTactile: 1.15,
} as const;

/** Estimated walking speeds used by route time comparisons, in metres per second. */
export const WALKING_SPEED_MPS: Record<ProfileId, number> = {
  wheelchair: 0.8,
  crutches: 0.6,
  stroller: 1.0,
  'low-vision': 0.8,
  default: 1.3,
};

export const SECURITY_CONFIG = {
  maxRequestBodyBytes: 16 * 1024,
  reportRateLimitMax: 10,
  reportRateLimitWindowSec: 60,
  adminLoginMaxAttempts: 5,
  adminLoginWindowSec: 300,
  adminGlobalFailedAttemptsMax: 40,
  adminSessionTtlSec: 3600,
  adminCookieName: 'acn_admin_session',
} as const;

export const HOTSPOT_MIN_REPORTS = 2;

export const DEMO_MODE_BANNER_TEXT =
  'Demo mode: no persistent storage connected — data resets when the server restarts.';
