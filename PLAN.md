# Accessible Campus Navigator — Architecture & Implementation Plan

## 1. Problem & Goal
Students and staff with mobility or vision needs cannot tell which campus paths, ramps, and lifts are usable today. Obstacles (broken lifts, blocked ramps, construction) are reported informally and navigation tools do not reflect them.

**Solution:** Users report obstacles -> Campus facilities admins verify them -> The routing engine reroutes each user around **verified** obstacles according to their accessibility profile, explaining every avoided path and showing the detour impact.

---

## 2. Architecture (Strict Layering)

```
src/app/            -> UI pages & thin API route handlers (no business logic)
src/services/       -> Business logic (routing, reporting, admin auth & verification)
src/validators/     -> Zod schemas (strict input validation, unknown field rejection)
src/repositories/   -> Storage interface + Upstash Redis (REST) + In-memory fallback
src/lib/routing/    -> Pure Dijkstra + binary-heap PQ + accessibility profiles + graph cache
src/config/         -> Centralized constants, thresholds, limits, profile weights
src/data/           -> Seeded campus graph JSON (~28-32 nodes)
```

### Dependency Rules
- `src/lib/routing` has **zero** imports from `repositories`, `services`, `app`, or Node/Web request APIs. Pure TypeScript functions only.
- `src/app/api/*` route handlers only parse/limit request body, call `validators`, delegate to `services`, and format HTTP responses.
- `src/app/*` UI components only render state and call API routes; no routing math or business rules in components.
- `src/repositories` hides storage behind `CampusRepository` so tests use `InMemoryCampusRepository` via dependency injection with zero network calls.
- Serverless-safe: adjacency list cache is keyed by `graphVersion`; if cold or stale, it rebuilds deterministically from repository state. Nothing depends on a warm cache.

---

## 3. Data Model

### Campus Node (`CampusNode`)
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique slug (e.g. `main-gate`, `library-lift`, `library-ramp`) |
| `name` | `string` | Human-readable label (e.g. `"Library Lift"`) |
| `kind` | `'gate' \| 'building' \| 'lift' \| 'ramp' \| 'crossing'` | Node category |
| `x` | `number` | SVG map X coordinate (`0..1000`) |
| `y` | `number` | SVG map Y coordinate (`0..600`) |

### Campus Edge (`CampusEdge`)
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique edge ID |
| `from` | `string` | Source node ID |
| `to` | `string` | Target node ID |
| `label` | `string` | Path segment name (e.g. `"Library Main Lift"`) |
| `distance_m` | `number` | Physical length in meters (`> 0`) |
| `step_free` | `boolean` | `false` if stairs/curb without ramp |
| `has_lift` | `boolean` | `true` if segment relies on a lift |
| `slope_pct` | `number` | Grade percentage (`0..25`) |
| `width_m` | `number` | Clear path width in meters |
| `surface` | `'paved' \| 'tactile' \| 'cobble' \| 'gravel'` | Ground surface type |
| `lit` | `boolean` | Whether path has reliable lighting |
| `status` | `'open' \| 'blocked'` | Current operational status |

### Accessibility Profiles (`ProfileId`)
- `wheelchair`: Excludes `!step_free`, `slope_pct > 8`, `width_m < 1.2`, `surface === 'gravel'`, and `status === 'blocked'`. Penalizes `cobble` (1.5x) and moderate slopes `5..8%` (1.25x).
- `crutches`: Excludes `slope_pct > 12`, `surface === 'gravel'`, `status === 'blocked'`. Penalizes stairs (`!step_free`, 2.5x), `cobble` (1.4x), and `slope_pct > 6` (1.3x).
- `stroller`: Excludes `!step_free`, `width_m < 1.0`, `slope_pct > 10`, `status === 'blocked'`. Penalizes `gravel` (1.8x) and `cobble` (1.4x).
- `low-vision`: Excludes `status === 'blocked'`. Heavily penalizes `!lit` (2.2x), non-tactile crossings / `gravel` (1.6x), and `cobble` (1.3x).
- `default`: Excludes `status === 'blocked'` only; uses `distance_m` directly.

### Obstacle Report (`ObstacleReport`)
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | UUID |
| `edgeId` | `string` | Affected edge ID |
| `nodeId` | `string` | Nearest/associated node ID |
| `title` | `string` | Short summary (e.g. `"Library lift out of service"`) |
| `description` | `string` | Details (max 500 chars) |
| `category` | `'lift_outage' \| 'blocked_ramp' \| 'construction' \| 'surface_hazard' \| 'lighting'` | Obstacle type |
| `status` | `'pending' \| 'verified' \| 'rejected'` | Moderation state |
| `dedupeKey` | `string` | Normalized `edgeId + category + normalizedTitle` for deduplication |
| `reportCount` | `number` | Incremented when near-identical pending/verified report is deduplicated |
| `createdAt` | `string` | ISO timestamp |
| `reviewedAt` | `string \| null` | ISO timestamp when verified/rejected |

### Route Output (`RouteResponse`)
- `reachable`: `boolean`
- `path`: `string[]` (ordered node IDs)
- `totalDistanceM`: `number`
- `baselineDistanceM`: `number | null` (unrestricted `default` distance on open/unblocked baseline, for detour impact)
- `detourExtraM`: `number | null` (`totalDistanceM - baselineDistanceM`)
- `detourPct`: `number | null`
- `steps`: `RouteStep[]` (step-by-step text directions with edge attributes)
- `avoidedReasons`: `AvoidedReason[]` (e.g. `"Avoided Library lift: out of service"`, `"Penalised Cobble Quad: uneven surface"`)
- `blockingSummary`: `string | null` (clear explanation when `reachable === false`)

---

## 4. Planned File Tree

```text
accessible-campus-navigator/
├── .env.example
├── .gitignore
├── AUDIT.md
├── PLAN.md
├── README.md
├── SECURITY.md
├── next.config.ts
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── scripts/
│   └── benchmark.ts
├── src/
│   ├── app/
│   │   ├── admin/
│   │   │   └── page.tsx
│   │   ├── api/
│   │   │   ├── admin/
│   │   │   │   ├── login/route.ts
│   │   │   │   ├── logout/route.ts
│   │   │   │   └── reports/
│   │   │   │       ├── route.ts
│   │   │   │       └── [id]/route.ts
│   │   │   ├── graph/route.ts
│   │   │   ├── health/route.ts
│   │   │   ├── reports/route.ts
│   │   │   └── route/route.ts
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── CampusMap.tsx
│   │   ├── DemoBanner.tsx
│   │   ├── NavigatorPanel.tsx
│   │   ├── ReportForm.tsx
│   │   └── RouteDirections.tsx
│   ├── config/
│   │   └── constants.ts
│   ├── data/
│   │   └── campus-seed.json
│   ├── lib/
│   │   └── routing/
│   │       ├── dijkstra.ts
│   │       ├── graph.ts
│   │       ├── heap.ts
│   │       ├── index.ts
│   │       ├── profiles.ts
│   │       └── types.ts
│   ├── repositories/
│   │   ├── campusRepository.ts
│   │   ├── index.ts
│   │   ├── inMemoryRepository.ts
│   │   └── upstashRepository.ts
│   ├── services/
│   │   ├── adminService.ts
│   │   ├── reportService.ts
│   │   └── routingService.ts
│   └── validators/
│       └── schemas.ts
└── tests/
    ├── admin.test.ts
    ├── reports.test.ts
    ├── routing.test.ts
    ├── security.test.ts
    └── storage.test.ts
```

---

## 5. Test Plan (Vitest)
All tests use dependency injection with `InMemoryCampusRepository` (zero network).
1. **Routing Engine (`tests/routing.test.ts`)**:
   - Shortest path on open graph
   - `start === end` returns 0m, 1-node path, no crash
   - Unknown `start` or `end` node rejected cleanly
   - No path exists (disconnected component) returns `reachable: false` with clear explanation
   - Blocked edge (`status: 'blocked'`) never appears in any route
   - All routes blocked returns `reachable: false` and lists blocking obstacles
   - Each profile (`wheelchair`, `crutches`, `stroller`, `low-vision`, `default`) produces a distinct valid route where data allows
   - Detour impact calculation (`detourExtraM`, `detourPct`)
   - Graph cache rebuilds when `graphVersion` increments; cold cache produces identical result
2. **Reporting & Admin Workflow (`tests/reports.test.ts`, `tests/admin.test.ts`)**:
   - Submit report -> appears as `pending`
   - Deduplication of near-identical reports increments `reportCount` instead of duplicating
   - Verify transition -> sets report `verified`, blocks affected edge, increments `graphVersion`, reroutes wheelchair user via ramp with reason
   - Reject transition -> sets report `rejected`, leaves edge `open`
   - Invalid state transition (e.g. verifying already-rejected report) rejected cleanly
   - Hotspot aggregation identifies edges/nodes with repeated reports
3. **Validation & Security (`tests/security.test.ts`)**:
   - Malformed input, invalid profile/node IDs, unknown extra fields rejected by Zod `.strict()`
   - Oversized request body rejected (413 / validation error)
   - Rate limiter blocks excessive report submissions
   - Unauthorized admin call (no cookie) returns 401
   - Invalid, expired, or tampered HMAC session cookie returns 401
   - Admin login throttling blocks repeated failed attempts
   - Constant-time secret verification
4. **Storage Resilience (`tests/storage.test.ts`)**:
   - Corrupted storage JSON data handled safely without crashing (falls back or throws typed storage error)
5. **Benchmark (`scripts/benchmark.ts`)**:
   - Synthetic 1,000-node and 10,000-node campus graphs; measure and report real execution times.
