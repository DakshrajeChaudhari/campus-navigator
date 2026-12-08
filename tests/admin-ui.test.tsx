// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ObstacleReport } from '@/repositories';
import type { HotspotEntry } from '@/services/reportService';
import AdminPage from '@/app/admin/page';

function report(id: string, status: ObstacleReport['status']): ObstacleReport {
  return {
    id, edgeId: `edge-${id}`, edgeLabel: `Path ${id}`, nodeId: 'main-gate',
    title: `Issue ${id}`, description: 'A visible barrier on the route.', category: 'construction',
    status, dedupeKey: id, reportCount: 1, createdAt: '2026-01-01', updatedAt: '2026-01-01',
    reviewedAt: status === 'pending' ? null : '2026-01-02', resolvedAt: null,
  };
}

const hotspot: HotspotEntry = {
  edgeId: 'edge-pending-one', edgeLabel: 'Path pending-one', nodeId: 'main-gate',
  totalReports: 3, verifiedCount: 1, pendingCount: 2, latestTitle: 'Recurring issue', latestAt: '2026-01-02',
};

describe('Admin dashboard UI', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('shows login failures accessibly', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/admin/reports')) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
      if (init?.method === 'POST') return new Response(JSON.stringify({ error: 'Invalid admin credentials' }), { status: 401 });
      return new Response('{}');
    }));
    render(<main><AdminPage /></main>);
    const input = await screen.findByLabelText('Admin Secret (required)');
    await user.type(input, 'wrong secret');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid admin credentials');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('loads hotspots and supports verify, reject, and resolve actions', async () => {
    const user = userEvent.setup();
    const reports = [report('pending-one', 'pending'), report('pending-two', 'pending'), report('verified-one', 'verified')];
    const actions: string[] = [];
    let loggedIn = false;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        loggedIn = true;
        return new Response(JSON.stringify({ authenticated: true }), { status: 200 });
      }
      if (url.includes('/api/admin/reports') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { action: string };
        const id = url.split('/').at(-1) ?? '';
        actions.push(body.action);
        const current = reports.find((item) => item.id === id);
        if (current) current.status = body.action === 'verify' ? 'verified' : body.action === 'reject' ? 'rejected' : 'resolved';
        return new Response(JSON.stringify({ report: current }), { status: 200 });
      }
      if (url.includes('/api/admin/reports')) return loggedIn
        ? new Response(JSON.stringify({ reports, hotspots: [hotspot], demoMode: true, nextCursor: null }))
        : new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
      return new Response('{}');
    }));
    render(<main><AdminPage /></main>);
    const secret = await screen.findByLabelText('Admin Secret (required)');
    await user.type(secret, 'long-enough-secret');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Recurring issue')).toBeTruthy();
    const verifyButtons = screen.getAllByRole('button', { name: 'Verify & Block Path' });
    const firstVerifyButton = verifyButtons[0];
    if (!firstVerifyButton) throw new Error('Pending report verify action is missing');
    await user.click(firstVerifyButton);
    await waitFor(() => expect(actions).toContain('verify'));
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(actions).toContain('reject'));
    const verifiedRow = screen.getByRole('row', { name: /Issue verified-one/ });
    await user.click(within(verifiedRow).getByRole('button', { name: 'Mark as fixed' }));
    await waitFor(() => expect(actions).toContain('resolve'));
    expect(actions).toEqual(['verify', 'reject', 'resolve']);
  });
});
