# Security Policy & Known Limitations

## Implemented Controls
1. **Strict Input Validation (`src/validators/schemas.ts`)**:
   - All API route handlers parse JSON with a 16 KB body size limit (`readJsonWithLimit`) and validate with Zod `.strict()` schemas, rejecting unknown fields, invalid node/edge/profile values, and out-of-range strings.
2. **Admin Authentication (`src/services/adminService.ts`, `src/app/api/admin/*`)**:
   - Admin secret is read from `process.env.ADMIN_SECRET` and compared in constant time via SHA-256 + `crypto.timingSafeEqual`.
   - Sessions are stored in an `httpOnly`, `SameSite=Strict`, `Secure` (in production) cookie signed with HMAC-SHA256 (`exp.nonce.sig`) with a 1-hour TTL.
   - All `/api/admin/*` routes verify the session cookie server-side.
   - Login attempts are throttled (5 attempts per 300s window per client IP).
3. **Report Rate Limiting & Deduplication (`src/services/reportService.ts`)**:
   - Report submissions are rate-limited (10 reports per 60s window per client IP) using Vercel Blob when configured, or best-effort in-memory buckets in demo mode.
   - Near-identical pending/verified reports are deduplicated via normalized `dedupeKey`, incrementing `reportCount` instead of creating duplicate entries.
4. **XSS Prevention & Security Headers (`next.config.ts`)**:
   - All user-submitted text is escaped by React JSX rendering (no `dangerouslySetInnerHTML`).
   - `next.config.ts` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and a strict `Content-Security-Policy` (`frame-ancestors 'none'`).

## Honest Known Limitations
- **Single Shared Admin Secret:** There are no per-user admin accounts or audit attribution per individual staff member; all admins share `ADMIN_SECRET`.
- **No HTTPS Locally:** Local development runs over HTTP (`localhost`), so the `Secure` cookie flag is enabled only when `NODE_ENV === 'production'`.
- **Best-Effort Rate Limiting:** Rate-limit buckets and report writes are read-modify-write operations on blob documents, so they are not atomic under high concurrency (a burst can under-count). Rate limits are in-memory per serverless instance and reset on cold starts/restarts in demo mode. Client IP relies on `x-forwarded-for` / `x-real-ip` headers.
- **Public Blob URLs:** Blob objects are stored with `access: 'public'` (Vercel requires this for direct reads) but each document uses an unguessable timestamp + UUID pathname and is only ever listed server-side, so URLs are not exposed to clients. Stored report text is not encrypted at rest beyond Vercel's storage defaults.
- **No CAPTCHA / Bot Challenge:** Public obstacle reporting relies on rate limiting and deduplication rather than a CAPTCHA, so determined automated spam could still fill the pending queue.
- **No Per-User Accounts:** Travelers do not log in; profiles are selected client-side per query.
