# Accessible Campus Navigator

**Hackathon Track:** Campus & Industries | Build Smarter Ecosystems  
**Vertical:** Campus

## Problem
Students and staff with mobility or vision needs cannot tell which campus paths, ramps, and lifts are usable today. Obstacles such as out-of-service lifts, blocked ramps, and temporary construction are reported informally, and standard navigation tools continue routing users into impassable barriers.

## Solution
**Accessible Campus Navigator** provides a closed-loop workflow:
1. **Users report obstacles** (e.g., *"Library lift out of service"*) via an accessible web form.
2. **Campus facilities admins verify** reports in a protected admin dashboard, which immediately marks the affected path segment as blocked.
3. **The routing engine reroutes** every user around **verified** obstacles according to their accessibility profile (`wheelchair`, `crutches`, `stroller`, `low-vision`, or `default`), displaying step-by-step text directions, an SVG campus map, **detour impact** (extra distance vs. standard route), and **why** each obstacle or steep/narrow segment was avoided.
4. **Admin Hotspots** aggregate repeated reports on the same path or facility so facilities teams can prioritize chronic issues.

## Approach & Architecture
Strict layered TypeScript architecture:
- `src/lib/routing/` — Pure Dijkstra shortest-path algorithm using a binary min-heap priority queue (skipping stale entries, $O((V + E) \log V)$), version-keyed adjacency list cache (safe on cold serverless starts), and profile evaluation rules.
- `src/validators/` — Strict Zod schemas (`.strict()` rejects unknown fields) and 16 KB request body size cap.
- `src/repositories/` — `CampusRepository` interface with `BlobCampusRepository` (Vercel Blob) and `InMemoryCampusRepository` fallback.
- `src/services/` — Business logic for routing, report deduplication/rate limiting/hotspots, and constant-time admin authentication + verification transitions.
- `src/app/` — Next.js App Router UI and thin API route handlers.
- `src/config/` — Centralized constants, thresholds, penalties, and security limits.

## Tech Stack & Dependency Justification
| Dependency | Purpose & Justification |
| :--- | :--- |
| `next` | Full-stack React framework (App Router + serverless API route handlers) for Vercel deployment. |
| `react`, `react-dom` | UI rendering required by Next.js. |
| `zod` | Strict runtime schema validation for all API inputs, rejecting malformed or unknown fields. |
| `@vercel/blob` | Object storage for persisting the campus graph, obstacle reports, reroute stats, and rate-limit buckets on Vercel without running a database or Redis instance. |
| `vitest` (dev) | Fast TypeScript unit and integration test runner with zero-network dependency injection. |
| `tsx` (dev) | Runs the TypeScript routing benchmark script (`scripts/benchmark.ts`). |
| `typescript`, `eslint`, `eslint-config-next` (dev) | Strict type checking (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and linting. |

## Assumptions & Scope
- **Graph maintenance:** The campus graph (`src/data/campus-seed.json`, 28 nodes and 88 directed edges) is maintained by campus facilities/IT as a committed JSON seed.
- **Verification:** Only admin-verified reports block paths in routing; pending reports never alter routes.
- **Out of scope:** Turn-by-turn GPS/indoor positioning, multi-floor indoor blueprints, per-user accounts, and automated sensor telemetry.

## Real-World Value
- Prevents wasted trips and safety hazards for wheelchair, crutch, stroller, and low-vision campus travelers.
- Quantifies the real mobility cost of broken infrastructure via **Detour Impact**.
- Gives facilities teams data-backed **Hotspots** to fix recurring failures.

## Running Locally
```bash
npm install
cp .env.example .env.local
# Edit .env.local to set ADMIN_SECRET (required for /admin login)
npm run dev
```
Open `http://localhost:3000` for the navigator and `http://localhost:3000/admin` for the admin dashboard.

### Demo Mode (No Vercel Blob Token)
If `BLOB_READ_WRITE_TOKEN` is omitted, the app automatically falls back to `InMemoryCampusRepository` and displays a visible **"Demo mode: Vercel Blob storage is not configured — data resets when the server restarts."** banner.

## Environment Variables
See [.env.example](file:///c:/Users/admin/Desktop/accessible-campus-navigator/.env.example):
- `ADMIN_SECRET` — Shared facilities admin secret for `/admin` login.
- `SESSION_SECRET` — Optional separate HMAC signing key for admin session cookies (if unset, derived via HMAC from `ADMIN_SECRET`).
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob read/write token. Injected automatically on Vercel once a Blob store is created; pull it locally with `vercel env pull .env.local`.

## Known Limitations
See [SECURITY.md](file:///c:/Users/admin/Desktop/accessible-campus-navigator/SECURITY.md) for security and deployment limitations.
