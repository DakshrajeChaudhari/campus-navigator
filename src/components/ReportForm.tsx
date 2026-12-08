'use client';

import { useState, type FormEvent } from 'react';
import { REPORT_CATEGORIES, type ReportCategory } from '@/config/constants';
import type { CampusEdge } from '@/lib/routing';

interface ReportFormProps {
  edges: readonly CampusEdge[];
  onSubmitted: () => void;
}

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  lift_outage: 'Lift / Elevator Outage',
  blocked_ramp: 'Blocked Ramp',
  construction: 'Construction / Scaffolding',
  surface_hazard: 'Surface Hazard',
  lighting: 'Lighting Outage',
};

export function ReportForm({ edges, onSubmitted }: ReportFormProps) {
  const uniqueEdges = edges.filter((e) => !e.id.endsWith('-rev'));
  const [edgeId, setEdgeId] = useState<string>(
    uniqueEdges.find((e) => e.id === 'e-lib-plaza-lift')?.id ??
      uniqueEdges[0]?.id ??
      '',
  );
  const [category, setCategory] = useState<ReportCategory>('lift_outage');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edgeId, category, title, description }),
      });

      const data = (await response.json()) as {
        error?: string;
        deduplicated?: boolean;
      };

      if (!response.ok) {
        setFeedback({
          type: 'error',
          message: data.error ?? 'Could not submit obstacle report.',
        });
        return;
      }

      setFeedback({
        type: 'success',
        message: data.deduplicated
          ? 'Report matched an existing obstacle and incremented its report count. Pending admin verification.'
          : 'Obstacle report submitted as Pending. An admin must verify it before routes update.',
      });
      setTitle('');
      setDescription('');
      onSubmitted();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while submitting report.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="report-heading">
      <h2 id="report-heading">Report an Obstacle</h2>
      <p className="muted">
        Reports enter a pending queue and take effect once verified by campus
        facilities.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="report-edge">Path Segment / Facility</label>
          <select
            id="report-edge"
            value={edgeId}
            onChange={(e) => setEdgeId(e.target.value)}
            required
          >
            {uniqueEdges.map((edge) => (
              <option key={edge.id} value={edge.id}>
                {edge.label} ({edge.from} to {edge.to})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="report-category">Obstacle Category</label>
          <select
            id="report-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
            required
          >
            {REPORT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="report-title">Short Summary</label>
          <input
            id="report-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Library lift out of service"
            minLength={3}
            maxLength={120}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="report-description">Details</label>
          <textarea
            id="report-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what is blocked and where"
            minLength={5}
            maxLength={500}
            required
          />
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting}
        >
          {submitting ? 'Submitting...' : 'Submit Obstacle Report'}
        </button>

        {feedback && (
          <div
            className={`alert ${
              feedback.type === 'error' ? 'alert-error' : 'alert-success'
            }`}
            role="status"
            aria-live="polite"
          >
            {feedback.message}
          </div>
        )}
      </form>
    </section>
  );
}
