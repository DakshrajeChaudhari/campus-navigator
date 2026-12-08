import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SupabaseCampusRepository,
  type ObstacleReport,
} from '@/repositories';

type Row = Record<string, unknown>;

interface FakeResult {
  data: Row[] | null;
  error: { message: string } | null;
}

class FakeTable {
  public readonly rows = new Map<string, Row>();
}

/**
 * Minimal stand-in for the Supabase query builder, covering only the calls the
 * repository makes: select().eq().maybeSingle(), await select(), and upsert().
 */
class FakeQuery implements PromiseLike<FakeResult> {
  private readonly filters: Array<{ column: string; value: unknown }> = [];

  public constructor(private readonly table: FakeTable) {}

  public select(): this {
    return this;
  }

  public eq(column: string, value: unknown): this {
    this.filters.push({ column, value });
    return this;
  }

  public maybeSingle(): Promise<{ data: Row | null; error: null }> {
    const [first] = this.matching();
    return Promise.resolve({ data: first ?? null, error: null });
  }

  public upsert(payload: Row): Promise<{ error: null }> {
    const id = String(payload.id ?? payload.key);
    this.table.rows.set(id, payload);
    return Promise.resolve({ error: null });
  }

  public then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?:
      | ((value: FakeResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve<FakeResult>({
      data: this.matching(),
      error: null,
    }).then(onfulfilled, onrejected);
  }

  private matching(): Row[] {
    return [...this.table.rows.values()].filter((row) =>
      this.filters.every((filter) => row[filter.column] === filter.value),
    );
  }
}

class FakeSupabase {
  public readonly tables: Record<string, FakeTable> = {
    campus_state: new FakeTable(),
    campus_reports: new FakeTable(),
  };

  public from(table: string): FakeQuery {
    const target = this.tables[table];
    if (!target) {
      throw new Error(`Unknown table ${table}`);
    }
    return new FakeQuery(target);
  }
}

function createRepository(fake: FakeSupabase): SupabaseCampusRepository {
  return new SupabaseCampusRepository(fake as unknown as SupabaseClient);
}

function buildReport(id: string): ObstacleReport {
  const sequence = id.slice(-1).padStart(2, '0');
  const createdAt = `2026-01-01T00:00:${sequence}.000Z`;
  return {
    id,
    edgeId: 'edge-library-main',
    edgeLabel: 'Library walkway',
    nodeId: 'library',
    title: 'Blocked ramp',
    description: 'Ramp blocked by construction barriers',
    category: 'blocked_ramp',
    status: 'pending',
    dedupeKey: 'edge-library-main:blocked_ramp',
    reportCount: 1,
    createdAt,
    updatedAt: createdAt,
    reviewedAt: null,
  };
}

describe('SupabaseCampusRepository', () => {
  it('seeds the graph from the committed JSON on first read', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);
    expect(repo.isDemoMode()).toBe(false);

    const graph = await repo.getGraph();
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(fake.tables.campus_state?.rows.get('graph')).toBeDefined();

    const again = await repo.getGraph();
    expect(again.version).toBe(graph.version);
    expect(fake.tables.campus_state?.rows.size).toBe(1);
  });

  it('stores each report as its own row and reads them newest first', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);

    await repo.saveReport(buildReport('report-1'));
    await repo.saveReport(buildReport('report-2'));

    const reports = await repo.getReports();
    expect(reports.map((report) => report.id)).toEqual(['report-2', 'report-1']);
    expect(fake.tables.campus_reports?.rows.size).toBe(2);

    const found = await repo.getReportById('report-1');
    expect(found?.title).toBe('Blocked ramp');
    expect(await repo.getReportById('missing')).toBeNull();
  });

  it('updates an existing report without adding a row', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);

    await repo.saveReport(buildReport('report-1'));
    await repo.updateReport({
      ...buildReport('report-1'),
      status: 'verified',
      reviewedAt: '2026-01-02T00:00:00.000Z',
    });

    expect(fake.tables.campus_reports?.rows.size).toBe(1);
    const updated = await repo.getReportById('report-1');
    expect(updated?.status).toBe('verified');
  });

  it('throttles once the rate-limit window is exhausted', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);

    const first = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(first).toMatchObject({ allowed: true, remaining: 1 });

    const second = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(second.allowed).toBe(true);

    const third = await repo.checkAndIncrementRateLimit('1.2.3.4', 2, 60);
    expect(third).toMatchObject({ allowed: false, remaining: 0 });
  });

  it('accumulates reroute stats across requests', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);

    await repo.recordRerouteImpact({
      affectedByVerifiedObstacle: true,
      extraDistanceM: 45.4,
      avoidedObstacleLabels: ['Library lift out of service'],
    });
    const stats = await repo.recordRerouteImpact({
      affectedByVerifiedObstacle: false,
      extraDistanceM: 0,
      avoidedObstacleLabels: [],
    });

    expect(stats.totalRouteRequests).toBe(2);
    expect(stats.affectedRouteRequests).toBe(1);
    expect(stats.totalExtraDistanceM).toBe(45);
    expect(stats.avoidedObstacleCounts['Library lift out of service']).toBe(1);
  });
});
