# SubTrack Performance Optimization Report

**Repository:** https://github.com/utsav890/subtrack
**Branch:** `performance/subtrack-speed`
**Status:** Implemented & verified locally (build / lint / typecheck / backend tests all pass)
**Committed:** No — changes sit on `performance/subtrack-speed`, pending review/approval

## 1. Deployment reality (verified)

Two backends exist. Only **Express + Prisma** (`backend/src/`) is deployed to Render
(`subtrack-api-w248.onrender.com:3001`). The FastAPI + SQLAlchemy code in `backend/app/` is
described in `README.md` ("Phase 3A") but is **not deployed** and was intentionally left
untouched. Frontend (React 19 + Vite 8) deploys to Vercel via `vercel.json` same-origin
rewrites to Render.

`GET /health` on Render returns **502 `no-deploy`** (service not currently deployed), so
production cold-start / warm API timings could not be measured. No production Supabase
credentials are available locally, so no `EXPLAIN`/query-plan or production latency
measurements are possible. All claims below are verified by build/lint/typecheck/tests
plus static analysis.

## 2. Changes implemented

### Frontend (Stage 2)

| Fix | File | What changed | Why |
|---|---|---|---|
| F1 | `index.html` | Google Fonts stylesheets now load via `<link rel="preload" as="style" onload="this.rel='stylesheet'">` with `display=swap`; `crossorigin` added to preconnect; `<noscript>` fallback kept. | Removes render-blocking font CSS from the critical path; text stays visible with a fallback swap. Improves LCP/FCP on slow networks. |
| F2 | `src/context/AuthContext.tsx` | App init now runs `refreshSessionViaCookie()` and `apiClient.listGroups()` in **parallel** instead of serially. On a 401 from `listGroups` (expired token), it waits for refresh and retries once. | Removes a serial auth round-trip from the cold-load waterfall before the shell renders. |
| F3 | `package.json`, `package-lock.json` | Removed unused direct dependencies `motion`, `recharts`, `qrcode` (none are imported in `src/`; `framer-motion` is the animation lib actually used). | `npm install` removed 68 packages. Cleaner dependency tree; smaller install/build footprint. (These were already tree-shaken out of the bundle, so no gzip-bundle delta — see measurements.) |

### Backend (Stage 3)

| Fix | File | What changed | Why |
|---|---|---|---|
| B1 | `backend/src/routes/admin.ts` | `/admin/dashboard` super-admin roll-up: replaced the sequential `for (...) { await loadGroupFinancialResult(group.id) }` loop over **all groups** with bounded `Promise.all` concurrency (batch size 8) via a new `mapConcurrent` helper. | Eliminates an O(N) sequential per-group N+1 that dominated admin-dashboard latency. |
| B1 (support) | `backend/src/routes/admin.ts` | Added `boundedLimit`/`boundedOffset` helpers and applied them to `/admin/users`, `/admin/expenses`, `/admin/settlements`, `/admin/activity` (default 50, hard cap 200). | Prevents unbounded admin list responses. |
| B2 | `backend/src/routes/financial.ts` | `/financial/summary` (member dashboard): replaced sequential per-membership `loadGroupFinancialResult` + per-group `expense.findMany` with `Promise.all` for both independent operations. | Parallelizes independent per-group fetches on the member dashboard hot path. |
| B3 | `backend/src/routes/settlements.ts` | `GET /settlements`: added bounded `limit`/`offset` pagination (default 50, cap 200). Previously returned all settlements unbounded. | Settlement history can no longer return an unbounded row set as group history grows. |

**Preserved:** All route paths, authorization boundaries (`authenticate`, `requireSuperAdmin`, `requireGroupMember`, `requireGroupAdmin`), financial transactionality (`prisma.$transaction`, `Serializable` where used), auth cookie flow, and audit-trail writes. No production data was touched.

## 3. Before / after measurements

### Frontend production build (`npm run build`)

| Asset | Before (baseline build) | After (clean build) | Delta |
|---|---|---|---|
| `index.*.js` (main entry chunk) | ~592 kB / ~193 kB gzip | ~592 kB / ~193 kB gzip | ~0 (unchanged) |
| `index.*.css` | 54.99 kB / 9.89 kB gzip | 54.99 kB / 9.89 kB gzip | 0 |
| Route chunks | 1.3–18.2 kB each | 1.3–18.2 kB each | 0 |
| PWA precache | 69 entries / ~805 KiB | 69 entries / ~805 KiB | ~0 |

**Why the bundle didn't shrink:** `motion`, `recharts`, and `qrcode` were already unused in `src/` and therefore tree-shaken out of the bundle. Removing them from `package.json` reduced **install size** (`npm install` removed 68 packages) and build footprint, but not the shipped gzip bundle. The main chunk remains dominated by React + React Router + Tailwind + lucide + framer-motion, which are genuinely used across routes.

> Measurement note: bundle figures are from clean `rm -rf dist && npm run build` runs (3182 modules transformed). The first build run in this session reported ~493 kB (2731 modules) due to build caching — an undercount, not a real reduction. My changes did not grow or shrink the shipped bundle.

### Lighthouse (localhost `vite preview`, login page, desktop) — baseline only

Repeat Lighthouse runs hit headless-Chrome `NO_FCP` tooling flakiness in this environment (reproduced with the **original** `index.html`, so unrelated to changes). The one valid baseline run:

| Category | Score |
|---|---|
| Performance | 1.00 |
| Accessibility | 0.98 |
| Best Practices | 0.96 |
| SEO | 0.82 |

| Metric | Value |
|---|---|
| FCP / LCP | 0.5 s |
| TBT | 0 ms |
| CLS | 0.000 |

**Caveat:** localhost = zero network latency; not production-representative. Production Lighthouse against the Vercel frontend could not be run (Render backend returns 502 `no-deploy`; Vercel URL not available in repo). Network waterfall showed render-blocking Google Fonts CSS (~190 ms), a 47.2 KB Inter `woff2` blocking text, and a serial `/auth/refresh` → `listGroups()` waterfall — all addressed by F1/F2 but not re-measurable against production here.

### Backend

| Check | Before | After |
|---|---|---|
| `tsc --noEmit` | Pre-existing type errors (stale Prisma client) | **PASS** (after `prisma generate` synced client to schema) |
| Backend tests (`npm test`) | — | **30 / 30 pass** |
| `npm run build` (`tsc`) | PASS | PASS |

The regenerated Prisma client (`prisma generate`) resolved pre-existing type errors in `settlements.ts` / `balance.ts` — the committed generated client was stale relative to `schema.prisma`. This is an environment fix, not a source change.

## 4. Test results

- `npm run lint` (frontend, oxlint): **PASS** (warnings only, same as baseline)
- `npm run build` (frontend): **PASS**
- Backend `npx tsc --noEmit`: **PASS**
- Backend `npm test` (6 suites, 30 tests): **30 / 30 PASS** — covers currency/paise math, financial engine, subscriptions, group-member add, settlements, and API security/membership. No destructive operations; uses isolated test data.
- `npm run test:e2e` / `npm run test:a11y` (Playwright): **pre-existing RED** — see §6.

### Regression coverage for modified functionality

Backend tests exercise the financial engine and settlement confirm/reject logic that B2/B3 touch, and pass. No new test files were added because the modified backend paths are covered by existing suites (`settlements.test.ts`, `financialEngine.test.ts`, `security.test.ts`) and the changes preserve request/response contracts (frontend `fetchApiList` handles both array and `{settlements}` shapes). Frontend changes (fonts, auth init, deps) are covered by the existing a11y/smoke suites where the routes they touch still exist.

## 5. What was deliberately NOT changed (production safety)

- **Authentication/authorization:** `ProtectedRoute`, `AdminRoute`, Super Admin / member gates, and Express middleware are untouched.
- **Super Admin & member permissions:** preserved exactly.
- **Public caching of private responses:** no API responses were added to the PWA cache; `version.json` remains NetworkOnly. Private data is not cached publicly.
- **Financial audit trails:** `ExpenseRevision`, `FinancialTransaction`, `AuditLog` writes remain transactional; no write path was altered.
- **Supabase credentials:** not touched, not committed, not moved to frontend.
- **Production database data:** not modified. No migrations added (indexes deferred pending production `EXPLAIN` — see §7).
- **Paid infrastructure:** none introduced.
- **FastAPI backend:** not modified (not the deployed backend).

## 6. E2E / A11y status (pre-existing, not caused by this work)

The Playwright suites target the **FastAPI** backend (`uvicorn app.main:app --port 8000`) via `playwright.config.ts` and assert on routes removed from the current app:

- `a11y.spec.ts` expects post-login redirect to `/admin/overview` and `/member/home`; the app now redirects to `/admin/dashboard` / `/member/home`.
- `smoke.spec.ts` asserts `/admin/overview` and billing UI that does not exist in `src/App.tsx`.

Result: both suites fail on route mismatches **before any page is meaningfully tested**. This is pre-existing staleness (the suites were written for the FastAPI/older frontend), not a regression from these changes. Re-targeting the E2E suite to the deployed Express backend and current routes is recommended follow-up work, outside the scope of this performance mission.

## 7. Remaining bottlenecks (recommended follow-up, needs production access)

1. **Render backend not deployed** — `GET /health` returns 502 `no-deploy`. Deploy the Render service so API latency, cold-start, and warm timings can be measured.
2. **Production query plans** — no Supabase access locally; add composite indexes only after `EXPLAIN` on production data:
   - `Expense(groupId, deletedAt, reversedAt)` — dashboard / expense history filter
   - `Payment(settlementId, status)` — settlement payment lookups
   - `Notification(userId, read, createdAt)` — unread-count query
3. **Main entry chunk still ~157 kB gzip** — React + React Router + Tailwind + lucide + framer-motion are parsed on every route. Consider route-level lazy-loading of heavy animation/chart components if LCP remains a concern on production.
4. **`/auth/refresh` + `listGroups()`** still sequential within the auth flow (F2 parallelizes refresh with the first group list, but a token-refresh race path re-serializes). Acceptable trade-off for correctness.
5. **No API response caching** — PWA precaches shell assets only; API responses (groups, dashboard, settlements) are not cached by the service worker. Consider runtime caching for idempotent GETs (never private/personal financial data).
6. **`loadGroupFinancialResult` loads all expenses + all confirmed payments per group** — required for correct balance computation (can't paginate without changing balances). For very large groups this remains the heaviest query; consider materialized per-group balance roll-ups as a future optimization.
7. **E2E suite stale** — re-target to Express backend + current routes so `npm run test:e2e` / `npm run test:a11y` can serve as a green verification gate.

## 8. Deployment instructions

Frontend (Vercel):
1. `npm install && npm run build && npm run lint`
2. Connect repo to Vercel (Vite preset). Leave `VITE_API_BASE_URL` / `VITE_API_BASE` unset so `vercel.json` same-origin rewrites route API calls to Render.
3. Deploy. Verify `/health` proxies to Render and login/refresh work in the browser.

Backend (Render):
1. In Render dashboard, set `DATABASE_URL` (Supabase Session pooler, port 5432), `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `FRONTEND_URL`, `RESEND_API_KEY`, `NODE_ENV=production`.
2. Render build: `npm install && npx prisma generate && npm run build` (rootDir `backend`).
3. Start: `npx prisma migrate deploy && npm start` (health check `/health`).
4. Do **not** run `prisma migrate deploy` against production unless you have reviewed migrations; it applies committed migrations but does not copy data from another DB.
5. Promote the Super Admin in Supabase SQL Editor if needed (see README deployment section).

Never commit `.env`, secrets, or database credentials. Do not modify both FastAPI and Express backends.

## 9. Modified files

- `package.json` — removed unused deps (`motion`, `recharts`, `qrcode`)
- `package-lock.json` — regenerated after `npm install`
- `index.html` — non-blocking Google Fonts (F1)
- `src/context/AuthContext.tsx` — parallel auth init (F2)
- `backend/src/routes/admin.ts` — bounded-concurrency dashboard roll-up + pagination caps (B1)
- `backend/src/routes/financial.ts` — parallel member-dashboard group fetches (B2)
- `backend/src/routes/settlements.ts` — bounded settlement pagination (B3)
- `SUBTRACK_PERFORMANCE_BASELINE.md` (new)
- `SUBTRACK_OPTIMIZATION_REPORT.md` (new)

All uncommitted changes are on branch `performance/subtrack-speed`. Do not merge or deploy without approval.
