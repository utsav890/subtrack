# SubTrack Admin Dashboard UI/UX Upgrade Report

Date: 2026-12-29
Scope: Member pages unchanged. Admin dashboard page and admin dashboard data only.

## UI changes

1. KPI grid
   - Replaced the vertical stack and hero card with one responsive grid: 2 columns on mobile, 3 columns on small screens and up.
   - Cards: Expense Volume, Total Users, Active Groups, Total Expenses, Outstanding Balances, Settlement Volume, Pending Settlements, Completed Settlements, Active Subscriptions.
   - Expense Volume stays prominent: it spans both mobile columns and uses a larger value and a lime ring.
   - All cards use the same icon box size, padding, label style, value style and row height.
   - Currency values use the existing `formatCurrency` helper (integer paise safe formatting).

2. Platform Analytics
   - New `Platform Analytics` card with a `3M / 6M / 12M` range selector. The selector filters the 12 months already loaded. It does not send new API requests.
   - Monthly expense volume and settlement volume bars. Expense and settlement volume are shown as separate series from separate tables, so they are not double counted.
   - Mini trend rows for new users, new groups and monthly transaction counts.
   - Values are shown in the legend, bar tooltips and a screen-reader list.
   - If the server does not return analytics data, the card shows a clear message. It does not fabricate trends.

3. Recent Activity
   - One list of uniform rows with an icon, main line, detail line, amount and status badge.
   - Settlements show `payer → recipient`, the expense title, group name, date and status.
   - Expenses show the title, `Paid by <name>`, group name and date.
   - Expense rows open `/admin/expenses`. Settlement rows open `/admin/settlements`.
   - Added a `View All` link to `/admin/expenses`.

4. Quick Actions
   - Replaced the large vertical cards with compact horizontal rows.
   - Kept Manage Users, Manage Groups and All Expenses.
   - Added Settlements and Feedback shortcuts because those admin pages already exist.
   - All links use the existing routes and stay inside the existing `AdminRoute` guard.

5. Admin Attention Centre
   - Shows pending feedback (open or in-progress), pending settlements and suspended accounts when the count is above zero.
   - Each item links to `/admin/feedback`, `/admin/settlements` or `/admin/users`.
   - Shows "No items need attention right now." when every count is zero.
   - Unresolved reports and failed operations are not shown because the backend has no data model or endpoint for them.

6. System Status
   - Shows app version and build date, backend availability, database connectivity, last health-check time and admin mode.
   - Backend and database status come from a new authorized `GET /admin/health` check. The check runs once with the dashboard load.
   - `Operational` appears only when the health check returns `status: ok` and `database: connected`. A failed check shows `Unavailable`. A failed database check shows `Degraded`.
   - The admin mode row keeps the existing View as Member action.

7. Motion and accessibility
   - KPI cards stagger in. Metric values count up when data loads. Charts animate bar heights. Quick actions use subtle tap feedback. Backend status changes fade in.
   - All of these respect `prefers-reduced-motion` through `useReducedMotion`.
   - There are no continuous animations.
   - Range buttons use `aria-pressed`. Trend bars are hidden from screen readers and paired with text values. Chart values have a screen-reader list. Icon-only decoration uses `aria-hidden`. Links and buttons keep a minimum touch height of 44px (`min-h-11`).

8. Responsive behaviour
   - Uses `min-w-0` on grid and card containers to stop horizontal overflow.
   - The 12-month chart scrolls inside its own card when needed; the page does not scroll sideways.
   - Reduced vertical spacing, compact card padding and short list rows.
   - Main content stays inside `AppShell` safe-area padding. Mobile bottom navigation is member-only, so it was not changed.

## Components and files modified

Frontend:
- `src/features/admin/AdminDashboardPage.tsx` — rewritten dashboard page.
- `src/features/admin/AdminAnalytics.tsx` — new analytics card and chart.
- `src/features/admin/AdminDashboardPage.test.tsx` — new tests.
- `src/services/apiClient.ts` — `adminDashboard({ months })` query support and new `adminHealthCheck()`.
- `src/services/mockClient.ts` — matching mock dashboard fields and mock health check.

Backend:
- `backend/src/routes/admin.ts` — dashboard returns `pendingFeedback`, `suspendedUsers`, `analytics` and `recentSettlements`. New `GET /admin/health` behind the existing Super Admin guard.
- `backend/src/services/dashboardAnalytics.ts` — new monthly analytics service using integer paise totals.
- `backend/src/services/dashboardAnalytics.test.ts` — new service tests.
- `backend/package.json` — added the new test file to the backend `test` script.

No financial, settlement, authorization or member logic was changed. No new dependencies were added.

## API changes

1. `GET /admin/dashboard?months=12`
   - Authorization: unchanged. Still requires an authenticated Super Admin.
   - `months` is optional and limited to 1–12 (default 6).
   - Adds to `stats`: `pendingFeedback`, `suspendedUsers`.
   - Adds `analytics`: array of monthly buckets `{ month, expenseVolume, expenseCount, settlementVolume, settlementCount, newUsers, newGroups, transactionCount }`.
   - Adds `recentSettlements`: latest 5 settlement rows with member names, group name, expense title, amount, date and status.
   - Existing fields are unchanged.

2. `GET /admin/health`
   - Authorization: requires an authenticated Super Admin.
   - Runs `SELECT 1` against the database.
   - Returns `{ status: 'ok' | 'degraded', database: 'connected' | 'unavailable', timestamp }`.

Request usage: the dashboard now makes 2 requests (dashboard + health check) instead of 5. The range selector makes no extra requests.

Analytics sources:
- Expense volume and count: valid expenses (`deletedAt: null`, `reversedAt: null`), bucketed by expense `date` in UTC.
- Settlement volume and count: settlement rows, bucketed by `createdAt` in UTC. These are never added to expense volume.
- User growth and group growth: rows bucketed by `createdAt` in UTC.
- Transaction count: expense count + settlement count.

## Responsive testing

- Frontend build and unit tests were run in the sandbox.
- No browser or device testing was done. The sandbox has no working browser.
- Layout was checked in code: 2-column mobile grid, 3-column desktop grid, internal chart scroll, `min-w-0` overflow guards, touch target sizes.
- The user should check `/admin/dashboard` on a narrow Android screen and on desktop, in light and dark themes.

## Accessibility checks

- Heading structure uses `h2` inside cards and the existing `h1` page heading.
- Range selector is a labelled button group with `aria-pressed`.
- Charts use `role="img"` with a label plus a screen-reader list of real values.
- Status changes and metric loading respect reduced motion.
- Touch targets use `min-h-11` for activity rows, attention links and quick actions.
- No browser accessibility scan (for example axe) was run because no browser was available.

## Test results

- Frontend `npm run build` (`tsc -b && vite build`): passed after a type fix for motion variants.
- `npx vitest run src/features/admin/AdminDashboardPage.test.tsx`: 4 tests passed.
  - KPI grid, attention links, activity rows, quick links and verified Operational status.
  - Failed health check shows Unavailable and never shows Operational.
  - Range selector changes the chart without extra API requests.
  - Honest empty states for no alerts and no analytics.
- Backend `npx tsc --noEmit`: passed.
- `npx tsx --test src/services/dashboardAnalytics.test.ts`: 4 tests passed (month buckets, month limit, separate sums with no double counting, zero rows).
- Pre-existing `src/features/member/SettlementPage.test.tsx` unhandled error was not touched.

## Remaining limitations

- The backend changes are in the working tree and not deployed. Until the backend is deployed, the dashboard shows zero attention counts, no analytics and backend status `Unavailable`. It does not show false data.
- No database health check existed before. This change adds an authorized admin health endpoint. The public `/health` endpoint was not changed.
- Unresolved reports and failed operations are not shown because no backend data or endpoint supports them.
- Analytics month buckets use UTC calendar months. The member Monthly Activity Summary uses local timezone boundaries. Admin totals cover all groups, so the two views can differ at month edges.
- Settlement volume comes from settlement rows, matching the existing Settlement Volume KPI. Confirmed payment volume is still returned by the backend but is not shown as a separate KPI.
- No visual browser review was done.
