import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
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
import { MalformedJsonError, PayloadTooLargeError, UnsupportedMediaTypeError } from '@/validators/schemas';

/**
 * Extracts best-effort client IP from request headers.
 */
export function getClientIp(request: Request): string {
  const vercelAddress = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelAddress) return vercelAddress;
  const realAddress = request.headers.get('x-real-ip')?.trim();
  if (realAddress) return realAddress;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded.split(',').map((hop) => hop.trim()).filter(Boolean);
    const last = hops.at(-1);
    if (last) return last;
  }
  return '127.0.0.1';
}

/** Rejects state-changing browser requests that claim a cross-site origin. */
export function rejectCrossSiteRequest(request: Request): NextResponse | null {
  if (request.headers.get('sec-fetch-site')?.toLowerCase() === 'cross-site') {
    return NextResponse.json({ error: 'Cross-site request rejected' }, { status: 403 });
  }
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return NextResponse.json({ error: 'Cross-site request rejected' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
    }
  }
  return null;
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
export async function isAdminAuthenticated(request: Request): Promise<boolean> {
  const config = getAdminConfigFromEnv();
  if (!config.adminSecret) {
    return false;
  }
  const token = getCookieValue(request, SECURITY_CONFIG.adminCookieName);
  try {
    const signingKey = resolveSigningKey(config);
    return Boolean(token && verifySessionToken(token, signingKey) && !(await getCampusRepository().isSessionRevoked(token)));
  } catch {
    return false;
  }
}

/**
 * Maps domain and validation errors to clean JSON HTTP responses.
 */
export function handleApiError(error: unknown): NextResponse {
  if (error instanceof UnsupportedMediaTypeError) {
    return NextResponse.json({ error: error.message }, { status: 415 });
  }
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
