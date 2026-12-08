import { z } from 'zod';
import {
  PROFILE_IDS,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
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

const freeText = (minimum: number, maximum: number, label: string) =>
  z.string()
    .transform((value) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '').trim())
    .pipe(z.string().min(minimum, `${label} must be at least ${minimum} characters`).max(maximum, `${label} must be ${maximum} characters or fewer`));

export const createReportSchema = z
  .object({
    edgeId: z.string().trim().min(1, 'Path segment is required').max(64),
    title: freeText(3, 120, 'Title'),
    description: freeText(5, 500, 'Description'),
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

export const adminReportListQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.coerce.number().int().min(0).default(0),
}).strict();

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

/** Indicates that a JSON API received a different request media type. */
export class UnsupportedMediaTypeError extends Error {
  constructor() {
    super('Content-Type must be application/json');
    this.name = 'UnsupportedMediaTypeError';
  }
}

/**
 * Reads and parses a JSON request body while enforcing a strict byte-size cap.
 */
export async function readJsonWithLimit(
  request: Request,
  maxBytes: number = SECURITY_CONFIG.maxRequestBodyBytes,
): Promise<unknown> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (!mediaType || (mediaType !== 'application/json' && !mediaType.endsWith('+json'))) {
    throw new UnsupportedMediaTypeError();
  }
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
