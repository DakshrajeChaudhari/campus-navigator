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
  public error: { message: string } | null = null;
}

/**
 * Minimal stand-in for the Supabase query builder, covering only the calls the
 * repository makes: select().eq().maybeSingle(), await select(), and upsert().
 */
class FakeQuery implements PromiseLike<FakeResult> {
  private readonly filters: Array<{ column: string; value: unknown }> = [];
  private offset = 0;
  private limit = Number.MAX_SAFE_INTEGER;
  private orderColumn = '';
  private ascending = true;
  private updatePayload: Row | null = null;

  public constructor(private readonly table: FakeTable) {}

  public select(): this {
    return this;
  }

  public eq(column: string, value: unknown): this {
    this.filters.push({ column, value });
    return this;
  }

  public in(column: string, values: unknown[]): this {
    this.filters.push({ column, value: values });
    return this;
  }

  public order(column: string, options?: { ascending?: boolean }): this {
    this.orderColumn = column;
    this.ascending = options?.ascending ?? true;
    return this;
  }

  public range(from: number, to: number): this {
    this.offset = from;
    this.limit = to - from + 1;
    return this;
  }

  public maybeSingle(): Promise<{ data: Row | null; error: { message: string } | null }> {
    if (this.table.error) return Promise.resolve({ data: null, error: this.table.error });
    const [first] = this.matching();
    return Promise.resolve({ data: first ?? null, error: null });
  }

  public upsert(payload: Row): Promise<{ error: { message: string } | null }> {
    if (this.table.error) return Promise.resolve({ error: this.table.error });
    const id = String(payload.id ?? payload.key);
    this.table.rows.set(id, payload);
    return Promise.resolve({ error: null });
  }

  public update(payload: Row): this {
    this.updatePayload = payload;
    return this;
  }

  public then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?:
      | ((value: FakeResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const matched = this.matching();
    if (this.updatePayload) {
      for (const row of matched) Object.assign(row, this.updatePayload);
    }
    return Promise.resolve<FakeResult>({
      data: matched,
      error: this.table.error,
    }).then(onfulfilled, onrejected);
  }

  private matching(): Row[] {
    const rows = [...this.table.rows.values()].filter((row) => this.filters.every((filter) => {
      const value = filter.column === 'payload->>status'
        ? (row.payload as { status?: unknown } | undefined)?.status : row[filter.column];
      return Array.isArray(filter.value) ? filter.value.includes(value) : value === filter.value;
    }));
    if (this.orderColumn) rows.sort((left, right) => {
      const a = String(left[this.orderColumn] ?? '');
      const b = String(right[this.orderColumn] ?? '');
      return this.ascending ? a.localeCompare(b) : b.localeCompare(a);
    });
    return rows.slice(this.offset, this.offset + this.limit);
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
    resolvedAt: null,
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

  it('filters reports by status and bounds paged reads', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);
    await repo.saveReport(buildReport('report-1'));
    await repo.saveReport({ ...buildReport('report-2'), status: 'verified' });
    expect((await repo.getReports({ status: 'pending', limit: 1 })).map((report) => report.id)).toEqual(['report-1']);
    expect((await repo.getReports({ status: 'verified', limit: 1 })).map((report) => report.id)).toEqual(['report-2']);
    expect((await repo.getReports({ statuses: ['pending', 'verified'], limit: 1, offset: 1 })))
      .toHaveLength(1);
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

  it('uses compare-and-set status transitions for admin review races', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);
    await repo.saveReport(buildReport('report-cas'));
    expect(await repo.transitionReport({ ...buildReport('report-cas'), status: 'verified' }, 'pending')).toBe(true);
    expect(await repo.transitionReport({ ...buildReport('report-cas'), status: 'rejected' }, 'pending')).toBe(false);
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

  it('maps read and write failures to safe storage errors', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);
    const stateTable = fake.tables.campus_state;
    const reportTable = fake.tables.campus_reports;
    if (!stateTable || !reportTable) throw new Error('Fake tables are unavailable');
    stateTable.error = { message: 'offline' };
    await expect(repo.getGraph()).rejects.toThrow('Supabase read failed: offline');
    stateTable.error = null;
    reportTable.error = { message: 'offline' };
    await expect(repo.getReports()).rejects.toThrow('Supabase read failed: offline');
    await expect(repo.getReportById('read-failure')).rejects.toThrow('Supabase read failed: offline');
    await expect(repo.saveReport(buildReport('write-failure'))).rejects.toThrow('Supabase write failed: offline');
  });

  it('reads expiry-aware login buckets, revocations, and empty reroute statistics', async () => {
    const fake = new FakeSupabase();
    const repo = createRepository(fake);
    expect(await repo.getRateLimitStatus('absent', 5)).toBeNull();
    const state = fake.tables.campus_state;
    if (!state) throw new Error('Fake state table is unavailable');
    state.rows.set('rate_limits', { key: 'rate_limits', value: {
      active: { count: 2, resetAtMs: Date.now() + 60_000 },
      expired: { count: 9, resetAtMs: Date.now() - 1 },
      malformed: { count: 'bad', resetAtMs: Date.now() + 60_000 },
    } });
    expect(await repo.getRateLimitStatus('active', 5)).toMatchObject({ allowed: true, remaining: 3 });
    expect(await repo.getRateLimitStatus('expired', 5)).toBeNull();
    await repo.checkAndIncrementRateLimit('active', 2, 60);
    const buckets = state.rows.get('rate_limits')?.value as Record<string, { count: number }>;
    expect(buckets.expired).toBeUndefined();
    expect(buckets.malformed).toBeUndefined();

    expect(await repo.isSessionRevoked('anything')).toBe(false);
    state.rows.set('revoked_sessions', { key: 'revoked_sessions', value: { token: Date.now() + 60_000 } });
    expect(await repo.isSessionRevoked('token')).toBe(true);
    await repo.revokeSession('new-token', Date.now() + 60_000);
    expect(await repo.isSessionRevoked('new-token')).toBe(true);
    expect((await repo.getRerouteStats()).totalRouteRequests).toBe(0);
  });
});
