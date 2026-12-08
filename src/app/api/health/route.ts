import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';

export const dynamic = 'force-dynamic';

/** Returns public-safe storage health without exposing configuration details. */
export async function GET(): Promise<NextResponse> {
  const repo = getCampusRepository();
  let result: 'memory' | 'ok' | 'error' = repo.isDemoMode() ? 'memory' : 'ok';
  if (result === 'ok') {
    try {
      await repo.getGraph();
    } catch (error) {
      result = 'error';
      console.error('[health] campus storage check failed:', error);
    }
  }
  return NextResponse.json({
    ok: result !== 'error',
    storage: result,
    timestamp: new Date().toISOString(),
  });
}
