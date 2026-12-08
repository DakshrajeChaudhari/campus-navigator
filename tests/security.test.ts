import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { SECURITY_CONFIG } from '@/config/constants';
import { InMemoryCampusRepository } from '@/repositories';
import {
  constantTimeCompare,
  createSessionToken,
  loginAdmin,
  LoginThrottledError,
  verifySessionToken,
  AdminConfigError,
  resolveSigningKey,
} from '@/services/adminService';
import {
  createReportSchema,
  MalformedJsonError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  readJsonWithLimit,
  routeQuerySchema,
} from '@/validators/schemas';
import { GET as adminReportsGet } from '@/app/api/admin/reports/route';
import { PATCH as adminReportPatch } from '@/app/api/admin/reports/[id]/route';
import { GET as healthGet } from '@/app/api/health/route';
import { getClientIp, rejectCrossSiteRequest } from '@/app/api/_helpers';
import { NextRequest } from 'next/server';
import { middleware } from '../middleware';

const SIGNING_KEY = 'test-signing-key-for-security-suite';

describe('Security, Validation & Auth (S5)', () => {
  const originalAdminSecret = process.env.ADMIN_SECRET;

  beforeEach(() => {
    process.env.ADMIN_SECRET = 'test-admin-secret-value';
  });

  afterEach(() => {
    process.env.ADMIN_SECRET = originalAdminSecret;
  });

  it('rejects malformed input and unknown extra fields via Zod .strict()', () => {
    expect(() =>
      routeQuerySchema.parse({
        startId: 'main-gate',
        endId: 'library',
        profile: 'wheelchair',
        extraField: 'should-fail',
      }),
    ).toThrow();

    expect(() =>
      routeQuerySchema.parse({
        startId: '',
        endId: 'library',
        profile: 'invalid-profile',
      }),
    ).toThrow();

    expect(() =>
      createReportSchema.parse({
        edgeId: 'e-lib-plaza-lift',
        title: 'ab',
        description: 'short',
        category: 'lift_outage',
      }),
    ).toThrow();
  });

  it('strips control characters from bounded report text', () => {
    const parsed = createReportSchema.parse({
      edgeId: 'e-lib-plaza-lift', title: 'Lift\u0000 outage',
      description: 'Lift is\u0007 broken today.', category: 'lift_outage',
    });
    expect(parsed.title).toBe('Lift outage');
    expect(parsed.description).toBe('Lift is broken today.');
    expect(() => createReportSchema.parse({ edgeId: 'e', title: 'x'.repeat(121), description: 'valid length description', category: 'lighting' })).toThrow();
  });

  it('returns only public-safe health fields', async () => {
    const response = await healthGet();
    const body = await response.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['ok', 'storage', 'timestamp']);
    expect(body.storage).toBe('memory');
  });

  it('uses trusted IP headers and the last forwarded hop fallback', () => {
    expect(getClientIp(new Request('https://campus.test', { headers: {
      'x-vercel-forwarded-for': '198.51.100.7', 'x-real-ip': '203.0.113.4', 'x-forwarded-for': '192.0.2.1, 192.0.2.2',
    } }))).toBe('198.51.100.7');
    expect(getClientIp(new Request('https://campus.test', { headers: {
      'x-real-ip': '203.0.113.4', 'x-forwarded-for': '192.0.2.1, 192.0.2.2',
    } }))).toBe('203.0.113.4');
    expect(getClientIp(new Request('https://campus.test', { headers: {
      'x-forwarded-for': '192.0.2.1, 192.0.2.2',
    } }))).toBe('192.0.2.2');
  });

  it('rejects cross-site origin and fetch metadata headers', () => {
    expect(rejectCrossSiteRequest(new Request('https://campus.test/api/reports', { method: 'POST', headers: { origin: 'https://attacker.test' } }))?.status).toBe(403);
    expect(rejectCrossSiteRequest(new Request('https://campus.test/api/reports', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } }))?.status).toBe(403);
    expect(rejectCrossSiteRequest(new Request('https://campus.test/api/reports', { method: 'POST', headers: { origin: 'https://campus.test', 'sec-fetch-site': 'same-origin' } }))).toBeNull();
  });

  it('creates a per-request CSP nonce without allowing inline scripts', () => {
    const response = middleware(new NextRequest('https://campus.test/'));
    const policy = response.headers.get('content-security-policy') ?? '';
    const nonceSource = policy.match(/'nonce-[^']+'/)?.[0];
    expect(nonceSource).toBeTruthy();
    expect(policy.match(/script-src ([^;]+)/)?.[1]).not.toContain('unsafe-inline');
  });

  it('requires strong production secrets', async () => {
    const repo = new InMemoryCampusRepository();
    await expect(loginAdmin(repo, 'weak', '127.0.0.1', { adminSecret: 'weak', sessionSecret: 'session-key' }, true)).rejects.toThrow(AdminConfigError);
    await expect(loginAdmin(repo, 'strong-enough-secret', '127.0.0.1', { adminSecret: 'strong-enough-secret', sessionSecret: undefined }, true)).rejects.toThrow(AdminConfigError);
    expect(() => resolveSigningKey({ adminSecret: 'development-secret', sessionSecret: undefined }, false)).not.toThrow();
    expect(() => resolveSigningKey({ adminSecret: 'production-secret', sessionSecret: undefined }, true)).toThrow(AdminConfigError);
  });

  it('rejects oversized request bodies and malformed JSON', async () => {
    const oversizedPayload = JSON.stringify({
      title: 'a'.repeat(SECURITY_CONFIG.maxRequestBodyBytes + 100),
    });
    const oversizedReq = new Request('http://localhost/api/reports', {
      method: 'POST',
      body: oversizedPayload,
      headers: { 'content-type': 'application/json' },
    });

    await expect(readJsonWithLimit(oversizedReq)).rejects.toThrow(
      PayloadTooLargeError,
    );

    const malformedReq = new Request('http://localhost/api/reports', {
      method: 'POST',
      body: '{invalid-json',
      headers: { 'content-type': 'application/json' },
    });

    await expect(readJsonWithLimit(malformedReq)).rejects.toThrow(
      MalformedJsonError,
    );
    const wrongType = new Request('http://localhost/api/reports', {
      method: 'POST', body: '{"title":"x"}', headers: { 'content-type': 'text/plain' },
    });
    await expect(readJsonWithLimit(wrongType)).rejects.toThrow(UnsupportedMediaTypeError);
  });

  it('rejects missing, expired, or tampered session tokens', () => {
    const now = 1_700_000_000_000;
    const valid = createSessionToken(SIGNING_KEY, now, 3600);

    expect(verifySessionToken(valid, SIGNING_KEY, now)).toBe(true);
    expect(verifySessionToken(null, SIGNING_KEY, now)).toBe(false);
    expect(verifySessionToken('malformed', SIGNING_KEY, now)).toBe(false);

    // Expired token
    expect(verifySessionToken(valid, SIGNING_KEY, now + 3601 * 1000)).toBe(
      false,
    );

    // Tampered signature
    const parts = valid.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tamperedSignatureValue`;
    expect(verifySessionToken(tampered, SIGNING_KEY, now)).toBe(false);

    // Tampered expiry
    const tamperedExp = `${Number(parts[0]) + 9999}.${parts[1]}.${parts[2]}`;
    expect(verifySessionToken(tamperedExp, SIGNING_KEY, now)).toBe(false);
  });

  it('blocks unauthorized admin API calls without a valid session cookie', async () => {
    const getRes = await adminReportsGet(
      new Request('http://localhost/api/admin/reports'),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await adminReportPatch(
      new Request('http://localhost/api/admin/reports/123', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'verify' }),
      }),
      { params: Promise.resolve({ id: '123' }) },
    );
    expect(patchRes.status).toBe(401);

    // Tampered cookie also returns 401
    const tamperedRes = await adminReportsGet(
      new Request('http://localhost/api/admin/reports', {
        headers: {
          cookie: `${SECURITY_CONFIG.adminCookieName}=9999999999.nonce.badsig`,
        },
      }),
    );
    expect(tamperedRes.status).toBe(401);
  });

  it('throttles repeated failed admin login attempts', async () => {
    const repo = new InMemoryCampusRepository();
    const env = { adminSecret: 'correct-secret', sessionSecret: 'sig' };

    for (let i = 0; i < SECURITY_CONFIG.adminLoginMaxAttempts; i += 1) {
      await expect(
        loginAdmin(repo, 'wrong-secret', '10.0.0.5', env),
      ).rejects.toThrow();
    }

    await expect(
      loginAdmin(repo, 'correct-secret', '10.0.0.5', env),
    ).rejects.toThrow(LoginThrottledError);
  });

  it('performs constant-time comparison regardless of string length', () => {
    expect(constantTimeCompare('abc', 'abc')).toBe(true);
    expect(constantTimeCompare('abc', 'abcd')).toBe(false);
    expect(constantTimeCompare('', 'abc')).toBe(false);
  });

  it('applies a shared failed-login ceiling across IP addresses', async () => {
    const repo = new InMemoryCampusRepository();
    const env = { adminSecret: 'strong-enough-secret', sessionSecret: 'session-key' };
    for (let attempt = 0; attempt < SECURITY_CONFIG.adminGlobalFailedAttemptsMax; attempt += 1) {
      await expect(loginAdmin(repo, 'wrong-secret', `10.0.0.${attempt}`, env)).rejects.toThrow();
    }
    await expect(loginAdmin(repo, 'wrong-secret', '10.0.1.1', env)).rejects.toThrow(LoginThrottledError);
  });
});
