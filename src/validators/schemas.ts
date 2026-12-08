import { z } from 'zod';
import {
  PROFILE_IDS,
  REPORT_CATEGORIES,
  SECURITY_CONFIG,
} from '@/config/constants';

export const routeQuerySchema = z
  .object({
    startId: z.string().trim().min(1, 'Start location is required').max(64),
    endId: z.string().trim().min(1, 'Destination is required').max(64),
    profile: z.enum(PROFILE_IDS),
  })
  .strict();

export type RouteQueryInput = z.infer<typeof routeQuerySchema>;

export const createReportSchema = z
  .object({
    edgeId: z.string().trim().min(1, 'Path segment is required').max(64),
    title: z
      .string()
      .trim()
      .min(3, 'Title must be at least 3 characters')
      .max(120, 'Title must be 120 characters or fewer'),
    description: z
      .string()
      .trim()
      .min(5, 'Description must be at least 5 characters')
      .max(500, 'Description must be 500 characters or fewer'),
    category: z.enum(REPORT_CATEGORIES),
  })
  .strict();

export type CreateReportInput = z.infer<typeof createReportSchema>;

export const adminLoginSchema = z
  .object({
    secret: z.string().min(1, 'Admin secret is required').max(256),
  })
  .strict();

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

export const adminReviewSchema = z
  .object({
    action: z.enum(['verify', 'reject', 'resolve']),
  })
  .strict();

export type AdminReviewInput = z.infer<typeof adminReviewSchema>;

export class PayloadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Request body exceeds ${maxBytes} byte limit`);
    this.name = 'PayloadTooLargeError';
  }
}

export class MalformedJsonError extends Error {
  constructor() {
    super('Malformed JSON request body');
    this.name = 'MalformedJsonError';
  }
}

/**
 * Reads and parses a JSON request body while enforcing a strict byte-size cap.
 */
export async function readJsonWithLimit(
  request: Request,
  maxBytes: number = SECURITY_CONFIG.maxRequestBodyBytes,
): Promise<unknown> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new PayloadTooLargeError(maxBytes);
    }
  }

  const rawText = await request.text();
  const actualBytes = new TextEncoder().encode(rawText).byteLength;
  if (actualBytes > maxBytes) {
    throw new PayloadTooLargeError(maxBytes);
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new MalformedJsonError();
  }
}
