import type { CampusRepository } from './campusRepository';
import { InMemoryCampusRepository } from './inMemoryRepository';
import { SupabaseCampusRepository } from './supabaseRepository';

const globalForRepo = globalThis as typeof globalThis & {
  __acnInMemoryRepo?: InMemoryCampusRepository;
};

/**
 * Reads an environment variable, tolerating accidental surrounding whitespace
 * or quotes pasted from the Supabase dashboard / Vercel UI.
 */
function readEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return undefined;
  }
  const unquoted = raw.replace(/^["']+|["']+$/g, '').trim();
  return unquoted.length > 0 ? unquoted : undefined;
}

/**
 * Returns the shared in-memory repository used for demo mode and as a
 * degradation path when the configured database is unreachable.
 */
export function getInMemoryRepository(): CampusRepository {
  if (!globalForRepo.__acnInMemoryRepo) {
    globalForRepo.__acnInMemoryRepo = new InMemoryCampusRepository();
  }
  return globalForRepo.__acnInMemoryRepo;
}

/**
 * Returns the configured CampusRepository: Supabase when credentials are
 * present, otherwise a shared in-memory repository (demo mode).
 */
export function getCampusRepository(): CampusRepository {
  const url = readEnv('SUPABASE_URL')?.replace(/\/+$/, '');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (url && serviceRoleKey) {
    return new SupabaseCampusRepository({ url, serviceRoleKey });
  }

  return getInMemoryRepository();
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
  ReportQuery,
} from './campusRepository';
export { InMemoryCampusRepository } from './inMemoryRepository';
export { SupabaseCampusRepository } from './supabaseRepository';
