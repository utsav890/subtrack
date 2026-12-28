# SubTrack Performance Baseline

**Repository:** https://github.com/utsav890/subtrack
**Branch:** `performance/subtrack-speed`
**Baseline date:** 2026-12-28
**Author:** Lead Performance Engineer (Pi coding agent)

## 1. Deployment reality (verified before any measurement)

Two backends exist in the repo. Only one is deployed:

| Implementation | Location | Deployed? | Notes |
|---|---|---|---|
| Express + Prisma | `backend/src/`, `backend/package.json` | **YES** — Render (`subtrack-api-w248.onrender.com`, port `3001`) | Production backend per `render.yaml` and `vercel.json` rewrites |
| FastAPI + SQLAlchemy | `backend/app/` | NO | Described in `README.md` ("Phase 3A") but NOT deployed. Not used by frontend. Do not modify. |

- Frontend: React 19 + Vite 8 + Tailwind 4 + React Router 7, deployed on Vercel (per `vercel.json` + deployment docs).
- Production DB: PostgreSQL via Supabase, accessed through Prisma (`DATABASE_URL` / `DIRECT_URL`).
- `VITE_API_BASE_URL` is unset in Vercel → same-origin proxy rewrites in `vercel.json` route `/auth`, `/groups`, `/expenses`, `/settlements`, `/users`, `/notifications`, `/financial`, `/personal-expenses`, `/subscriptions`, `/admin` to Render.

## 2. Baseline environment constraints

- Docker is **not installed** locally → cannot spin up local PostgreSQL/Redis from `docker-compose.yml`.
- Render `GET /health` returns **HTTP 502** with `x-render-routing: no-deploy` → the Render service is not currently deployed/reachable. Cold-start and warm API response times **cannot** be measured against production at this time.
- No Supabase credentials available locally → cannot run `EXPLAIN`/query plans against production data.
- E2E Playwright config (`playwright.config.ts`) spins up the **FastAPI** backend (`uvicorn app.main:app --port 8000`) with a SQLite e2e DB and targets routes (`/admin/overview`, `/admin/members`, …) that do not exist in the current `src/App.tsx` (`/admin/dashboard`, `/admin/users`, …). The E2E suite is stale relative to the current frontend/Express backend and cannot be relied upon as a green baseline.

All network-dependent backend measurements below are therefore **not available**; frontend build and localhost Lighthouse are recorded instead, clearly marked.

## 3. Frontend production build (baseline)

Command: `npm run build` (`tsc -b && vite build`) — **PASS**, 541 ms.

### Bundle sizes (dist/assets)

| Asset | Size | Gzip | Notes |
|---|---|---|---|
| `index-*.js` (main entry chunk) | ~592 kB | ~193 kB | **Main chunk — contains React, React Router, Tailwind, lucide-react, framer-motion (+ dead, tree-shaken `motion`/`recharts`/`qrcode` deps removed from package.json)** |
| `index-*.css` | 54.99 kB | 9.89 kB | Global Tailwind output |
| Route chunks | 1.3–18.2 kB | 0.47–4.48 kB | Already route-split per page via `lazyWithRetry` (Login, Groups, Dashboard, GroupDetail, AddExpense, ExpenseDetail, Settlements, Personal, Subscriptions, Profile, Feedback, Admin pages) |
| `version.json` | 0.08 kB | — | App version/build ID asset |

> Measurement note: a clean `rm -rf dist && npm run build` transforms 3182 modules and yields ~592 kB / ~193 kB gzip. An earlier non-clean run reported ~493 kB (only 2731 modules transformed) — an undercount from build caching. React + React Router + Tailwind + lucide + framer-motion are all bundled into the entry chunk and parsed on every route; charts (`recharts`) were a dead dependency and are parsed nowhere.

### Duplicate dependencies
- `framer-motion` ^15.0.3 **and** `motion` ^15.0.3 are both direct dependencies at the same version. `framer-motion`'s own deps are only `motion-dom` + `motion-utils`; the separate `motion` package duplicates that surface. The app imports from both (`motion/react` in `App.tsx`; `framer-motion` in `MemberDashboardPage`).

## 4. Lighthouse (localhost preview, login page, desktop)

Served via `npx vite preview --port 5174` from the production `dist/`. Lighthouse 13.9.1, headless Chrome. **NOTE:** localhost = zero network latency; scores are NOT representative of real-world production on Vercel + Render.

| Category | Score |
|---|---|
| Performance | 1.00 |
| Accessibility | 0.98 |
| Best Practices | 0.96 |
| SEO | 0.82 |
| PWA | n/a (not scored in this run) |

### Key metrics (login page)
- First Contentful Paint: **0.5 s**
- Largest Contentful Paint: **0.5 s**
- Total Blocking Time: **0 ms**
- Cumulative Layout Shift: **0.000**
- Interactive: 0.5 s
- Server response time (root document): **4 ms** (localhost)

### Network waterfall (login page, cached=false)
1. HTML document — 0.9 KB
2. `fonts.googleapis.com` CSS (Inter + Spline Sans Mono) — 0.9 KB, ~190 ms, **render-blocking stylesheet**
3. `fonts.googleapis.com` CSS (Material Symbols Outlined) — 0.9 KB, ~174 ms
4. `index-C-dtwqMg.js` — **152.1 KB transferred** (main entry chunk)
5. `index-4NurV4Tz.css` — 9.9 KB
6. `LoginPage`, `AuthLayout`, `FormControls` route chunks — small
7. `fonts.gstatic.com` Inter `woff2` — **47.2 KB** (blocks text rendering)
8. `/auth/refresh` — preflight + fetch on every app load (auth initialization waterfall)
9. `version.json` — 0.3 KB

### Observations from Lighthouse
- Fonts are loaded via a render-blocking `<link rel="stylesheet">` in `index.html` with `preconnect` to `fonts.googleapis.com`/`fonts.gstatic.com`. Inter `woff2` (47.2 KB) blocks text render.
- No `rel=preload` on the main JS or the LCP-relevant font.
- `/auth/refresh` is called during `AuthProvider` initialization before any page renders, adding a round-trip to the auth waterfall.

## 5. Backend baseline (static inspection — no live DB access)

### Routes inspected (Express, `backend/src/routes/`)
`auth`, `groups`, `expenses`, `settlements`, `subscriptions`, `personalExpenses`, `notifications`, `users`, `admin`, `adminSubscriptions`, `feedback`, `financial`.

### Statically-identified slow paths / N+1 candidates (unverified without production query plans)

1. **`GET /admin/dashboard`** — `Promise.all` of 15 aggregate/count queries, **then a sequential `for` loop over ALL groups** calling `loadGroupFinancialResult(group.id)` one at a time. `loadGroupFinancialResult` itself runs 4 queries (group, members, all expenses, all confirmed payments) plus an in-JS financial-engine calculation. With N groups this is O(N) sequential round-trips and unbounded row loads. **Highest-impact backend candidate.**

2. **`GET /financial/summary`** (member dashboard) — sequential `for` loop over the user's memberships calling `loadGroupFinancialResult(membership.groupId)`. Same unbounded, per-group problem as above.

3. **`loadGroupFinancialResult`** (`backend/src/services/balance.ts`) — fetches **all** expenses and **all** confirmed payments for a group with no `take`/pagination, and joins `shares`/`payers` on every expense. Grows linearly with group history size. Also filters `payment.settlement.expense.is: { deletedAt, reversedAt }` inside a nested include.

4. **`GET /settlements`** — `prisma.settlement.findMany` with `include: { payments: true }`, **no pagination**, no `take`. Unbounded as settlement history grows.

5. **`GET /expenses`** — paginated (`take` capped at 200, `skip` offset), filters by `groupId in userGroupIds`. Acceptable but uses offset pagination (degrades at large offsets).

6. **`GET /admin/users`** — selects `groupMembers` (all statuses) plus `_count` per user; no pagination cap visible beyond `limit` (default 50).

7. **`authenticate` middleware** — on every authenticated request: `prisma.user.findUnique`. When local JWT invalid, falls back to `supabaseAdmin.auth.getUser(token)` — an **extra HTTP call to Supabase** on every failed/expired local token.

8. **`recalculateExpenseSettlements`** — runs inside `$transaction` on every expense create/update; fetches expense + shares + payers + settlements with payments, then deletes/creates settlements.

9. **`GET /admin/groups`** — includes `_count` members/expenses and `expenses: { take: 5 }` per group. OK for lists but multiplies work.

### Index candidates (require `EXPLAIN`/query-plan analysis on production data before adding)
- `Expense(groupId, deletedAt, reversedAt)` composite — filtered on all three in dashboard/expense history.
- `Payment(settlementId, status)` composite — settlement payment lookups.
- `ExpenseShare(expenseId, memberId)` — already unique-indexed.
- `Notification(userId, read, createdAt)` — exists (`userId`, `read`, `createdAt` separate indexes; composite may help `read=false` + recent).
- `PersonalExpense(userId, date)` — exists; `(userId, category)` exists.
- `Subscription(groupId, nextRenewalDate, isActive)` — exists individually.

### Transactional writes
- Expense create/update/reverse/delete, payment confirm/reject, subscription renew use `prisma.$transaction` (some with `Serializable`). Financial writes are transactional. **Preserve.**

### Backend build / lint
- `npm run build` (`tsc`): exit 0, but emits **pre-existing type errors** in `settlements.ts` and `balance.ts` (`deletedAt`, `reversedAt`, `payers`, `shares`, `payment.settlement` unknown) → the generated `@prisma/client` is **stale** relative to `schema.prisma`. `prisma generate` not recently run against current schema.
- `npm run lint` (oxlint): pass with warnings only.

## 6. Frontend runtime data-fetching patterns (inspected)

- `MemberDashboardPage` → `apiClient.getDashboardData()` → `GET /financial/summary` (single call, but backend loops per group — see #2 above).
- `MemberGroupsPage` → `getDashboardData()` (re-fetches full dashboard just to list groups).
- `MemberGroupDetailPage` → **4 sequential-ish parallel calls**: `getGroup`, `listGroupMembers`, `listGroupExpenses`, `listGroupSettlements` (wrapped in `Promise.all` — good).
- `SubscriptionsPage` → `listSubscriptions()` + `listGroups()` in `Promise.all`.
- `PersonalExpensesPage` → `listPersonalExpenses(month)` (one call; backend builds summary + 6-month trend in one request).
- `SettlementPage`, `TransactionHistoryPage`, admin pages — inspect individually.
- `AuthProvider` on app load: `refreshSessionViaCookie()` → `GET /auth/refresh`, then `listGroups()`. Sequential waterfall before rendering.
- No request deduplication / caching layer (plain `fetch` via `apiClient`). Repeated navigation refetches.
- No optimistic UI.
- No skeleton content on most pages (uses `LoadingSkeleton` variant "overview" only while loading).
- Form submissions are not disabled during flight (duplicate submission possible on fast double-tap).
- Obsolete requests are **not** cancelled on navigation (no AbortController).

## 7. PWA / caching

- `vite-plugin-pwa` (generateSW), `registerType: 'prompt'`, `skipWaiting: false`, `clientsClaim: false`.
- 69 precached entries (~805 KiB) including all JS/CSS/html/icons.
- `navigateFallback: 'index.html'`; `version.json` excluded from cache (NetworkOnly).
- `runtimeCaching` only for `version.json` (NetworkOnly). **API responses are not cached** by the service worker.
- `OnlineOnly` wrapper: when offline, app shows "Connection required" and reloads on `online` — no offline data, no stale-while-revalidate.

## 8. Fonts

- `index.html` loads Inter (400/500/600/700) + Spline Sans Mono + Material Symbols Outlined via Google Fonts `<link rel="stylesheet">` (render-blocking) with `preconnect`. `display=swap` set. No `font-display: optional` or `rel=preload` on the `woff2` files.

## 9. Authorization boundaries (preserve)

- `ProtectedRoute` (`/member/*`, `/admin/*`), `AdminRoute` (Super Admin only), `requireGroupMember` / `requireGroupAdmin` / `requireSuperAdmin` middleware.
- Frontend role: `super_admin` / `member`; `isSuperAdmin` gate on admin routes.
- Never cache private responses publicly; never weaken auth.

---

**Bottom line for Stage 2 proposal:** The single biggest frontend lever is the 152 kB gzip main entry chunk (vendors parsed on every route) plus render-blocking Google Fonts and the `/auth/refresh` waterfall. The single biggest backend lever is the sequential per-group `loadGroupFinancialResult` loop in `/admin/dashboard` and `/financial/summary` (O(N) queries, unbounded rows). Both are addressed by the five proposed fixes in the optimization plan.
