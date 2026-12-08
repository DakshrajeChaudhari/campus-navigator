import { NextResponse } from 'next/server';
import { getCampusRepository } from '@/repositories';
import { getAdminDashboardData } from '@/services/adminService';
import { handleApiError, isAdminAuthenticated } from '../../_helpers';

export async function GET(request: Request): Promise<NextResponse> {
  if (!isAdminAuthenticated(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const repo = getCampusRepository();
    const data = await getAdminDashboardData(repo);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
