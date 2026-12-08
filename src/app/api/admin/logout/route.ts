import { NextResponse } from 'next/server';
import { SECURITY_CONFIG } from '@/config/constants';
import { getCampusRepository } from '@/repositories';
import { getCookieValue, handleApiError, rejectCrossSiteRequest } from '../../_helpers';

/** Revokes the active admin token and clears the session cookie. */
export async function POST(request: Request): Promise<NextResponse> {
  const rejected = rejectCrossSiteRequest(request);
  if (rejected) return rejected;
  try {
    const token = getCookieValue(request, SECURITY_CONFIG.adminCookieName);
    if (token) {
      const expiration = Number(token.split('.')[0]) * 1000;
      if (Number.isFinite(expiration) && expiration > Date.now()) {
        await getCampusRepository().revokeSession(token, expiration);
      }
    }
    const response = NextResponse.json({ authenticated: false });
    response.cookies.set(SECURITY_CONFIG.adminCookieName, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
