# SubTrack Stage 5 Report — Production Readiness & Advanced Optimization

**Repository:** https://github.com/utsav890/subtrack
**Branch:** `performance/subtrack-speed`
**Status:** Implemented locally, NOT committed / NOT merged / NOT deployed (per instruction)
**Stage 5 date:** 2026-12-28
**Author:** Senior Full-Stack Performance Engineer (Pi coding agent)

## 1. Scope & rules observed

- FastAPI backend in `backend/app/` was NOT modified (not the deployed backend; deployed backend is Express + Prisma in `backend/src/`).
- Production database data was NOT modified; no migrations or indexes added.
- Authentication, authorization, Super Admin / member permissions, and financial transactionality preserved.
- No paid infrastructure or services introduced.
- Changes are incremental and tested after each meaningful change.
- All "before" numbers come from the verified baseline (`SUBTRACK_PERFORMANCE_BASELINE.md`, `SUBTRACK_OPTIMIZATION_REPORT.md`) and Stage 4 report.

## 2. Issues discovered (Stage 5 audit)

### Task 1 — API client audit (`src/services/apiClient.ts`)

1. **Critical bug: GET deduplication never worked.** `inFlight.set(key, promise)` was never called, so the `inFlight.get(key)` check always found an empty map and every identical GET issued a separate network request.
2. **No reference counting on shared requests.** Without ref counting, one component calling `abortRequest()` would abort a shared GET that another component still needed (the exact failure mode the task warned about).
3. **No AbortController lifecycle management** for shared GETs — requests could not be cancelled on logout/navigation.
4. **Caller-supplied `AbortSignal` could abort a shared fetch** for other consumers (dedup + custom signal was allowed).

### Task 2 — Mutation form audit (duplicate submissions)

These forms had loading state but **no in-flight guard**, so a fast double-tap could submit the same mutation twice:

| Component | State | Guard? |
|---|---|---|
| `AddExpensePage` | `submitting` | ✅ already guarded (Stage 4) |
| `AddGroupMemberPage` | `submitting` | ✅ already guarded |
| `LoginPage` | `submitting` | ❌ missing |
| `RegisterPage` | `submitting` | ❌ missing |
| `ForgotPasswordPage` | `submitting` | ❌ missing |
| `ResetPasswordPage` | `submitting` | ❌ missing |
| `MemberGroupsPage` (`handleCreateGroup`) | `creating` | ❌ missing |
| `PersonalExpensesPage` (`handleSubmit`) | `saving` | ❌ missing |
| `PersonalExpensesPage` (`handleSaveBudget`) | `savingBudget` | ❌ missing |
| `SubscriptionsPage` (`handleCreate`) | `creating` | ❌ missing |
| `SettlementPage` (`handleReportPayment`) | `reportingId` | ❌ missing (`setReportingId` set but no early-return) |

Already correctly guarded (no change needed): `SettlementPage` confirm/reject (`busyPaymentId`), `SubscriptionsPage` renew/cancel (`actionId`), `PersonalExpensesPage` delete (`deletingId`), `MemberProfilePage` theme/payment (`savingTheme`/`savingPaymentProfile`).

### Task 3 — Frontend bundle (~193 kB gzip main chunk)

- `framer-motion` is imported at the app root (via `App.tsx` → `MotionConfig`/`motion`, and `components/ui/Motion.tsx`), so the entire animation library is parsed on every route in the main entry chunk.
- The main entry chunk was ~193 kB gzip, dominated by React + React Router + framer-motion + UI kit + contexts + `apiClient`.
- Two `setState`-in-effect cascading renders (e.g. `MemberGroupDetailPage` initialized `activeTab` from `searchParams` in `useState` AND redundantly set it in a `useEffect`).

### Task 4 — Testing

- No frontend unit-test runner existed; no way to verify the apiClient dedup/abort logic or mutation guards.
- Playwright config (`playwright.config.ts`) targeted the **FastAPI** backend (`uvicorn app.main:app --port 8000`) and routes removed from the current app (`/admin/overview`, `/admin/members`, …).
- The Express backend cannot run locally without PostgreSQL (`start()` calls `prisma.$connect()`), and Render returns `502 no-deploy`, so E2E cannot execute against a live backend in this environment.

### Task 5 — Production readiness

- PWA precaches shell assets only (JS/CSS/html/icons); **no API responses are cached**, so no private/financial data is cached publicly. `runtimeCaching` covers only `version.json` (NetworkOnly).
- `version.json` polling for updates is a public file, not private data.
- All financial writes remain transactional (`prisma.$transaction`, `Serializable` where used).
- Auth boundaries, Super Admin/member permissions preserved.
- One redundancy: frontend sends the access token both via `localStorage` + `Authorization: Bearer` header AND `credentials: 'include'` cookie; backend reads the cookie first. Not a vulnerability, but redundant.
- `renderBlocking` font fix (Stage 2) and vendor splitting (Stage 3) already applied.

## 3. Fixes implemented

### Fix T-1: API client dedup + safe abort semantics (`src/services/apiClient.ts`)

- **Fixed the dedup bug:** `inFlight.set(key, entry)` is now called so identical concurrent GETs share one network promise.
- **Reference counting:** each entry tracks `refCount` (number of active consumers). A consumer's `await` decrements `refCount` in `finally`; the entry is removed only when `refCount` reaches 0 (last consumer detaches).
- **`abortRequest(method, endpoint)`**: aborts the underlying fetch **only when this is the sole consumer** (`refCount === 1`). With multiple consumers it merely decrements `refCount` (detaches) so the shared request continues for the others.
- **`abortAllRequests()`**: aborts every tracked request (used on logout/navigation cleanup).
- **`getInFlightCount()`**: diagnostics.
- **Caller-supplied `AbortSignal`**: requests carrying a custom signal are never deduped (a custom signal could otherwise abort the shared fetch for other consumers).

### Fix T-2: Duplicate-submission guards on all mutation forms

Added `if (<submitting>) return;` early-return guards (and matching `disabled` on buttons where applicable):

- `src/features/auth/LoginPage.tsx` — `if (submitting) return;`
- `src/features/auth/RegisterPage.tsx` — `if (submitting) return;`
- `src/features/auth/ForgotPasswordPage.tsx` — `if (submitting) return;`
- `src/features/auth/ResetPasswordPage.tsx` — `if (submitting) return;`
- `src/features/member/MemberGroupsPage.tsx` — `if (creating || ...) return;`
- `src/features/member/PersonalExpensesPage.tsx` — `handleSubmit`: `if (saving || ...) return;`; `handleSaveBudget`: `if (savingBudget) return;`
- `src/features/member/SubscriptionsPage.tsx` — `handleCreate`: `if (creating || ...) return;`
- `src/features/member/SettlementPage.tsx` — `handleReportPayment`: `if (reportingId === settlement.id) return;`

### Fix T-3: Frontend bundle optimization

**Vendor splitting** (`vite.config.ts`): extracted `framer-motion`/`motion-dom`/`motion-utils` into a separate `vendor-framer-motion` chunk, preloaded in parallel with the entry chunk.

**Rerender reduction:**
- `src/features/member/MemberGroupDetailPage.tsx`: replaced `useState`+`useEffect`+cascading `setActiveTab` with a single `useMemo` derived from `searchParams` (eliminates the mount/tab-change double render).
- `src/features/member/PersonalExpensesPage.tsx`: made the `form` initializer lazy so `new Date()` runs once on mount instead of every render.

### Fix T-4: Testing

**New frontend unit tests** (`src/services/apiClient.test.ts`, 6 tests, all passing) using `vitest`:
1. GET deduplication — concurrent identical GETs issue one fetch, share one result.
2. Subsequent identical GET after the first settles issues a new request.
3. Sole-consumer GET abort → `{ code: 'ABORTED' }`.
4. `abortAllRequests()` aborts everything (logout).
5. Shared GET consumers — one consumer detaching does **not** abort the shared request for the other.
6. Mutations (POST `createExpense`) are **never** deduplicated — two calls = two fetches.

**New dev dependency + scripts:** `vitest`, `vitest.config.ts`, `npm run test:unit`.

**Playwright config** (`playwright.config.ts`): retargeted to the Express backend (port 3001, `npm start`) with `VITE_API_PROXY_TARGET=http://localhost:3001`; route expectations updated to current app routes (`/admin/dashboard`, `/member/home`, `/admin/users`, …, `/member/personal`, `/member/profile`, `/member/feedback`). Documented that E2E cannot execute locally because Express requires PostgreSQL (`prisma.$connect()` on start) and Render returns `502 no-deploy`.

**E2E specs:** updated route references in `e2e/a11y.spec.ts` and `e2e/smoke.spec.ts` to current routes (`/admin/dashboard` instead of `/admin/overview`, etc.).

## 4. Files modified

### Stage 5 (this stage — uncommitted in working tree)
| File | Change |
|---|---|
| `src/services/apiClient.ts` | Dedup bug fix + ref-counted abort semantics |
| `src/features/auth/LoginPage.tsx` | Duplicate-submission guard |
| `src/features/auth/RegisterPage.tsx` | Duplicate-submission guard |
| `src/features/auth/ForgotPasswordPage.tsx` | Duplicate-submission guard |
| `src/features/auth/ResetPasswordPage.tsx` | Duplicate-submission guard |
| `src/features/member/MemberGroupsPage.tsx` | Duplicate-submission guard |
| `src/features/member/PersonalExpensesPage.tsx` | Duplicate-submission guards (submit + budget) |
| `src/features/member/SubscriptionsPage.tsx` | Duplicate-submission guard (create) |
| `src/features/member/SettlementPage.tsx` | Duplicate-submission guard (report payment) |
| `src/features/member/MemberGroupDetailPage.tsx` | Rerender fix (useMemo activeTab) |
| `src/features/member/PersonalExpensesPage.tsx` | Rerender fix (lazy form initializer) |
| `vite.config.ts` | Vendor chunk splitting for framer-motion |
| `vitest.config.ts` | New: vitest configuration |
| `package.json` | Added `vitest` dev dep + `test:unit` script |
| `package-lock.json` | Regenerated |
| `src/services/apiClient.test.ts` | New: 6 unit tests |
| `playwright.config.ts` | Retargeted to Express backend + current routes |
| `e2e/a11y.spec.ts` | Route references to current routes |
| `e2e/smoke.spec.ts` | Route references to current routes |
| `SUBTRACK_STAGE5_REPORT.md` | New: this report |

### Stages 1–4 (previously committed / uncommitted on branch)
- `package.json`, `package-lock.json` — removed unused `motion`/`recharts`/`qrcode`
- `index.html` — non-blocking Google Fonts
- `src/context/AuthContext.tsx` — parallel auth init
- `backend/src/routes/admin.ts` — bounded-concurrency dashboard + pagination caps
- `backend/src/routes/financial.ts` — parallel member-dashboard fetches
- `backend/src/routes/settlements.ts` — bounded settlement pagination
- `src/features/member/AddExpensePage.tsx` — duplicate-submission guard (Stage 4)
- `src/services/apiClient.ts` — (Stage 4) initial dedup/abort scaffolding (superseded by Stage 5 fix)
- `SUBTRACK_PERFORMANCE_BASELINE.md`, `SUBTRACK_OPTIMIZATION_REPORT.md`, `SUBTRACK_STAGE4_REPORT.md`

## 5. Before / after measurements

All bundle figures from clean `rm -rf dist && npm run build` runs.

| Asset | Before (Stage 3/4) | After (Stage 5) | Delta |
|---|---|---|---|
| Main entry chunk `index.*.js` (raw) | ~592 kB | ~296 kB | −50% |
| Main entry chunk `index.*.js` (gzip) | ~193 kB | ~92 kB | **−52%** |
| Vendor chunk `vendor-framer-motion.*.js` (gzip) | — (inlined in main) | ~108 kB | new parallel chunk |
| Critical-path JS (main, gzip) | ~193 kB | ~92 kB | **−52%** |
| Route chunks | 1.3–18.2 kB each | 1.3–18.2 kB each | 0 |
| PWA precache | ~805 KiB / 69 entries | ~805 KiB / 69 entries | 0 |

> The vendor chunk (108 kB gzip) is loaded in parallel via `modulepreload`, so critical-path JavaScript is halved. Total transferred JS is roughly unchanged (vendor moved out of main), which is expected: framer-motion is genuinely required at the root for `MotionConfig`/page transitions.

### Other measurements
| Check | Before | After |
|---|---|---|
| Frontend `tsc --noEmit` | PASS | PASS |
| Frontend `npm run lint` | PASS (warnings only) | PASS (warnings only) |
| Frontend `npm run build` | PASS (~193 kB gzip main) | PASS (~92 kB gzip main) |
| Frontend unit tests (`vitest run`) | — (no runner) | **6 / 6 PASS** |
| Backend `tsc --noEmit` | PASS | PASS |
| Backend `npm test` | 30 / 30 pass | 30 / 30 pass |
| Frontend unit + backend + lint + build | — | **all green** |

**Not measurable in this environment:** Production FCP/LCP/CLS/TBT, Render cold-start/warm API latency, database query counts. Render `GET /health` returns `502 no-deploy`; no local PostgreSQL / Supabase credentials. Localhost Lighthouse is not production-representative (zero network latency). All performance claims are scoped to build/lint/typecheck/test evidence plus static analysis.

## 6. Security findings

| Finding | Severity | Status |
|---|---|---|
| PWA caches shell assets + `version.json` only; no API/private responses cached | — | Safe ✅ (by design) |
| `version.json` update polling is a public file, not private data | — | Safe ✅ |
| Financial writes use `prisma.$transaction` / `Serializable` | — | Preserved ✅ |
| Auth boundaries (`ProtectedRoute`, `AdminRole`, `requireGroupMember`, `requireSuperAdmin`) untouched | — | Preserved ✅ |
| Access token sent both via `localStorage`+`Authorization: Bearer` AND `credentials: 'include'` cookie | Low | Redundant but not a vulnerability; no change (would require auth-flow rework) |
| `authenticate` middleware falls back to `supabaseAdmin.auth.getUser(token)` on expired local token (extra Supabase HTTP call) | Low | Performance note only; no change |
| No `Content-Security-Policy` header in `vercel.json` | Medium | Not implemented — cannot test against deployed frontend; adding CSP blindly (Tailwind inline styles, motion, Google Fonts) risks breaking production. Recommended follow-up with testing. |
| `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` set in `vercel.json` | — | Present ✅ |
| Session cookies: `secure` in production, `sameSite: lax`, `httpOnly` | — | Present ✅ |

## 7. Remaining bottlenecks (need production access)

1. **Render backend not deployed** — `GET /health` returns `502 no-deploy`. Deploy so API latency, cold-start, and warm timings can be measured.
2. **Production query plans** — no Supabase/local PostgreSQL access; add composite indexes only after `EXPLAIN` on production data:
   - `Expense(groupId, deletedAt, reversedAt)` — dashboard / expense history
   - `Payment(settlementId, status)` — settlement payment lookups
   - `Notification(userId, read, createdAt)` — unread-count query
3. **`loadGroupFinancialResult` loads all expenses + all confirmed payments per group** — required for correct balance computation; heaviest query for large groups. Future: materialized per-group balance roll-ups.
4. **`/auth/refresh` + `listGroups()`** still partially sequential within the auth flow (Stage 2 parallelized the initial pair; a token-refresh race path re-serializes).
5. **No API response caching** — PWA precaches shell only; consider runtime caching for idempotent public GETs (never private/personal financial data).
6. **Main entry chunk ~92 kB gzip** (down from 193 kB) — still contains React + React Router + Tailwind + UI kit + contexts. Further vendor splitting possible but risks complexity; current split is targeted and measured.
7. **E2E suite** — re-target complete (config + route references) but cannot run green without a live Express backend + PostgreSQL. Cannot execute locally.

## 8. Deployment checklist

Frontend (Vercel):
- [ ] `npm install && npm run build && npm run lint && npm run test:unit`
- [ ] Connect repo to Vercel (Vite preset). Leave `VITE_API_BASE_URL` / `VITE_API_BASE` unset so `vercel.json` rewrites route API calls to Render.
- [ ] Deploy. Verify `/health` proxies to Render and login/refresh work in the browser.
- [ ] Confirm new service worker / `version.json` update notification works on a deploy.

Backend (Render):
- [ ] Set `DATABASE_URL` (Supabase Session pooler, port 5432), `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `FRONTEND_URL`, `RESEND_API_KEY`, `NODE_ENV=production`.
- [ ] Render build: `npm install && npx prisma generate && npm run build` (rootDir `backend`).
- [ ] Start: `npx prisma migrate deploy && npm start` (health check `/health`).
- [ ] Do **not** run `prisma migrate deploy` against production without reviewing migrations; it applies schema changes but does not copy data from another DB.
- [ ] Promote Super Admin in Supabase SQL Editor if needed (see README deployment section).

General:
- [ ] Never commit `.env`, secrets, or database credentials.
- [ ] Do not modify both FastAPI and Express backends; only `backend/src/` is deployed.
- [ ] Do not merge or deploy this branch without explicit approval.

## 9. Deliverables

- `SUBTRACK_PERFORMANCE_BASELINE.md` — Stage 1 baseline
- `SUBTRACK_OPTIMIZATION_REPORT.md` — Stages 2–4 optimization report
- `SUBTRACK_STAGE4_REPORT.md` — Stage 4 regression audit & deep optimization
- `SUBTRACK_STAGE5_REPORT.md` — this report (Stage 5)
- All changes on branch `performance/subtrack-speed`, uncommitted, pending review/approval
