import { describe, expect, it } from 'vitest';
import {
  CorruptedStorageError,
  parseStoredGraph,
  parseStoredReports,
} from '@/repositories';

describe('Storage Resilience (S2)', () => {
  it('throws CorruptedStorageError on malformed graph JSON or structure', () => {
    expect(() => parseStoredGraph('{not-valid-json')).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredGraph({ version: 'bad' })).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredGraph(null)).toThrow(CorruptedStorageError);
  });

  it('throws CorruptedStorageError on malformed reports JSON or entries', () => {
    expect(() => parseStoredReports('{"not":"an-array"}')).toThrow(
      CorruptedStorageError,
    );
    expect(() => parseStoredReports('broken-json')).toThrow(
      CorruptedStorageError,
    );
    expect(() =>
      parseStoredReports([{ id: 123, edgeId: null }]),
    ).toThrow(CorruptedStorageError);
  });

  it('parses valid serialized graph and reports cleanly', () => {
    const graph = parseStoredGraph(
      JSON.stringify({ version: 1, nodes: [], edges: [] }),
    );
    expect(graph.version).toBe(1);

    const reports = parseStoredReports(
      JSON.stringify([
        { id: 'r1', edgeId: 'e1', status: 'pending' },
      ]),
    );
    expect(reports).toHaveLength(1);
  });
});
