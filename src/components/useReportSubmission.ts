'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ReportCategory } from '@/config/constants';

interface ReportSubmissionOptions {
  edgeId: string;
  category: ReportCategory;
  onSubmitted: () => void;
}

/** Owns report text state, client validation, submission, and accessible feedback. */
export function useReportSubmission({ edgeId, category, onSubmitted }: ReportSubmissionOptions) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback?.type === 'error') feedbackRef.current?.focus();
  }, [feedback]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const titleInput = event.currentTarget.elements.namedItem('title');
    const descriptionInput = event.currentTarget.elements.namedItem('description');
    const nextErrors: { title?: string; description?: string } = {};
    if (titleInput instanceof HTMLInputElement && !titleInput.validity.valid) {
      nextErrors.title = 'Enter a summary between 3 and 120 characters.';
    }
    if (descriptionInput instanceof HTMLTextAreaElement && !descriptionInput.validity.valid) {
      nextErrors.description = 'Enter details between 5 and 500 characters.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({ type: 'error', message: 'Please correct the highlighted fields.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edgeId, category, title, description }),
      });
      const data = (await response.json()) as { error?: string; deduplicated?: boolean };
      if (!response.ok) {
        setFeedback({ type: 'error', message: data.error ?? 'Could not submit obstacle report.' });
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
      setFeedback({ type: 'error', message: 'Network error while submitting report.' });
    } finally {
      setSubmitting(false);
    }
  }

  return { title, setTitle, description, setDescription, submitting, feedback, fieldErrors, feedbackRef, handleSubmit };
}
