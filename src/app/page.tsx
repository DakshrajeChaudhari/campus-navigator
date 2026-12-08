import { NavigatorPanel } from '@/components/NavigatorPanel';
import { getCampusRepository, getInMemoryRepository } from '@/repositories';
import {
  getCampusSnapshot,
  type CampusSnapshot,
} from '@/services/routingService';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let initialSnapshot: CampusSnapshot;

  try {
    initialSnapshot = await getCampusSnapshot(getCampusRepository());
  } catch (error) {
    // Never show a blank server error page because the database is misconfigured
    // or briefly unreachable; fall back to seed data and let the banner explain.
    console.error(
      '[home] campus storage unavailable, falling back to demo data:',
      error,
    );
    initialSnapshot = await getCampusSnapshot(getInMemoryRepository());
  }

  return <NavigatorPanel initialSnapshot={initialSnapshot} />;
}
