// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import seedData from '@/data/campus-seed.json';
import { ReportForm } from '@/components/ReportForm';
import type { CampusGraph } from '@/lib/routing';

const graph = seedData as CampusGraph;
const edges = graph.edges;

describe('Report form validation and submission', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('shows focused, associated errors and sends no invalid report', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<main><ReportForm edges={edges} onSubmitted={() => undefined} /></main>);
    await user.click(screen.getByRole('button', { name: 'Submit Obstacle Report' }));
    const alert = await screen.findByRole('alert');
    expect(document.activeElement).toBe(alert);
    expect(screen.getByLabelText('Short Summary (required)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Short Summary (required)').getAttribute('aria-describedby')).toBe('report-title-error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits a valid report and refreshes the snapshot', async () => {
    const user = userEvent.setup();
    const onSubmitted = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ deduplicated: false }), { status: 201 })));
    render(<main><ReportForm edges={edges} onSubmitted={onSubmitted} /></main>);
    await user.type(screen.getByLabelText('Short Summary (required)'), 'Lift unavailable');
    await user.type(screen.getByLabelText('Details (required)'), 'The lift is out of service today.');
    await user.click(screen.getByRole('button', { name: 'Submit Obstacle Report' }));
    expect((await screen.findByRole('status')).textContent).toContain('submitted as Pending');
    expect(onSubmitted).toHaveBeenCalledOnce();
  });

  it('announces rate-limit failures', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Too many obstacle reports submitted.' }), { status: 429 })));
    render(<main><ReportForm edges={edges} onSubmitted={() => undefined} /></main>);
    await user.type(screen.getByLabelText('Short Summary (required)'), 'Lift unavailable');
    await user.type(screen.getByLabelText('Details (required)'), 'The lift is out of service today.');
    await user.click(screen.getByRole('button', { name: 'Submit Obstacle Report' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Too many obstacle reports submitted.');
  });
});
