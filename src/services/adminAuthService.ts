import crypto from 'node:crypto';
import { SECURITY_CONFIG } from '@/config/constants';
import type { CampusRepository } from '@/repositories';
import { AdminAuthError, AdminConfigError, LoginThrottledError } from './adminErrors';

export interface AdminCredentialsConfig {
  adminSecret: string | undefined;
  sessionSecret: string | undefined;
}

/** Resolves admin credentials from server environment variables. */
export function getAdminConfigFromEnv(): AdminCredentialsConfig {
  return {
    adminSecret: process.env.ADMIN_SECRET?.trim() || undefined,
    sessionSecret: process.env.SESSION_SECRET?.trim() || undefined,
  };
}

/** Compares secrets without exposing their lengths through timing differences. */
export function constantTimeCompare(provided: string, expected: string): boolean {
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/** Resolves the HMAC signing key, requiring a separate secret in production. */
export function resolveSigningKey(config: AdminCredentialsConfig, production = process.env.NODE_ENV === 'production'): string {
  if (production && !config.sessionSecret) {
    throw new AdminConfigError('SESSION_SECRET must be configured in production');
  }
  if (config.sessionSecret) return config.sessionSecret;
  if (!config.adminSecret) throw new AdminConfigError();
  return crypto.createHmac('sha256', config.adminSecret).update('acn-session-key-v1').digest('hex');
}

/** Creates a signed, expiring admin session token. */
export function createSessionToken(
  signingKey: string,
  nowMs: number = Date.now(),
  ttlSec: number = SECURITY_CONFIG.adminSessionTtlSec,
): string {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', signingKey).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

/** Verifies an admin token signature and expiry. */
export function verifySessionToken(
  token: string | undefined | null,
  signingKey: string,
  nowMs: number = Date.now(),
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, providedSig] = parts;
  if (!expStr || !nonce || !providedSig || !/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(exp) || exp <= nowSec) return false;
  const expectedSig = crypto.createHmac('sha256', signingKey).update(`${expStr}.${nonce}`).digest('base64url');
  return constantTimeCompare(providedSig, expectedSig);
}

/** Authenticates a login attempt with rate limits and a constant-time secret check. */
export async function loginAdmin(
  repo: CampusRepository,
  providedSecret: string,
  clientIp: string,
  config: AdminCredentialsConfig = getAdminConfigFromEnv(),
  production = process.env.NODE_ENV === 'production',
): Promise<{ token: string; expiresInSec: number }> {
  if (!config.adminSecret || (production && config.adminSecret.length < 16)) {
    throw new AdminConfigError('ADMIN_SECRET must be configured and at least 16 characters long in production');
  }
  if (production && !config.sessionSecret) throw new AdminConfigError('SESSION_SECRET must be configured in production');
  const globalStatus = await repo.getRateLimitStatus('admin-login:global', SECURITY_CONFIG.adminGlobalFailedAttemptsMax);
  if (globalStatus && !globalStatus.allowed) throw new LoginThrottledError(globalStatus.resetAtMs);
  const throttle = await repo.checkAndIncrementRateLimit(`admin-login:${clientIp}`, SECURITY_CONFIG.adminLoginMaxAttempts, SECURITY_CONFIG.adminLoginWindowSec);
  if (!throttle.allowed) throw new LoginThrottledError(throttle.resetAtMs);
  if (!constantTimeCompare(providedSecret, config.adminSecret)) {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    const globalThrottle = await repo.checkAndIncrementRateLimit('admin-login:global', SECURITY_CONFIG.adminGlobalFailedAttemptsMax, SECURITY_CONFIG.adminLoginWindowSec);
    if (!globalThrottle.allowed) throw new LoginThrottledError(globalThrottle.resetAtMs);
    throw new AdminAuthError();
  }
  const token = createSessionToken(resolveSigningKey(config, production));
  return { token, expiresInSec: SECURITY_CONFIG.adminSessionTtlSec };
}
