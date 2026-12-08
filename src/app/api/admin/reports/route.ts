import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { getAdminDashboardData } from '@/services/adminService';
import { handleApiError, isAdminAuthenticated } from '../../_helpers';
import { adminReportListQuerySchema } from '@/validators/schemas';

/** Returns an authenticated, filtered page of reports and hotspots. */
export async function GET(request: Request): Promise<NextResponse> {
  if (!(await isAdminAuthenticated(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const repo = getCampusRepository();
    const url = new URL(request.url);
    const query = adminReportListQuerySchema.parse({
      status: url.searchParams.get('status') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
      cursor: url.searchParams.get('cursor') ?? undefined,
    });
    const data = await getAdminDashboardData(repo, {
      ...(query.status ? { status: query.status } : {}),
      limit: query.limit + 1,
      offset: query.cursor,
    });
    const hasNextPage = data.reports.length > query.limit;
    return NextResponse.json({
      ...data,
      reports: data.reports.slice(0, query.limit),
      nextCursor: hasNextPage ? query.cursor + query.limit : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
