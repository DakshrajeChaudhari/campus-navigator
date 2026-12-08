# Security notes and threat model

This document describes the checked-in implementation. Production behavior still depends on trusted Vercel/proxy headers, environment configuration, and Supabase availability. No live database or deployment was tested in this review.

## Implemented controls

- JSON write endpoints require `application/json` or a `+json` media type, cap the body at 16 KiB, reject malformed JSON, and validate fields using strict Zod schemas. Free text has length bounds and control characters are stripped.
- Admin secrets are compared using SHA-256 plus `crypto.timingSafeEqual`. Production login requires an `ADMIN_SECRET` of at least 16 characters and a separate `SESSION_SECRET`. Login throttles five attempts per client IP per five-minute window and stops after 40 failed attempts in the shared window.
- Admin sessions use a signed, one-hour `httpOnly`, `SameSite=Strict` cookie with `Secure` enabled in production. Logout adds the token to the repository revocation list until expiry. Every admin data/review route checks the session server-side; login is public and logout accepts a CSRF-checked request so it can revoke the presented session.
- Verify/reject/resolve updates use an expected-status compare-and-set in both repositories. A competing transition loses and returns a conflict. Graph persistence failures attempt to restore the previous report/graph state.
- State-changing browser requests reject mismatched `Origin` and `Sec-Fetch-Site: cross-site`. Requests without browser origin metadata are allowed for server-to-server callers.
- Client IP precedence is `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop. This assumes the hosting platform overwrites the first two headers; deployments behind another proxy must configure trusted headers correctly.
- CSP scripts use a per-request nonce in `middleware.ts`; development alone enables `unsafe-eval`. Inline styles are currently allowed. `next.config.ts` sets HSTS, COOP, CORP, frame denial, `nosniff`, referrer policy, and permissions policy.
- User strings render through React JSX; the source contains no `dangerouslySetInnerHTML`. Health responses contain only `ok`, storage state, and timestamp. Admin data is not public.
- Supabase tables have RLS enabled without public policies. The server uses the service-role key, which bypasses RLS; keep it server-only and rotate it if exposed.

## STRIDE summary

| Entry point | Threat | Status and evidence |
| --- | --- | --- |
| `POST /api/reports` | Spoofing | **Partly mitigated.** Reporting is intentionally public; IP limits depend on trusted proxy headers. There are no traveler accounts. |
| `POST /api/reports` | Tampering | **Mitigated.** JSON media type, 16 KiB limit, strict Zod shape, bounded/sanitized text, and known-edge validation. |
| `POST /api/reports` | Repudiation | **Open.** Reports record content and timestamps, not an authenticated submitter or durable audit identity. |
| `POST /api/reports` | Information disclosure | **Mitigated.** Public responses are report workflow data; storage exceptions are logged server-side and returned as generic errors. |
| `POST /api/reports` | Denial of service | **Partly mitigated.** Per-IP throttling and deduplication reduce spam. IP rotation and concurrent rate-counter updates can still allow pending-queue floods. Reports never block routes until an admin verifies them. |
| `POST /api/admin/login` | Spoofing / brute force | **Partly mitigated.** Strong production secrets, constant-time compare, per-IP and shared failed-attempt limits. A shared secret provides no individual staff identity. |
| `POST /api/admin/login` | Tampering / information disclosure | **Mitigated.** Strict JSON validation, generic authentication errors, HMAC-signed cookie, and no secret returned in the response. |
| Admin cookie / logout | Replay | **Partly mitigated.** Expiry is one hour and logout revokes the token. A stolen token can be replayed until expiry or revocation; revocation storage is repository-backed and has no separate audit trail. |
| Admin review endpoints | CSRF / tampering | **Mitigated.** Server session validation, same-site cookie, origin checks, Zod action validation, allowed state transitions, and compare-and-set status updates. |
| Admin review endpoints | Repudiation | **Open.** No per-admin identity or durable action audit log exists. |
| `POST /api/route`, `GET /api/graph` | Information disclosure | **Mitigated for sensitive data.** These public endpoints expose the intended campus graph and route data; they do not return secrets or admin reports beyond the public status/verified obstacle summary. |
| `POST /api/route` | Denial of service | **Partly mitigated.** Inputs and body size are bounded and the seed graph is small. There is no route-request rate limit. |

## Abuse cases

- **Flood reports to block every path:** Reports enter Pending and do not affect routing. Admin verification is required. Rate limits and deduplication slow spam, but determined submitters can still fill the queue or pressure reviewers.
- **Spam via multiple IPs:** Per-IP limits and normalized deduplication help; IP rotation and concurrent storage-counter updates remain limitations.
- **Simultaneous verify/reject:** Compare-and-set allows only one transition from Pending for the same report. Tests cover both in-memory and Supabase-style repository behavior. Live PostgREST concurrency was not verified.
- **Cookie replay:** Signed expiry and logout revocation reduce the window; a stolen token remains usable until revoked or expired.
- **CSRF and header spoofing:** Browser origin metadata is checked. IP throttling trusts platform headers as described above; proxy misconfiguration weakens that control.
- **Oversized, malformed, wrong-type JSON:** Shared parsing rejects bodies above 16 KiB, malformed JSON, and non-JSON content types with clear client errors.
- **Public endpoints leaking internals:** `/api/health` returns only safe status fields; server storage errors are logged and public messages are generic.

## Remaining limitations

- Rate limits use repository read-modify-write state, so high concurrency can under-count. Demo memory state resets on restart; Supabase rate-limit counters are not transactional.
- No CAPTCHA, per-user traveler accounts, individual admin identities, or durable review audit log.
- Route requests are not throttled. Public graph and route data are intentional, but burst traffic can consume compute.
- Manual penetration testing, real screen-reader use, live Supabase behavior, Vercel header trust, and production secret configuration are **NOT VERIFIED**.
