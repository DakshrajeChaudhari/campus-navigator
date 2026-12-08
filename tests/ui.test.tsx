// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import seedData from '@/data/campus-seed.json';
import { findAccessibleRoute, type CampusGraph } from '@/lib/routing';
import type { ProfileId } from '@/config/constants';
import { NavigatorPanel } from '@/components/NavigatorPanel';

const graph = seedData as CampusGraph;

describe('Navigator & Report Form UI (jsdom)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/route' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as {
            startId: string;
            endId: string;
            profile: ProfileId;
          };
          const result = findAccessibleRoute(
            graph,
            body.startId,
            body.endId,
            body.profile,
          );
          return new Response(JSON.stringify(result), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ graph, demoMode: true, verifiedObstacles: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('updates Start Location, Destination, and Accessibility Profile dropdowns and refreshes the displayed route', async () => {
    const user = userEvent.setup();
    render(
      <NavigatorPanel
        initialSnapshot={{
          graph,
          demoMode: true,
          verifiedObstacles: [],
          statusStrip: { activeVerifiedObstacles: 0, pendingReports: 0 },
        }}
      />,
    );

    // Wait for initial route (main-gate -> library, wheelchair = 265 m)
    await waitFor(() => {
      expect(screen.getByText('265 m')).toBeTruthy();
    });
    expect(document.querySelector('.steps-list')?.textContent).toContain('Library Lift');

    const startSelect = screen.getByLabelText(
      /Start Location/,
    ) as HTMLSelectElement;
    const endSelect = screen.getByLabelText(/Destination/) as HTMLSelectElement;
    const profileSelect = screen.getByLabelText(
      /Accessibility Profile/,
    ) as HTMLSelectElement;

    // 1. Change Start Location to east-gate
    await user.selectOptions(startSelect, 'east-gate');
    expect(startSelect.value).toBe('east-gate');
    await waitFor(() => {
      expect(screen.getAllByText('225 m').length).toBeGreaterThan(0);
    });

    // 2. Change Destination to science-hall
    await user.selectOptions(endSelect, 'science-hall');
    expect(endSelect.value).toBe('science-hall');
    await waitFor(() => {
      expect(screen.getAllByText('165 m').length).toBeGreaterThan(0);
    });

    // 3. Switch back to main-gate -> library and test profile switch wheelchair -> default
    await user.selectOptions(startSelect, 'main-gate');
    await user.selectOptions(endSelect, 'library');
    await waitFor(() => {
      expect(screen.getAllByText('265 m').length).toBeGreaterThan(0);
    });

    await user.selectOptions(profileSelect, 'default');
    expect(profileSelect.value).toBe('default');
    await waitFor(() => {
      expect(screen.getAllByText('260 m').length).toBeGreaterThan(0);
    });
    expect(document.querySelector('.steps-list')?.textContent).toContain('Library Front Steps');
  });

  it('allows changing Path Segment and Obstacle Category dropdowns in the Report Form', async () => {
    const user = userEvent.setup();
    render(
      <NavigatorPanel
        initialSnapshot={{
          graph,
          demoMode: true,
          verifiedObstacles: [],
          statusStrip: { activeVerifiedObstacles: 0, pendingReports: 0 },
        }}
      />,
    );

    const edgeSelect = screen.getByLabelText(
      /Path Segment \/ Facility/,
    ) as HTMLSelectElement;
    const categorySelect = screen.getByLabelText(
      /Obstacle Category/,
    ) as HTMLSelectElement;

    await user.selectOptions(edgeSelect, 'e-main-central');
    expect(edgeSelect.value).toBe('e-main-central');

    await user.selectOptions(categorySelect, 'blocked_ramp');
    expect(categorySelect.value).toBe('blocked_ramp');
  });
});
