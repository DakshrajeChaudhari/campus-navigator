import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { calculateRoute } from '@/services/routingService';
import { readJsonWithLimit, routeQuerySchema } from '@/validators/schemas';
import { handleApiError } from '../_helpers';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rawBody = await readJsonWithLimit(request);
    const input = routeQuerySchema.parse(rawBody);
    const repo = getCampusRepository();
    const result = await calculateRoute(
      repo,
      input.startId,
      input.endId,
      input.profile,
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
