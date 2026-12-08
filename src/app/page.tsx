import { NavigatorPanel } from '@/components/NavigatorPanel';
import { getCampusRepository } from '@/repositories';
import { getCampusSnapshot } from '@/services/routingService';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const repo = getCampusRepository();
  const initialSnapshot = await getCampusSnapshot(repo);

  return <NavigatorPanel initialSnapshot={initialSnapshot} />;
}
