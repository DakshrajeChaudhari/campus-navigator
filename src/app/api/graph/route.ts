import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { getCampusSnapshot } from '@/services/routingService';
import { handleApiError } from '../_helpers';

/** Returns the current campus graph, verified obstacles, and status summary. */
export async function GET(): Promise<NextResponse> {
  try {
    const repo = getCampusRepository();
    const snapshot = await getCampusSnapshot(repo);
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}
