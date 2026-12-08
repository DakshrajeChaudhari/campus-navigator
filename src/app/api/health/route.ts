import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';

export const dynamic = 'force-dynamic';

/**
 * Liveness + storage diagnostics. `storage` reports whether the configured
 * backend answered a real query, and `storageError` carries the driver message
 * (table missing, bad key, wrong URL) so misconfiguration is obvious without
 * digging through encrypted production logs.
 */
export async function GET(): Promise<NextResponse> {
  const repo = getCampusRepository();
  const demoMode = repo.isDemoMode();

  let storage: 'memory' | 'ok' | 'error' = demoMode ? 'memory' : 'ok';
  let storageError: string | undefined;

  if (!demoMode) {
    try {
      await repo.getGraph();
    } catch (error) {
      storage = 'error';
      storageError = error instanceof Error ? error.message : String(error);
      console.error('[health] campus storage check failed:', error);
    }
  }

  return NextResponse.json({
    ok: storage !== 'error',
    demoMode,
    storage,
    storageError,
    timestamp: new Date().toISOString(),
  });
}
