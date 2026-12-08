# Accessible Campus Navigator

Students and staff cannot see which campus paths, lifts, and ramps are usable today.
This app lets travelers report obstacles and facilities staff verify them.
Accessible routes then avoid verified obstacles and explain the detour.

## 30-second demo

1. Open `/` and leave **Main Gate → Main Library** with the **Wheelchair** profile selected.
2. In **Report an Obstacle**, choose **Library Lift**, enter a short summary and details, then click **Submit Obstacle Report**.
3. Open `/admin`, enter `<ADMIN_SECRET>` and click **Sign In**. Find the pending report and click **Verify & Block Path**.
4. Return to `/`, click **Find Accessible Route**, and inspect the Library Ramp route, comparison cards, and avoided-obstacle reason.

For a local demo, set `ADMIN_SECRET` in your local environment and omit the Supabase settings. The visible demo-mode notice explains that reports are stored in memory and reset when the server restarts. Never use a real secret in a screenshot or demo recording.

## Architecture

```mermaid
flowchart LR
  T[Traveler] -->|Report obstacle| V[Zod validation]
  V --> S[Report service]
  S --> R[CampusRepository]
  A[Facilities admin] -->|Verify or reject| AS[Admin review service]
  AS --> R
  R -->|Verified obstacles| RS[Routing service]
  RS --> D[Profile-aware Dijkstra]
  D -->|Route, detour, reasons| UI[Map and text directions]
```

Request validation lives in `src/validators`; persistence is behind `src/repositories`; report and admin rules live in `src/services`; pathfinding is in `src/lib/routing`; Next.js pages and thin API handlers are in `src/app`.

## Quick links

- [Test and coverage evidence](AUDIT.md)
- [Security controls and known risks](SECURITY.md)
- [Accessibility notes](#accessibility-notes)
- [Verification commands](#verification)
- [Short demo script](DEMO.md)
- [Supabase schema](supabase/schema.sql)
- [Environment variable names](.env.example)

## Setup

Use Node.js 22 and npm.

```sh
npm ci
```

Copy `.env.example` to `.env.local`, set a strong `ADMIN_SECRET`, and set a separate `SESSION_SECRET` for production. Supabase is optional for local demo mode. Start the app with `npm run dev`, then open `http://localhost:3000` and `http://localhost:3000/admin`.

For persistent storage, create the Supabase project tables by running [supabase/schema.sql](supabase/schema.sql) in the Supabase SQL Editor. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` only in the server/deployment environment. The service-role key must never use a `NEXT_PUBLIC_` prefix.

## Environment variables

| Variable | Use |
| --- | --- |
| `ADMIN_SECRET` | Shared facilities admin login secret; at least 16 characters in production. |
| `SESSION_SECRET` | Separate HMAC signing key; required in production. |
| `SUPABASE_URL` | Supabase project URL; omit with the service key to use demo mode. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key. |

## Verification

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | TypeScript validation |
| `npm run lint` | ESLint checks |
| `npm test` | Vitest suite |
| `npm run test:coverage` | Coverage report; 90% line and branch thresholds per target directory |
| `npm run verify` | Typecheck, lint, tests, and production build |
| `npm run benchmark` | Synthetic routing benchmark |
| `npm run accessibility:contrast` | Check configured light/dark color pairs |

The current tested counts and measured coverage are recorded in [AUDIT.md](AUDIT.md). Benchmark timings vary by machine and are not production latency guarantees.

## API reference

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Safe health status and timestamp |
| `GET /api/graph` | Public | Campus graph, verified obstacles, and status strip |
| `POST /api/route` | Public JSON | Accessible route plus unrestricted comparison |
| `POST /api/reports` | Public JSON | Submit a pending obstacle report |
| `POST /api/admin/login` | Public JSON, throttled | Create an admin session |
| `POST /api/admin/logout` | Public, CSRF-checked | Revoke the current session and clear its cookie |
| `GET /api/admin/reports` | Admin session | Filtered, paginated reports and hotspots |
| `PATCH /api/admin/reports/:id` | Admin session | Verify, reject, or resolve a report |

JSON endpoints require `Content-Type: application/json` (or a `+json` media type), limit request bodies to 16 KiB, and validate inputs on the server.

## Security notes

Admin routes verify the signed session server-side. Login is throttled by client IP and a shared failed-attempt ceiling. State-changing browser requests reject cross-site origin metadata. Admin report transitions use an expected-status update so simultaneous verify/reject requests cannot both win. See [SECURITY.md](SECURITY.md) for the STRIDE summary and remaining risks.

## Accessibility notes

Forms have visible labels and associated error messages; route and submission updates are announced; directions and blocked segments have text equivalents; focus indicators, dark mode, forced colors, and reduced motion are supported. Axe tests cover home, report, route directions, and admin login. Manual screen-reader, keyboard-only, 200% zoom, and 320px checks are **NOT VERIFIED**; see [AUDIT.md](AUDIT.md).

## Assumptions and limitations

Campus facilities maintain the directed seed graph in `src/data/campus-seed.json`. A report only affects routing after an admin verifies it. Route times use the profile speeds in `src/config/constants.ts`; they are estimates, not travel-time guarantees. Demo storage is in-memory. Rate-limit state uses repository storage and is best-effort under concurrent traffic; determined spam can still fill the pending queue. The app does not provide indoor positioning, floor plans, personal accounts, or sensor-based updates.
