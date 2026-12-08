import crypto from 'node:crypto';
import { SECURITY_CONFIG } from '@/config/constants';
import { CorruptedStorageError, type CampusRepository, type ObstacleReport } from '@/repositories';
import { computeHotspots, type HotspotEntry } from './reportService';

export class AdminAuthError extends Error {
  constructor(message = 'Invalid admin credentials') {
    super(message);
    this.name = 'AdminAuthError';
  }
}

export class AdminConfigError extends Error {
  constructor() {
    super('ADMIN_SECRET is not configured on the server');
    this.name = 'AdminConfigError';
  }
}

export class LoginThrottledError extends Error {
  public readonly resetAtMs: number;

  constructor(resetAtMs: number) {
    super('Too many failed login attempts. Please wait before trying again.');
    this.name = 'LoginThrottledError';
    this.resetAtMs = resetAtMs;
  }
}

export class ReportNotFoundError extends Error {
  constructor(id: string) {
    super(`Report "${id}" was not found`);
    this.name = 'ReportNotFoundError';
  }
}

export class InvalidTransitionError extends Error {
  constructor(currentStatus: string, action: string) {
    super(`Cannot ${action} a report that is already "${currentStatus}"`);
    this.name = 'InvalidTransitionError';
  }
}

export class ObstacleResolutionStorageError extends CorruptedStorageError {
  constructor() {
    super('Could not save the resolved obstacle. Please try again.');
    this.name = 'ObstacleResolutionStorageError';
  }
}

export interface AdminCredentialsConfig {
  adminSecret: string | undefined;
  sessionSecret: string | undefined;
}

/**
 * Resolves admin and session signing secrets from environment variables.
 */
export function getAdminConfigFromEnv(): AdminCredentialsConfig {
  return {
    adminSecret: process.env.ADMIN_SECRET?.trim() || undefined,
    sessionSecret: process.env.SESSION_SECRET?.trim() || undefined,
  };
}

/**
 * Compares two strings in constant time by hashing both inputs with SHA-256 first
 * so string length differences never leak via timing.
 */
export function constantTimeCompare(provided: string, expected: string): boolean {
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/**
 * Derives the HMAC signing key from SESSION_SECRET or falls back to ADMIN_SECRET.
 */
export function resolveSigningKey(config: AdminCredentialsConfig): string {
  if (config.sessionSecret) {
    return config.sessionSecret;
  }
  if (!config.adminSecret) {
    throw new AdminConfigError();
  }
  return crypto
    .createHmac('sha256', config.adminSecret)
    .update('acn-session-key-v1')
    .digest('hex');
}

/**
 * Creates a signed, expiring admin session token (`exp.nonce.signature`).
 */
export function createSessionToken(
  signingKey: string,
  nowMs: number = Date.now(),
  ttlSec: number = SECURITY_CONFIG.adminSessionTtlSec,
): string {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', signingKey)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies an admin session token's HMAC signature and expiration timestamp.
 */
export function verifySessionToken(
  token: string | undefined | null,
  signingKey: string,
  nowMs: number = Date.now(),
): boolean {
  if (!token || typeof token !== 'string') {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return false;
  }
  const [expStr, nonce, providedSig] = parts;
  if (!expStr || !nonce || !providedSig || !/^\d+$/.test(expStr)) {
    return false;
  }

  const exp = Number(expStr);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(exp) || exp <= nowSec) {
    return false;
  }

  const payload = `${expStr}.${nonce}`;
  const expectedSig = crypto
    .createHmac('sha256', signingKey)
    .update(payload)
    .digest('base64url');

  return constantTimeCompare(providedSig, expectedSig);
}

/**
 * Authenticates an admin login attempt with throttling and constant-time secret check.
 */
export async function loginAdmin(
  repo: CampusRepository,
  providedSecret: string,
  clientIp: string,
  config: AdminCredentialsConfig = getAdminConfigFromEnv(),
): Promise<{ token: string; expiresInSec: number }> {
  if (!config.adminSecret) {
    throw new AdminConfigError();
  }

  const throttle = await repo.checkAndIncrementRateLimit(
    `admin-login:${clientIp}`,
    SECURITY_CONFIG.adminLoginMaxAttempts,
    SECURITY_CONFIG.adminLoginWindowSec,
  );
  if (!throttle.allowed) {
    throw new LoginThrottledError(throttle.resetAtMs);
  }

  if (!constantTimeCompare(providedSecret, config.adminSecret)) {
    throw new AdminAuthError();
  }

  const signingKey = resolveSigningKey(config);
  const token = createSessionToken(signingKey);
  return {
    token,
    expiresInSec: SECURITY_CONFIG.adminSessionTtlSec,
  };
}

/**
 * Returns all obstacle reports and computed hotspot locations for the admin dashboard.
 */
export async function getAdminDashboardData(repo: CampusRepository): Promise<{
  reports: ObstacleReport[];
  hotspots: HotspotEntry[];
  demoMode: boolean;
}> {
  const reports = await repo.getReports();
  const hotspots = computeHotspots(reports);
  return {
    reports,
    hotspots,
    demoMode: repo.isDemoMode(),
  };
}

/**
 * Verifies or rejects a pending obstacle report.
 * Verifying blocks the affected edge (and its reverse pair) and increments graph.version.
 */
export async function reviewObstacleReport(
  repo: CampusRepository,
  reportId: string,
  action: 'verify' | 'reject' | 'resolve',
): Promise<ObstacleReport> {
  const report = await repo.getReportById(reportId);
  if (!report) {
    throw new ReportNotFoundError(reportId);
  }

  if (action === 'resolve' ? report.status !== 'verified' : report.status !== 'pending') {
    throw new InvalidTransitionError(report.status, action);
  }

  const now = new Date().toISOString();
  const nextStatus = action === 'verify' ? 'verified' : action === 'reject' ? 'rejected' : 'resolved';

  const updatedReport: ObstacleReport = {
    ...report,
    status: nextStatus,
    updatedAt: now,
    reviewedAt: now,
    resolvedAt: action === 'resolve' ? now : report.resolvedAt,
  };

  if (action === 'verify' || action === 'resolve') {
    const graph = await repo.getGraph();
    const reverseId = report.edgeId.endsWith('-rev')
      ? report.edgeId.slice(0, -4)
      : `${report.edgeId}-rev`;

    const otherActiveReport = action === 'resolve' && (await repo.getReports()).some(
      (item) => item.id !== report.id && item.status === 'verified' &&
        (item.edgeId === report.edgeId || item.edgeId === reverseId),
    );
    const updatedEdges = graph.edges.map((edge) => {
      if (edge.id !== report.edgeId && edge.id !== reverseId) return edge;
      return { ...edge, status: action === 'verify' || otherActiveReport ? 'blocked' as const : 'open' as const };
    });

    const updatedGraph = {
      ...graph,
      version: graph.version + 1,
      edges: updatedEdges,
    };

    if (action === 'resolve') {
      try {
        await repo.saveGraph(updatedGraph);
        await repo.updateReport(updatedReport);
      } catch {
        try {
          await repo.saveGraph(graph);
        } catch {
          // Preserve the clear resolution error; the failed restoration is logged below.
          console.error('[admin] failed to restore graph after obstacle resolution error');
        }
        throw new ObstacleResolutionStorageError();
      }
      return updatedReport;
    }

    await repo.saveGraph(updatedGraph);
  }

  await repo.updateReport(updatedReport);
  return updatedReport;
}
