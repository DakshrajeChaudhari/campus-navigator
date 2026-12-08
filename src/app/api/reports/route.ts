import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { submitObstacleReport } from '@/services/reportService';
import { createReportSchema, readJsonWithLimit } from '@/validators/schemas';
import { getClientIp, handleApiError, rejectCrossSiteRequest } from '../_helpers';

/** Validates and stores a new campus obstacle report. */
export async function POST(request: Request): Promise<NextResponse> {
  const rejected = rejectCrossSiteRequest(request);
  if (rejected) return rejected;
  try {
    const rawBody = await readJsonWithLimit(request);
    const input = createReportSchema.parse(rawBody);
    const repo = getCampusRepository();
    const clientIp = getClientIp(request);
    const result = await submitObstacleReport(repo, input, clientIp);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
