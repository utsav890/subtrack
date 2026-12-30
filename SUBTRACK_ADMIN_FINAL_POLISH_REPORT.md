# SubTrack Admin Dashboard Final Polish Report

Date: 2026-12-29
Scope: focused refinement of the existing Admin Dashboard. No redesign. Existing routes, auth, calculations and navigation are preserved.

## 1. Platform Analytics

- Added a Y-axis with 5 value ticks. The scale uses a rounded maximum and compact Indian currency labels (₹1K, ₹1L, etc.).
- Added two bar series: Expense volume (lime accent) and Confirmed payments (neutral). A legend explains the bars.
- Zero-activity periods now draw a small baseline bar. They are clearly different from missing history.
- Missing history: each monthly and daily bucket has a `hasData` flag from the backend. Buckets that end before the first recorded platform activity show a dashed "No data" slot and a "—" label.
- Selecting any bar group shows exact values for that period: expense volume and count, confirmed payments and count, new users, new groups, transactions, and change versus the previous period.
- Month-over-month and period-over-period percentage changes are shown when valid. A zero prior value shows "New" (or "0%" when both are zero). A missing prior period shows no change.
- User, group and transaction trend rows now show the period total, the change badge and per-period bars. Missing bars are dashed.
- Reporting-period selector: 7D, 30D, 6M, 12M and Custom (month range). 6M is the default. The frontend uses one dashboard request for all ranges; 7D/30D use daily buckets returned with the dashboard response.
- Custom range uses start and end month inputs limited to the 12 returned months. An invalid range shows a clear message.
- The analytics card states: "Selected period only. Lifetime totals are in the KPI cards above." The KPI section is labelled "Lifetime Totals".

## 2. Duplicate actions removed

- "View as Member" now appears only once, in the dashboard heading actions.
- The System Status card shows "Current Mode" with the current role (Admin or Member). The duplicate button is removed.

## 3. KPI terminology

| KPI label | Backend meaning | Note shown |
| --- | --- | --- |
| Expense Volume | Sum of valid expenses (`deletedAt: null`, `reversedAt: null`) | Valid expenses, all time |
| Total Users | All user accounts | N with active group membership |
| Active Groups | Groups with at least one ACTIVE member | With active members, N total |
| Total Expenses | Count of valid expenses | Valid expenses only, not reversed |
| Outstanding Balances | Sum of unsettled member balances from the financial engine | Unsettled member balances |
| Settlement Volume | Sum of CONFIRMED payments only | Confirmed payments only |
| Pending Settlements | Open netted settlement pairs | Open settlement pairs |
| Completed Settlements | Settlement records with status COMPLETED | Completed settlement records |
| Active Subscriptions | Subscription records with `isActive: true` | N pending cycles |

## 4. Admin Attention Centre

- Items are sorted by priority: Suspended accounts (danger), Pending settlements (warning), Pending feedback (accent), Pending billing cycles (accent).
- Each item uses the real backend count and links to its management page (`/admin/users`, `/admin/settlements`, `/admin/feedback`, `/admin/subscriptions`).
- Added a loading state with placeholder rows. Added the existing empty state ("No items need attention right now.").
- No fabricated alerts. Items with a zero count are hidden.

## 5. Date filtering

- Reporting-period selector in Platform Analytics: 7 days, 30 days, 6 months, 12 months, custom month range.
- Lifetime KPIs are clearly separated from period analytics.
- Range changes are client-side and animate smoothly. They do not trigger new API requests.

## 6. Financial correctness audit

Verified and fixed:

- **Expense volume includes valid expenses only.** Both the KPI and analytics query valid expenses with `deletedAt: null` and `reversedAt: null`, attributed by expense date. Reversed and deleted expenses are excluded.
- **Settlement volume includes confirmed payments only.** Defect found: the dashboard KPI summed all settlement rows (including pending and partial), and monthly analytics summed all settlement rows. Fixed: the KPI and analytics now sum `Payment` rows with `status: 'CONFIRMED'` only. Analytics attributes each payment by `confirmedAt`, falling back to `paidAt` when `confirmedAt` is null. The `GET /admin/dashboard` response keeps `settlementVolume` and `confirmedPaymentVolume` equal to the same confirmed-payment sum.
- **No settlement is counted as a new expense.** Expense volume reads only the `Expense` table. Settlement/payment volume reads only the `Payment` table. The two values are displayed separately and never added together.
- **No duplicate payment counting.** Each payment row has a unique id and can count once per bucket. The dashboard sums payments directly; it does not also sum settlement amounts. Idempotency keys on payment creation prevent duplicate rows.
- **Partial and reversed payments.** A partial settlement with confirmed payments counts only the confirmed payment amounts (each confirmed payment once). Pending, awaiting-confirmation and rejected payments are excluded. The schema has no separate reversed payment status; rejected payments are excluded and reversed expenses (`reversedAt`) are excluded from expense volume.
- **KPI totals reconcile with backend records.** Total Expenses and Expense Volume use the same expense filter. Settlement Volume uses the confirmed-payment aggregate. Pending Settlements uses the open netted settlement count. Completed Settlements uses `status: COMPLETED` settlement records.
- **Missing vs zero.** The backend computes the earliest recorded activity from valid expenses, confirmed payments, users and groups. Buckets that end before it return `hasData: false`. Later buckets with no activity return real zeros with `hasData: true`.

Backend changes:

- `backend/src/services/dashboardAnalytics.ts`: confirmed-payment analytics, `hasData`, daily buckets (`getAdminDailyAnalytics`, 60-day window), shared pure aggregation.
- `backend/src/routes/admin.ts`: dashboard now uses confirmed payments for `settlementVolume`, drops the all-settlement aggregate, and returns `analyticsDaily` with the existing `analytics`.
- `src/services/mockClient.ts`: mock dashboard returns confirmed-payment settlement volume and empty `analyticsDaily`.

## 7. Motion

- Uses existing `framer-motion` (Motion for React). No new dependencies.
- KPI entrance animation and value count-up remain.
- Chart bars animate height on range change. Selected detail and range changes fade and slide slightly.
- Range buttons and quick actions give small tap feedback.
- All motion respects `prefers-reduced-motion`.

## 8. Tests and checks

- Frontend `npm run build` (`tsc -b && vite build`): passed.
- Frontend `npx vitest run src/features/admin/AdminDashboardPage.test.tsx`: 7 passed.
  - Covers two-column KPI grid, lifetime label, terminology note, attention counts and links, single View as Member button, Current Mode, verified health status, loading states, range switching (7D/30D/6M) without extra requests, interactive bar selection with exact values and MoM change, real zero vs missing history, custom range and invalid range, empty states.
- Backend `npx tsc --noEmit`: passed.
- Backend `npx tsx --test src/services/dashboardAnalytics.test.ts`: 8 passed.
  - Covers month and day buckets, input bounds, separate expense/confirmed-payment sums, partial confirmed payments counted once, missing history flag, empty rows, negative amounts ignored, daily aggregation.
- Visual browser check was not done. The sandbox has no working browser environment.

## 9. Remaining issues

- The backend changes must be deployed before the production dashboard shows `analyticsDaily`, `hasData`, and confirmed-payment-based settlement volume. Until then, 7D/30D show a "not available" message and history flags default to present.
- Existing databases may have confirmed payments without `confirmedAt`. Analytics falls back to `paidAt` for those rows.
- Custom range is month-based inside the 12 returned months. Daily ranges use a 60-day window (enough for 30 days plus a prior 30-day comparison).
- Pending Settlements shows the count of open netted settlement pairs, not raw settlement rows. Completed Settlements shows settlement records with status COMPLETED.
- No commit, merge or deploy was made. Changes are uncommitted in the workspace.
