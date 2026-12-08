import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { reviewObstacleReport } from '@/services/adminService';
import { adminReviewSchema, readJsonWithLimit } from '@/validators/schemas';
import { handleApiError, isAdminAuthenticated } from '../../../_helpers';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!isAdminAuthenticated(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const rawBody = await readJsonWithLimit(request);
    const input = adminReviewSchema.parse(rawBody);
    const repo = getCampusRepository();
    const updated = await reviewObstacleReport(repo, id, input.action);
    return NextResponse.json({ report: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
