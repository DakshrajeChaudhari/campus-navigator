import type { CampusRepository } from './campusRepository';
import { BlobCampusRepository } from './blobRepository';
import { InMemoryCampusRepository } from './inMemoryRepository';

const globalForRepo = globalThis as typeof globalThis & {
  __acnInMemoryRepo?: InMemoryCampusRepository;
};

/**
 * Returns the configured CampusRepository: Vercel Blob when the token is
 * present, otherwise a shared in-memory repository (demo mode).
 */
export function getCampusRepository(): CampusRepository {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();

  if (token) {
    return new BlobCampusRepository(token);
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
export { BlobCampusRepository } from './blobRepository';
export { InMemoryCampusRepository } from './inMemoryRepository';
