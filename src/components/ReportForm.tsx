'use client';

import { useState } from 'react';
import { REPORT_CATEGORIES, type ReportCategory } from '@/config/constants';
import type { CampusEdge } from '@/lib/routing';
import { useReportSubmission } from './useReportSubmission';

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

/** Collects and submits a campus obstacle report with accessible feedback. */
export function ReportForm({ edges, onSubmitted }: ReportFormProps) {
  const uniqueEdges = edges.filter((e) => !e.id.endsWith('-rev'));
  const [edgeId, setEdgeId] = useState<string>(
    uniqueEdges.find((e) => e.id === 'e-lib-plaza-lift')?.id ??
      uniqueEdges[0]?.id ??
      '',
  );
  const [category, setCategory] = useState<ReportCategory>('lift_outage');
  const { title, setTitle, description, setDescription, submitting, feedback, fieldErrors, feedbackRef, handleSubmit } =
    useReportSubmission({ edgeId, category, onSubmitted });

  return (
    <section className="card" aria-labelledby="report-heading">
      <h2 id="report-heading">Report an Obstacle</h2>
      <p className="muted">
        Reports enter a pending queue and take effect once verified by campus
        facilities.
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="report-edge">Path Segment / Facility (required)</label>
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
          <label htmlFor="report-category">Obstacle Category (required)</label>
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
          <label htmlFor="report-title">Short Summary (required)</label>
          <input
            id="report-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Library lift out of service"
            minLength={3}
            maxLength={120}
            required
            name="title"
            aria-invalid={fieldErrors.title ? true : undefined}
            aria-describedby={fieldErrors.title ? 'report-title-error' : undefined}
          />
          {fieldErrors.title && <span id="report-title-error" className="field-error">{fieldErrors.title}</span>}
        </div>

        <div className="field">
          <label htmlFor="report-description">Details (required)</label>
          <textarea
            id="report-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what is blocked and where"
            minLength={5}
            maxLength={500}
            required
            name="description"
            aria-invalid={fieldErrors.description ? true : undefined}
            aria-describedby={fieldErrors.description ? 'report-description-error' : undefined}
          />
          {fieldErrors.description && <span id="report-description-error" className="field-error">{fieldErrors.description}</span>}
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
            role={feedback.type === 'error' ? 'alert' : 'status'}
            aria-live={feedback.type === 'error' ? 'assertive' : 'polite'}
            aria-atomic="true"
            tabIndex={feedback.type === 'error' ? -1 : undefined}
            ref={feedback.type === 'error' ? feedbackRef : undefined}
          >
            {feedback.message}
          </div>
        )}
      </form>
    </section>
  );
}
