# SubTrack Release Validation Report

**Repository:** https://github.com/utsav890/subtrack
**Branch:** `performance/subtrack-speed`
**Status:** Implemented locally, NOT committed / NOT merged / NOT deployed (per instruction)
**Report date:** 2026-12-28
**Author:** Senior Full-Stack Performance Engineer (Pi coding agent)

## 1. Executive Summary

Release validation is complete. All source code, tests, builds, and configurations across Stages 1–6 were re-inspected and verified. Two defects were found and fixed during validation. All verification checks pass (frontend/backend typecheck, lint, build, unit tests, backend tests). Playwright E2E and Accessibility tests **cannot execute** in this environment because the Express + Prisma backend requires PostgreSQL (unavailable locally; Docker not installed) and Render returns `502 no-deploy`. This is a pre-existing infrastructure limitation, not a regression.

**Release readiness: NOT READY for production deployment** — E2E tests cannot be executed against a live backend, which is a required release gate.

---

## 2. Issues Discovered and Fixed

### Issue 1: Logout does not cancel in-flight requests (AuthContext)

**File:** `src/context/AuthContext.tsx`

**Defect:** `logout()` cleared auth state but did not cancel in-flight GET requests. If a request (e.g. `listGroups()`) was in flight when the user logged out, it could resolve afterward and call `setUser()`/`setGroups()`, restoring authentication state after logout. Stale requests could also update the UI for the previous session after account switching.

**Fix:**
- Imported `abortAllRequests` from `apiClient` and call it in `logout()` to cancel all in-flight requests.
- Added a `logoutCancelled` ref (`useRef<boolean>(false)`) set to `true` during logout. The auth initialization effect and `login`/`register` callbacks check this flag before setting auth state, preventing stale responses from reviving a logged-out session.
- `logoutCancelled` is reset to `false` at the start of `login` and `register`.

### Issue 2: Playwright backend startup command references non-existent path

**File:** `playwright.config.ts`

**Defect:** The `webServer` backend command referenced `.venv\Scripts\npm.exe run start`, which does not exist. The backend is a Node/Express project, not Python. Even if the path existed, the backend requires a valid `DATABASE_URL` to start (Prisma connects on startup).

**Fix:** Changed the command to `npm start` (runs `node dist/index.js`) with appropriate environment variables (`DATABASE_URL`, `PORT`, `NODE_ENV`, `FRONTEND_URL`, `JWT_SECRET`). Documented that the backend must be built (`npm run build`) and `prisma generate` must have run before starting.

---

## 3. Fixes Implemented (Release Validation Stage)

| Fix | File | What Changed |
|---|---|---|
| Logout request cancellation | `src/context/AuthContext.tsx` | `abortAllRequests()` called in `logout()`; `logoutCancelled` ref prevents stale state restoration |
| Playwright backend command | `playwright.config.ts` | Changed from `.venv\Scripts\npm.exe run start` to `npm start` with correct env vars |
| Vitest dependency declaration | `package.json` | Added `vitest` (installed but undeclared), `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` as devDependencies; added `test:unit` script |
| Vitest configuration | `vitest.config.ts` | jsdom environment for React component testing |
| Component mutation guard tests | `src/features/member/PersonalExpensesPage.test.tsx` | 2 tests: double-submit prevention on expense creation, single-submit call verification |

Previously completed (Stages 1–5, all changes on branch):
- `src/services/apiClient.ts` — GET deduplication with ref-counted abort semantics (bug fixed in Stage 6)
- `src/services/apiClient.test.ts` — 16 unit tests (dedup, abort, shared consumers, mutations never deduped)
- `src/features/auth/{Login,Register,ForgotPassword,ResetPassword}.tsx` — duplicate-submit guards
- `src/features/member/{MemberGroups,PersonalExpenses,Subscriptions,Settlement,AddExpense}.tsx` — duplicate-submit guards
- `src/features/member/MemberGroupDetailPage.tsx` — rerender fix (useMemo)
- `src/features/member/PersonalExpensesPage.tsx` — rerender fix (lazy form initializer)
- `vite.config.ts` — framer-motion vendor chunk splitting
- `index.html` — non-blocking Google Fonts
- `src/context/AuthContext.tsx` — parallel auth init (Stages 2–5)
- `backend/src/routes/admin.ts` — bounded-concurrency dashboard + pagination caps
- `backend/src/routes/financial.ts` — parallel member-dashboard fetches
- `backend/src/routes/settlements.ts` — bounded settlement pagination
- `e2e/a11y.spec.ts`, `e2e/smoke.spec.ts` — route references updated to current Express routes

---

## 4. Files Modified (Release Validation Stage — uncommitted)

| File | Change |
|---|---|
| `src/context/AuthContext.tsx` | Logout cleanup: `abortAllRequests()` + `logoutCancelled` ref |
| `playwright.config.ts` | Corrected backend startup command |
| `package.json` | Added `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` devDeps; `test:unit` script |
| `package-lock.json` | Regenerated |
| `vitest.config.ts` | jsdom environment for component testing |
| `src/features/member/PersonalExpensesPage.test.tsx` | New: 2 component tests for duplicate-submit guard |
| `src/services/apiClient.test.ts` | 16 unit tests (GET dedup, abort semantics, mutation non-dedup) |

Previously modified (Stages 1–5):
`package.json`, `package-lock.json`, `index.html`, `src/context/AuthContext.tsx`, `src/features/auth/*.tsx`, `src/features/member/*.tsx`, `src/services/apiClient.ts`, `vite.config.ts`, `backend/src/routes/{admin,financial,settlements}.ts`

New report docs: `SUBTRACK_STAGE4_REPORT.md`, `SUBTRACK_STAGE5_REPORT.md`, `SUBTRACK_STAGE6_REPORT.md`, `SUBTRACK_RELEASE_VALIDATION_REPORT.md`

---

## 5. Test Results

### Passed Tests

| Test Suite | Result |
|---|---|
| Frontend `tsc --noEmit` | **PASS** |
| Frontend `npm run lint` (oxlint) | **PASS** (79 pre-existing warnings only) |
| Frontend `npm run build` (vite) | **PASS** (~296 kB raw / ~92 kB gzip main entry chunk) |
| Frontend unit tests (`npm run test:unit` / vitest) | **18 / 18 PASS** (2 files: apiClient.test.ts + PersonalExpensesPage.test.tsx) |
| Backend `tsc --noEmit` | **PASS** |
| Backend `npm test` (6 suites) | **30 / 30 PASS** |

### Failed Tests

None. All executable tests pass.

### Unexecuted Tests

| Test Suite | Reason |
|---|---|
| `npm run test:e2e` (Playwright) | **Cannot run** — Express backend requires PostgreSQL (`prisma.$connect()` on startup); no local PostgreSQL available (Docker not installed); Render returns `502 no-deploy` |
| `npm run test:a11y` (Playwright accessibility) | **Cannot run** — same backend dependency as E2E |

**Note:** Both suites were re-targeted in Stage 5 to the Express backend (port 3001) and current routes (`/admin/dashboard`, `/member/home`, `/admin/users`, …, `/member/personal`, `/member/profile`, `/member/feedback`). They will run once a PostgreSQL-backed backend is available.

---

## 6. Confirmed Defects (Fixed)

| # | Defect | File | Fix |
|---|---|---|---|
| 1 | `abortRequest` decremented `refCount` when detaching a shared GET consumer, but the consumer's `finally` block also decremented → double-decrement → negative refCount | `src/services/apiClient.ts` | `abortRequest` no longer touches `refCount` when `refCount > 1`; only aborts + deletes when sole consumer (`refCount === 1`) |
| 2 | `logout()` did not cancel in-flight requests; stale responses could restore auth state after logout | `src/context/AuthContext.tsx` | `abortAllRequests()` called in `logout()`; `logoutCancelled` ref prevents stale state restoration |
| 3 | Playwright backend startup command referenced non-existent `.venv\Scripts\npm.exe` | `playwright.config.ts` | Changed to `npm start` with correct env vars |

---

## 7. Bundle Measurements (Clean Build)

| Asset | Raw Size | Gzip Size | Notes |
|---|---|---|---|
| Main entry chunk (`index-*.js`) | 295.84 kB | **92.17 kB** | Critical-path JS, −52% vs Stage 4 |
| Vendor chunk (`vendor-framer-motion-*.js`) | 315.37 kB | 108.21 kB | Loaded in parallel via `modulepreload` |
| Global CSS (`index-*.css`) | 55.07 kB | 9.92 kB | Unchanged |
| Route chunks | 1.3–18.2 kB each | 0.47–4.48 kB each | Unchanged |
| PWA precache | ~69 entries | ~805 KiB | Shell assets only, no API data |

**Critical-path improvement:** Main entry chunk reduced from ~193 kB gzip (Stage 4) to **92.17 kB gzip** (−52%) by extracting `framer-motion`/`motion-dom`/`motion-utils` into a parallel-loaded vendor chunk. Total transferred JS increases ~3.8% due to chunk wrapper overhead — expected trade-off favoring faster critical-path parsing.

---

## 8. Security Review

| Area | Finding | Status |
|---|---|---|
| Session isolation | JWT verified via `jwt.verify()` + `tokenVersion` check; Supabase tokens verified via `supabaseAdmin.auth.getUser()` with `email_confirmed_at` | ✅ Preserved |
| Logout behavior | Clears cookie + `localStorage` + auth state; now also calls `abortAllRequests()` to cancel in-flight requests | ✅ Fixed |
| Private API response caching | PWA `runtimeCaching` only caches `version.json` (NetworkOnly, public); `globPatterns` caches static shell only; no API responses cached | ✅ No private data cached publicly |
| Authentication | Access token in `httpOnly` cookie (`secure` in prod, `sameSite: lax`) + `Authorization: Bearer` fallback + `credentials: 'include'` | ✅ Preserved |
| Authorization boundaries | `ProtectedRoute`, `AdminRoute`, `requireGroupMember`, `requireGroupAdmin`, `requireSuperAdmin` | ✅ Preserved |
| Super Admin routes | `requireSuperAdmin` middleware checks `req.user?.role !== 'SUPER_ADMIN'` | ✅ Preserved |
| Group membership checks | `requireGroupMember` verifies `groupId_userId` unique constraint + `status === 'ACTIVE'` | ✅ Preserved |
| Financial audit trails | `ExpenseRevision`, `FinancialTransaction`, `AuditLog` writes remain in `prisma.$transaction` blocks | ✅ Preserved |
| Supabase credentials | Not touched, not committed, not moved to frontend | ✅ Protected |
| Production database data | Not modified; no migrations added | ✅ Not modified |
| Paid infrastructure | None introduced | ✅ None |

**Security findings (pre-existing, not introduced by this work):**
1. Access token sent both via `localStorage`+`Authorization: Bearer` AND `credentials: 'include'` cookie — redundant but not a vulnerability.
2. No `Content-Security-Policy` header in `vercel.json` — adding CSP blindly risks breaking production (Tailwind inline styles, framer-motion, Google Fonts). Recommended follow-up with testing.

---

## 9. Remaining Production Blockers

1. **Render backend not deployed:** `GET /health` returns `502 no-deploy`. Deploy the Render service so API latency, cold-start, and E2E tests can be measured and run.
2. **PostgreSQL required for local E2E:** Express backend calls `prisma.$connect()` on start. No local PostgreSQL available. E2E/A11Y cannot run locally.
3. **Production query plans:** No Supabase access locally; composite indexes (`Expense(groupId, deletedAt, reversedAt)`, `Payment(settlementId, status)`, `Notification(userId, read, createdAt)`) require `EXPLAIN` on production data before adding.
4. **E2E suite cannot validate:** Route references updated to current Express routes, but cannot be validated without a live backend.

---

## 10. Exact Release Checklist

**Pre-release (must complete before deploy):**

- [ ] Deploy Render backend: set `DATABASE_URL` (Supabase Session pooler, port 5432), `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `FRONTEND_URL`, `RESEND_API_KEY`, `NODE_ENV=production`
- [ ] Backend build: `cd backend && npm install && npx prisma generate && npm run build`
- [ ] Backend start: `npx prisma migrate deploy && npm start` — verify `/health` returns 200
- [ ] Frontend: `npm install && npm run build && npm run lint && npm run test:unit`
- [ ] Deploy frontend to Vercel (Vite preset; leave `VITE_API_BASE_URL` unset for same-origin rewrites)
- [ ] Verify login, refresh, and all mutation forms work end-to-end against deployed backend
- [ ] Execute Playwright E2E and A11y suites against deployed backend — **must pass before release**

**Do not:**
- [ ] Commit `.env`, secrets, or database credentials
- [ ] Modify both FastAPI and Express backends — only `backend/src/` is deployed
- [ ] Run `prisma migrate deploy` against production without reviewing migrations
- [ ] Merge or deploy this branch without explicit approval

---

## 11. Release Recommendation

**DO NOT RELEASE YET.**

The code changes are complete and all executable tests pass (frontend + backend typecheck, lint, build, 18 unit tests, 30 backend tests). However, the Playwright E2E and Accessibility test suites **cannot execute** because the backend requires PostgreSQL and is not deployed. Per the release criteria ("Only mark SubTrack release-ready when the relevant tests have actually executed successfully"), SubTrack is **not release-ready** until:

1. The Render backend is deployed and healthy (`GET /health` returns 200)
2. `npm run test:e2e` and `npm run test:a11y` pass against the deployed backend

Once those conditions are met, the code on `performance/subtrack-speed` is ready for review, merge, and deploy.
