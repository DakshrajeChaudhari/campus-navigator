// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import seedData from '@/data/campus-seed.json';
import { NavigatorPanel } from '@/components/NavigatorPanel';
import { ReportForm } from '@/components/ReportForm';
import { RouteDirections } from '@/components/RouteDirections';
import AdminPage from '@/app/admin/page';
import { findAccessibleRoute, type CampusGraph } from '@/lib/routing';

const graph = seedData as CampusGraph;

async function expectAccessible(container: HTMLElement) {
  const results = await axe(container);
  expect(results.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.length }))).toEqual([]);
}

describe('Accessibility checks', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('has no axe violations in the home navigator and report flow', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(findAccessibleRoute(graph, 'main-gate', 'library', 'wheelchair')), { status: 200 })));
    const { container } = render(<main><NavigatorPanel initialSnapshot={{
      graph, demoMode: true, verifiedObstacles: [], statusStrip: { activeVerifiedObstacles: 0, pendingReports: 0 },
    }} /></main>);
    await screen.findByText('Accessible Distance');
    await expectAccessible(container);
  });

  it('has no axe violations in the standalone report form', async () => {
    const { container } = render(<main><ReportForm edges={graph.edges} onSubmitted={() => undefined} /></main>);
    await expectAccessible(container);
  });

  it('has no axe violations in computed route directions', async () => {
    const route = findAccessibleRoute(graph, 'main-gate', 'library', 'wheelchair');
    const { container } = render(<main><RouteDirections route={route} error={null} loading={false} /></main>);
    await expectAccessible(container);
  });

  it('has no axe violations in the admin login view', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })));
    const { container } = render(<main><AdminPage /></main>);
    await screen.findByLabelText('Admin Secret (required)');
    await expectAccessible(container);
  });
});
