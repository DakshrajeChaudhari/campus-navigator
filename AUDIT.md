# Engineering audit — Accessible Campus Navigator

Evidence below is limited to commands run during the current review. Paths are relative. No database commands or git CLI commands were run.

## Baseline checks

| Area | Evidence files | Command and observed output | Remaining limitation |
| --- | --- | --- | --- |
| TypeScript | [src](src) | `npm.cmd run typecheck` — `tsc --noEmit`, exit 0. | Static analysis only. |
| Lint | [src](src), [tests](tests) | `npm.cmd run lint` — `✔ No ESLint warnings or errors`; Next.js printed that `next lint` is deprecated. | CLI deprecation remains. |
| Baseline tests | [tests](tests) | `npm.cmd test` — 13 files, 68 tests passed. | This was the pre-fix baseline for this review. |
| Baseline coverage | [vitest.config.ts](vitest.config.ts) | `npm.cmd run test:coverage -- --coverage.reporter=text` — 68 tests passed. Directory branches: lib/routing 91.56%, services 88.70%, validators 88.88%, repositories 89.47%. | Services, validators, and repositories were below the requested threshold. |
| Production build | [src/app](src/app) | `npm.cmd run build` — compiled successfully; static pages generated 10/10; home 108 kB and admin 106 kB first-load JS. | Local build only; no Vercel deployment test. |
| Color contrast | [src/app/globals.css](src/app/globals.css) | `npm.cmd run accessibility:contrast` — exit 0; configured light and dark text/status/button pairs passed their configured WCAG contrast thresholds. | Automated checks cover configured pairs, not every rendered state or user-selected browser setting. |
| Final verification | [package.json](package.json), [tests](tests), [src/app](src/app) | `npm.cmd run verify` — TypeScript passed; lint reported no warnings/errors (Next.js deprecation notice); 14 test files / 93 tests passed; build compiled and generated 10/10 static pages. | Sandbox denied initial `.next` creation; rerun with workspace write permission passed. |
| Dependency audit | [package-lock.json](package-lock.json) | `npm.cmd audit --omit=dev` — failed because `registry.npmjs.org` could not resolve (`ENOTFOUND`). | **NOT VERIFIED:** vulnerability advisory status requires network access. |
| Routing benchmark | [scripts/benchmark.ts](scripts/benchmark.ts) | `npm.cmd run benchmark` — 1,000 nodes / 2,963 edges: reachable, path length 54, cold 12.01 ms, warm average 3.47 ms. 10,000 / 29,963: reachable, path length 504, cold 68.81 ms, warm average 31.77 ms. | Synthetic local timings, not hosted latency. |
| Workspace size | [workspace](.) | PowerShell recursive file-size check excluding `node_modules` and `.next` — **1.31 MB**. | Includes local `.git` data; does not inspect file contents. |
| Branch metadata | [workspace](.) | PowerShell read `.git/HEAD` and loose/packed branch refs — `HEAD metadata: ref: refs/heads/main`; `Branch refs found: main`. | No git command was run. The complete commit history was not checked. |

## Coverage after fixes

| Target directory | Lines | Branches | Evidence | Remaining limitation |
| --- | ---: | ---: | --- | --- |
| `src/lib` | 94.17% | 91.66% | `npm.cmd run test:coverage -- --coverage.reporter=text` | Seed-graph cases do not prove all real campus graphs. |
| `src/services` | 97.95% | 90.78% | Same command | Some rare storage rollback branches remain unexecuted. |
| `src/validators` | 100% | 100% | Same command | Coverage does not prove every possible hostile request. |
| `src/repositories` | 96.28% | 93.20% | Same command | Supabase calls were exercised with a fake client, not a live database. |
| Combined targets | 96.14% | 92.21% | Same command — 14 files, 93 tests passed. | Coverage measures executed branches, not production correctness. |

`vitest.config.ts` contains independent line and branch thresholds of 90% for each target directory.

## Audit findings and fixes

| Criterion | Current finding and severity | Fix or evidence | Remaining limitation |
| --- | --- | --- | --- |
| Code quality | **Low:** before splitting, `NavigatorPanel`, `ReportForm`, `CampusMap`, `adminService`, and `reportService` exceeded about 150 lines. | Split planner/status/map/report UI and admin/hotspot services into focused modules. PowerShell line-count check found no component or service above 150 lines. Search found no TypeScript `any`, non-null assertion, eslint-disable, or `dangerouslySetInnerHTML`. | **NOT VERIFIED:** no offline unused-export analyzer was available; `npm audit` network failure also prevented npx-based tooling. |
| Security | **High, fixed:** simultaneous verify/reject could both succeed for one Pending report. | Added repository compare-and-set transitions; `tests/admin.test.ts` and `tests/supabaseRepository.test.ts` cover competing actions. | Live Supabase/PostgREST concurrency is **NOT VERIFIED**. |
| Security | **Medium, fixed:** JSON handlers accepted wrong media types. | `readJsonWithLimit` rejects non-JSON types; `handleApiError` returns 415; hostile tests exercise it. | Reverse-proxy behavior is not tested. |
| Security | **Medium, open:** rate-limit buckets are read-modify-write; route requests are not throttled. | Documented in [SECURITY.md](SECURITY.md); report limits and deduplication remain active. | Atomic counters or a route budget need a deployment-level design. |
| Efficiency | **Low:** route pages are under 150 kB first-load; graph reads use the version cache; admin reports use pagination/status filters. | Build route table and repository tests passed. | No production load test. |
| Testing | **Medium, fixed:** individual target directories missed branch coverage and hostile input coverage was thin. | Added per-directory 90% thresholds, 17 hostile cases, route-pair tests, Supabase fake CAS tests, and concurrent review tests. Coverage table above. | Security audit from the full git history was not run because of the no-git-command instruction. |
| Accessibility | **Medium, partly verified:** axe tests cover home, report form, route results, and admin login. | `npm.cmd run verify` passed those tests; CSS includes focus targets, dark mode, reduced motion, forced colors, and higher contrast. | **NOT VERIFIED:** screen reader, keyboard-only end-to-end, 200% zoom, and 320px viewport were not manually tested. |
| Problem alignment | **Low:** prior demo distances and security wording did not match the implementation. | Rewrote the README demo path, [DEMO.md](DEMO.md), and [SECURITY.md](SECURITY.md) against current code/tests. | Hosted Vercel and live campus data remain unverified. |

## Hostile tests

| Evidence files | Command and output | Remaining limitation |
| --- | --- | --- |
| [hostile.test.ts](tests/hostile.test.ts), [admin.test.ts](tests/admin.test.ts) | `npm.cmd test -- tests/hostile.test.ts` — 17/17 hostile cases passed. `npm.cmd run verify` — concurrent verify/reject and all-profile/all-node-pair tests passed in the 93-test full suite. | No Playwright setup or live browser test was added. |

## Secret and history checks

| Evidence files | Command and output | Remaining limitation |
| --- | --- | --- |
| Non-environment workspace files | `rg -l` high-risk private-key, token, and credential patterns, excluding `.env*`, `.git`, dependencies, and `.next` — no matches. A separate `rg` check found no `any`, non-null assertions, eslint-disable directives, or `dangerouslySetInnerHTML` in `src` and `tests`. | `.env.local` was not opened or scanned. Full git history and committed `.env.local` status are **NOT VERIFIED** because prior instructions prohibit git commands. |
| Environment files | No environment file was opened during the current audit pass. | An earlier pass in this conversation did open `.env.example` and it contained template values; `.env.local` was not opened. |

## Manual checks not performed

- Screen-reader and keyboard-only walk-through for wheelchair, crutches, and low-vision users: **NOT VERIFIED**.
- 200% browser zoom, 320px viewport, dark/forced-colors rendering in a live browser: **NOT VERIFIED**.
- Live Supabase schema, policy, compare-and-set, and persistence behavior: **NOT VERIFIED**. No DB commands were run.
- `npm audit --omit=dev`: **NOT VERIFIED** because the package registry was unreachable.
- Git history secret scan and confirmation that `.env.local` was never committed: **NOT VERIFIED** due the no-git-command restriction.
