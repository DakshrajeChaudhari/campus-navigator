import { NextResponse } from 'next/server';
import { SECURITY_CONFIG } from '@/config/constants';
import { getCampusRepository } from '@/repositories';
import { loginAdmin } from '@/services/adminService';
import { adminLoginSchema, readJsonWithLimit } from '@/validators/schemas';
import { getClientIp, handleApiError, rejectCrossSiteRequest } from '../../_helpers';

/** Validates credentials and issues an admin session cookie. */
export async function POST(request: Request): Promise<NextResponse> {
  const rejected = rejectCrossSiteRequest(request);
  if (rejected) return rejected;
  try {
    const rawBody = await readJsonWithLimit(request);
    const input = adminLoginSchema.parse(rawBody);
    const repo = getCampusRepository();
    const clientIp = getClientIp(request);
    const { token, expiresInSec } = await loginAdmin(
      repo,
      input.secret,
      clientIp,
    );

    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(SECURITY_CONFIG.adminCookieName, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: expiresInSec,
    });
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
