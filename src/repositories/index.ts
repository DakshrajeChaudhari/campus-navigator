import type { CampusRepository } from './campusRepository';
import { InMemoryCampusRepository } from './inMemoryRepository';
import { SupabaseCampusRepository } from './supabaseRepository';

const globalForRepo = globalThis as typeof globalThis & {
  __acnInMemoryRepo?: InMemoryCampusRepository;
};

/**
 * Returns the configured CampusRepository: Supabase when credentials are
 * present, otherwise a shared in-memory repository (demo mode).
 */
export function getCampusRepository(): CampusRepository {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (url && serviceRoleKey) {
    return new SupabaseCampusRepository({ url, serviceRoleKey });
  }

  if (!globalForRepo.__acnInMemoryRepo) {
    globalForRepo.__acnInMemoryRepo = new InMemoryCampusRepository();
  }
  return globalForRepo.__acnInMemoryRepo;
}

export {
  CorruptedStorageError,
  createEmptyRerouteStats,
  parseStoredGraph,
  parseStoredReports,
  parseStoredRerouteStats,
} from './campusRepository';
export type {
  CampusRepository,
  ObstacleReport,
  RateLimitResult,
  RerouteImpactIncrement,
  RerouteStats,
} from './campusRepository';
export { InMemoryCampusRepository } from './inMemoryRepository';
export { SupabaseCampusRepository } from './supabaseRepository';
