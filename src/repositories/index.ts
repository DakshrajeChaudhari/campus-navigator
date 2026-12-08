import type { CampusRepository } from './campusRepository';
import { InMemoryCampusRepository } from './inMemoryRepository';
import { UpstashCampusRepository } from './upstashRepository';

const globalForRepo = globalThis as typeof globalThis & {
  __acnInMemoryRepo?: InMemoryCampusRepository;
};

/**
 * Returns the configured CampusRepository: Upstash Redis when credentials
 * are present, otherwise a shared in-memory repository (demo mode).
 */
export function getCampusRepository(): CampusRepository {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (url && token) {
    return new UpstashCampusRepository(url, token);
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
export { UpstashCampusRepository } from './upstashRepository';
