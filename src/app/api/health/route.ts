import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';

export async function GET(): Promise<NextResponse> {
  const repo = getCampusRepository();
  return NextResponse.json({
    ok: true,
    demoMode: repo.isDemoMode(),
    timestamp: new Date().toISOString(),
  });
}
