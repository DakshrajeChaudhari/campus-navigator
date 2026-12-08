import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';

export const dynamic = 'force-dynamic';

type KeyRole = 'anon' | 'service_role' | 'unknown' | 'not-a-jwt';

/**
 * Reads the `role` claim out of the configured Supabase key without verifying
 * it. This is diagnostic only: it tells you whether the server is presenting
 * the service_role key or the public/anon one.
 */
function readKeyRole(raw: string | undefined): KeyRole {
  const key = raw?.trim();
  if (!key) {
    return 'unknown';
  }
  const parts = key.split('.');
  const payload = parts[1];
  if (parts.length !== 3 || !payload) {
    return 'not-a-jwt';
  }
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { role?: unknown };
    if (decoded.role === 'service_role' || decoded.role === 'anon') {
      return decoded.role;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Liveness + storage diagnostics. `storage` reports whether the configured
 * backend answered a real query, and `storageError` carries the driver message
 * (table missing, bad key, wrong URL) so misconfiguration is obvious without
 * digging through encrypted production logs.
 */
export async function GET(): Promise<NextResponse> {
  const repo = getCampusRepository();
  const demoMode = repo.isDemoMode();
  const keyRole = readKeyRole(process.env.SUPABASE_SERVICE_ROLE_KEY);

  let storage: 'memory' | 'ok' | 'error' = demoMode ? 'memory' : 'ok';
  let storageError: string | undefined;
  let hint: string | undefined;

  if (!demoMode) {
    try {
      await repo.getGraph();
    } catch (error) {
      storage = 'error';
      storageError = error instanceof Error ? error.message : String(error);
      console.error('[health] campus storage check failed:', error);

      if (keyRole === 'anon') {
        hint =
          'SUPABASE_SERVICE_ROLE_KEY is the anon/public key. Use the service_role (secret) key instead.';
      } else if (keyRole === 'not-a-jwt') {
        hint =
          'Key is a new-style secret key (not a JWT). If errors persist, use the legacy service_role JWT from Project Settings -> API.';
      } else if (storageError.includes('permission denied')) {
        hint =
          'The database role lacks table privileges. Run the GRANT statements from supabase/schema.sql.';
      }
    }
  }

  return NextResponse.json({
    ok: storage !== 'error',
    demoMode,
    storage,
    keyRole,
    storageError,
    hint,
    timestamp: new Date().toISOString(),
  });
}
