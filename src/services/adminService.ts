/** Compatibility barrel for admin authentication and report workflow services. */
export {
  constantTimeCompare,
  createSessionToken,
  getAdminConfigFromEnv,
  loginAdmin,
  resolveSigningKey,
  verifySessionToken,
} from './adminAuthService';
export type { AdminCredentialsConfig } from './adminAuthService';
export {
  getAdminDashboardData,
  reviewObstacleReport,
} from './adminReportService';
export {
  AdminAuthError,
  AdminConfigError,
  InvalidTransitionError,
  LoginThrottledError,
  ObstacleResolutionStorageError,
  ReportNotFoundError,
} from './adminErrors';
