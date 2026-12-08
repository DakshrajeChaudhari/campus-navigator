import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { SECURITY_CONFIG } from '@/config/constants';
import { UnknownNodeError } from '@/lib/routing';
import { CorruptedStorageError } from '@/repositories';
import {
  AdminAuthError,
  AdminConfigError,
  getAdminConfigFromEnv,
  InvalidTransitionError,
  LoginThrottledError,
  ObstacleResolutionStorageError,
  ReportNotFoundError,
  resolveSigningKey,
  verifySessionToken,
} from '@/services/adminService';
import {
  RateLimitExceededError,
  UnknownEdgeError,
} from '@/services/reportService';
import { MalformedJsonError, PayloadTooLargeError } from '@/validators/schemas';

/**
 * Extracts best-effort client IP from request headers.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return request.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

/**
 * Parses a specific cookie value from the Cookie header.
 */
export function getCookieValue(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) {
    return null;
  }
  const pairs = header.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) {
      continue;
    }
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * Verifies that the incoming request carries a valid, non-expired admin session cookie.
 */
export function isAdminAuthenticated(request: Request): boolean {
  const config = getAdminConfigFromEnv();
  if (!config.adminSecret) {
    return false;
  }
  const token = getCookieValue(request, SECURITY_CONFIG.adminCookieName);
  const signingKey = resolveSigningKey(config);
  return verifySessionToken(token, signingKey);
}

/**
 * Maps domain and validation errors to clean JSON HTTP responses.
 */
export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ObstacleResolutionStorageError) {
    console.error('[api] obstacle resolution storage error:', error);
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  if (error instanceof PayloadTooLargeError) {
    return NextResponse.json({ error: error.message }, { status: 413 });
  }
  if (error instanceof MalformedJsonError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'Validation failed',
        issues: error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  }
  if (error instanceof UnknownNodeError || error instanceof UnknownEdgeError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof RateLimitExceededError || error instanceof LoginThrottledError) {
    return NextResponse.json({ error: error.message }, { status: 429 });
  }
  if (error instanceof AdminAuthError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof AdminConfigError) {
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  if (error instanceof ReportNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof InvalidTransitionError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (error instanceof CorruptedStorageError) {
    // Log the driver-level message (missing table, bad key, network) so it is
    // visible in Vercel runtime logs; keep the HTTP response generic.
    console.error('[api] campus storage error:', error);
    return NextResponse.json(
      { error: 'Campus storage data is temporarily unavailable' },
      { status: 500 },
    );
  }

  console.error('[api] unhandled error:', error);
  return NextResponse.json(
    { error: 'An unexpected server error occurred' },
    { status: 500 },
  );
}
