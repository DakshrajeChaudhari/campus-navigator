import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { SECURITY_CONFIG } from '@/config/constants';
import { InMemoryCampusRepository } from '@/repositories';
import {
  constantTimeCompare,
  createSessionToken,
  loginAdmin,
  LoginThrottledError,
  verifySessionToken,
} from '@/services/adminService';
import {
  createReportSchema,
  MalformedJsonError,
  PayloadTooLargeError,
  readJsonWithLimit,
  routeQuerySchema,
} from '@/validators/schemas';
import { GET as adminReportsGet } from '@/app/api/admin/reports/route';
import { PATCH as adminReportPatch } from '@/app/api/admin/reports/[id]/route';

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
});
