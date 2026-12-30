# SubTrack 2.0 — Smart Expense Experience Report

Date: 2026-12-30
Branch: `freebuff/b178db8779ef98a6348db083`
Status: implementation complete in the working tree; not committed, merged or deployed.

## 1. Initial architecture findings

- **Frontend:** React 19 + Vite + TypeScript + Tailwind 4. Add Expense lives in `src/features/member/AddExpensePage.tsx` and already supports equal, percentage, exact and shares splits with integer-paise helpers in `src/utils/money.ts`. Expense details are in `src/features/member/ExpenseDetailPage.tsx`.
- **Backend:** Express + Prisma on PostgreSQL. Expense creation is in `backend/src/routes/expenses.ts`; balance and settlement calculations are in `backend/src/services/financialEngine.ts` and consume `Expense.amount`, `ExpenseShare` rows and payer/settlement rows. The unused FastAPI code was not modified.
- **Splitting model:** `Expense.splitMethod` used `EQUAL | CUSTOM | PERCENTAGE | EXACT | SHARES`; there were no item tables. Shares already use integer paise (`BigInt` columns with `amountPaise` and a `Decimal` compatibility `amount` field).
- **Uploads:** Existing upload helpers in `backend/src/services/files.ts` store files in Supabase private buckets and return signed URLs. Receipt OCR does not need persistence, so it uses memory-only Multer uploads and never writes to storage.
- **Auth:** JWT access tokens + cookie refresh; `authenticate` middleware validates the user. Group membership is checked per route with `GroupMember`.
- **Notifications:** `Notification` rows existed with only `userId`, `title`, `body`, `type`, `relatedId`, `read`, `createdAt`. Routes only supported list/count/read/read-all. There was no Supabase Realtime or WebSocket integration in the app, so polling is used.
- **Preferences:** Profile settings include `pushNotifications`, `emailNotifications`/summaries and `notifySettlementReminders`. In-app notifications are stored independently from browser push permission.
- **Testing:** Backend uses `node:test` + `tsx --test`, with `replaceMethod` stubs on Prisma models. Frontend uses Vitest. Playwright/browser tooling was unavailable in this sandbox (cloud browser unavailable; local Chromium missed `libglib`).

## 2. Implementation summary

### Feature 1 — Receipt Scanning with OCR

- Added **Scan Receipt** to Add Expense (`ReceiptScanDialog`): mobile camera input (`capture="environment"`), image upload, preview, replace, remove, scan progress, error state, and editable review screen.
- Backend `POST /receipts/scan` uses authenticated, per-user rate-limited Multer memory uploads. It validates MIME type, magic bytes (PNG/JPEG/WebP), configurable size limit, and runs `tesseract.js` lazily. Images are processed in memory and never persisted. No expense is created by scanning.
- Pure parser `backend/src/services/receiptParser.ts` extracts merchant, date, total, tax, subtotal, currency, item names/prices/quantities and reports warnings. It never invents missing values: missing total/date/items remain null and show warnings. It reports reconciliation mismatches and low confidence.
- Review screen lets users correct merchant, date, title, total, tax, category and items/prices before applying to the expense form. Applying fills the form (and switches to item split when items exist) but never saves automatically. Backend expense idempotency key remains the duplicate-submission guard for expense creation.

### Feature 2 — Item-Level Expense Splitting

- Added `ITEM` split method to backend and frontend.
- Backend `backend/src/services/itemSplit.ts` computes everything in integer paise:
  - Each item is split equally among assigned members by default.
  - Optional explicit per-member item shares must sum exactly to the item total.
  - Tax, tip and additional charges are allocated proportionally to member item value with `distributePaise` largest-remainder rounding.
  - Discount is allocated proportionally the same way and cannot exceed the item subtotal.
  - Members are sorted by ID before remainder allocation so results are deterministic.
  - Final shares always sum exactly to the final total.
  - Invalid/duplicate/out-of-group members, non-positive quantities/prices, negative charges and invalid percentages are rejected with 400 errors.
- Schema: new `ExpenseItem` and `ExpenseItemAssignment` tables; nullable charge fields on `Expense` (`subtotalPaise`, `taxPaise`, `discountPaise`, `tipPaise`, `additionalChargePaise`). Existing expenses have nulls and are unchanged.
- Expense creation writes expense, shares, payers, items and assignments in the existing Prisma transaction. The balance/settlement engine still reads `amount` and `shares` only, so existing settlement logic is preserved.
- PATCH rejects split-affecting edits and `ITEM` transitions for item-level expenses; metadata edits (title/date/category/description) remain allowed.
- UI: “By Item” option in Add Expense with add/edit/remove/duplicate item, quantity, unit price, multi-member assignment, charge inputs, proportional calculation note, subtotal/tax/tip/extra/discount/final total breakdown, validation messages, and visible member share reconciliation. Expense Detail now shows items, assignments, charges and item-level split label.

### Feature 3 — Centralized Notification Centre

- Extended `Notification` with `eventType`, `actionUrl`, `groupId`, unique `dedupeKey`, and indexes.
- Rewrote `backend/src/services/notifications.ts`:
  - `createNotification` persists event metadata and uses the unique `dedupeKey` to prevent duplicates; on `P2002` it returns the existing row (safe retry).
  - `settlement_reminder` notifications respect `notifySettlementReminders`. In-app notifications (including when `pushNotifications` is false) remain stored as history; browser push and weekly email summaries are not sent by this change.
  - Helpers cover group invitation/added to group, member joined, expense added/updated/deleted, recurring expense created, payment submitted/confirmed/rejected, security event, welcome, and a legacy payment-requested helper.
  - Notification side effects run only after the underlying transaction succeeds; route-level try/catch prevents a notification failure from breaking the completed financial operation. No notifications are created on failed operations.
- Wired events into expenses (create/update/delete/reverse), groups (create/add/remove), settlements (report/confirm/reject and netted reports), auth (welcome and password-reset security event), member and admin subscription renewals (recurring expense created), and admin legacy renewal.
- Notification routes now support type/event filters, `unreadOnly`, limit/offset, `unread_count` in list response, unread-count endpoint, mark one read, mark all read, and delete/dismiss. Every query scopes by `req.user.id`. `actionUrl` is sanitized to `/member/...` and cleared when the notification’s group is not an active membership.
- Frontend: `NotificationContext` loads notifications for the signed-in user, polls every 60 seconds only while the tab is visible, refreshes on visibility return, and exposes optimistic mark-read, mark-all and dismiss with rollback on failure.
- Header `NotificationBell`: unread badge, dropdown with recent notifications, unread indicators, event icons, relative timestamps, mark all read, dismiss, retry/error/empty/loading states, and click-through to authorized destinations.
- Dedicated `/member/notifications` page: filter tabs by type, grouped history (Today/Yesterday/This week/Earlier), unread markers, mark one read, mark all read, dismiss, refresh, loading/error/empty states.
- Admin/member header includes the bell; existing profile theme toggle untouched.
- Mock client updated for the new notification API (not used as real data in production); `scanReceipt` in mock mode clearly errors because OCR requires the backend.

## 3. Files modified / added

### Modified
- `backend/package.json`, `backend/package-lock.json` — added `tesseract.js@^6.0.1`.
- `backend/prisma/schema.prisma` — `SplitMethod.ITEM`, expense charge fields, item models, notification fields/indexes.
- `backend/src/config/env.ts` — OCR size/rate-limit config.
- `backend/src/index.ts` — mount `/receipts`.
- `backend/src/routes/expenses.ts` — item split create/detail/PATCH guards, expense notifications.
- `backend/src/routes/notifications.ts` — filters, unread count, delete, authorization sanitization.
- `backend/src/services/notifications.ts` — dedupe, preferences, event helpers.
- `backend/src/routes/groups.ts`, `auth.ts`, `settlements.ts`, `subscriptions.ts`, `adminSubscriptions.ts`, `admin.ts` — event notification wiring.
- `src/App.tsx` — provider and `/member/notifications` route.
- `src/components/layout/AppHeader.tsx` — notification bell.
- `src/context/AuthContext.tsx` — global unread count and logout reset.
- `src/features/member/AddExpensePage.tsx` — scan button, receipt apply, item split editor and preview.
- `src/features/member/ExpenseDetailPage.tsx` — item/charge breakdown.
- `src/services/apiClient.ts` — item payload, OCR scan, notification list/count/delete/normalization.
- `src/services/mockClient.ts`, `src/types/domain.ts` — type and mock support.

### Added
- `backend/prisma/migrations/20261231000000_v2_smart_expense/migration.sql`
- `backend/src/services/itemSplit.ts` + `itemSplit.test.ts`
- `backend/src/services/receiptParser.ts` + `receiptParser.test.ts`
- `backend/src/routes/receipts.ts` + `receipts.test.ts`
- `backend/src/services/notifications.test.ts`
- `backend/src/routes/notifications.test.ts`
- `src/utils/itemSplit.ts` + `itemSplit.test.ts`
- `src/context/NotificationContext.tsx`
- `src/components/layout/NotificationBell.tsx`
- `src/features/member/NotificationCentrePage.tsx`
- `src/features/member/ReceiptScanDialog.tsx`
- `SUBTRACK_V2_SMART_EXPENSE_REPORT.md` (this report; reports are gitignored, use `git add -f` if committing later)

## 4. Database schema and migration changes

Migration directory: `backend/prisma/migrations/20261231000000_v2_smart_expense/migration.sql`.

- Adds enum value `ITEM` to `SplitMethod`.
- Adds nullable `Expense` columns in paise: `subtotalPaise`, `taxPaise`, `discountPaise`, `tipPaise`, `additionalChargePaise`.
- Creates `ExpenseItem` (`id`, `expenseId`, `name`, `quantity`, `unitPricePaise`, `totalPaise`, `sortOrder`, timestamps) with index on `expenseId` and cascade FK to `Expense`.
- Creates `ExpenseItemAssignment` (`id`, `expenseItemId`, `memberId`, `sharePaise`) with unique `(expenseItemId, memberId)` and FKs to item and group member.
- Adds `Notification` columns: `eventType`, `actionUrl`, `groupId`, unique `dedupeKey`; indexes on `(userId, read)`, `(userId, createdAt)`, `(userId, eventType)`.
- All changes are additive and nullable; existing expenses and notifications are not rewritten.

The migration has **not** been applied to any database. Prisma Client was regenerated locally only.

## 5. API endpoints added or modified

- `POST /receipts/scan` (new, auth + per-user OCR rate limit): multipart field `receipt`; validates MIME + magic bytes + configurable max size; returns `{ receipt, meta }`; 415 unsupported, 413 oversized, 422 unreadable, 502 OCR failure. No storage write and no expense write.
- `POST /expenses` (modified): `splitMethod: "ITEM"` with `items[]` (`name`, `quantity`, `unitPrice`, `assignments[{ memberId, share? }]`) and optional charges `taxAmount`, `discountAmount`, `tipAmount`, `additionalCharge` or percentage fields. Server calculates total and shares in paise; client `amount` is ignored for ITEM.
- `GET /expenses/:expenseId` (modified): detail include now returns items with assignments and charge fields.
- `PATCH /expenses/:expenseId` (modified): rejects changing split fields on ITEM expenses and rejects switching to/from ITEM; metadata edits allowed.
- `GET /notifications` (modified): optional `type`, `eventType`, `unreadOnly`, `limit`, `offset`; returns `{ notifications, total, unread_count }`; sanitizes `actionUrl` against active group membership.
- `GET /notifications/unread-count` (existing, now consistent user-scoped count).
- `PATCH /notifications/:notificationId/read` (modified): user-scoped update, 404 when not owned/invalid.
- `PATCH /notifications/read-all` (modified): user-scoped.
- `DELETE /notifications/:notificationId` (new): user-scoped dismiss, 404 when not owned/invalid.

Other routes (groups, settlements, auth, subscriptions) emit notifications but their request/response contracts are unchanged.

## 6. Security considerations

- OCR route requires authentication, has its own rate limiter keyed by authenticated user, validates MIME and actual file signature, enforces configurable size limit, processes in memory only, does not save receipts, and does not expose storage URLs. Errors are generic.
- Expense creation re-validates all item assignments and payer/participant IDs against active group members on the backend. Frontend totals are never trusted for ITEM mode; backend recalculates using integer paise.
- Notification endpoints always scope queries by the authenticated user. Delete/mark-read use `updateMany`/`deleteMany` with `{ id, userId }`. Notification `actionUrl` is restricted to `/member/...` and stripped if the referenced group is not an active membership; the frontend also checks the path prefix before navigating.
- Dedupe keys prevent duplicate notifications on retries; notification creation runs after successful transactions and errors are caught so core operations are not rolled back by notification failures.
- No production credentials, secrets, migrations or unrelated features were touched. Existing auth, membership and Super Admin protections remain in place.

## 7. Financial correctness verification

- All item split math uses integer paise and the existing `distributePaise` largest-remainder method.
- Automated tests verify:
  - Restaurant example (Pizza/Burger/Drinks/Fries) yields A=450, B=250, C=150 for total 850.
  - Tax/tip/discount/additional charge allocations reconcile exactly to the total.
  - Percentage charge inputs calculate expected paise.
  - Rounding remainders are deterministic across repeated calculations.
  - Partial assignments charge only assigned members.
  - Explicit per-item share overrides must sum to the item total.
  - Invalid group members, negative charges, invalid quantities and oversized discounts are rejected.
  - Frontend preview matches backend rules and reconciles to the final total.
- Existing settlement tests and financial engine tests still pass, confirming balance/settlement behaviour was not broken.

## 8. Test results

Executed successfully:

- Backend TypeScript: `cd backend && npx tsc --noEmit` — passed.
- Backend tests (final combined run): **38 tests, 38 passed, 0 failed** across 8 test files:
  - `src/services/itemSplit.test.ts` — 7 passed (equal/item split, charges, percentage, rounding, partial assignment, overrides, invalid inputs).
  - `src/services/receiptParser.test.ts` — 5 passed (extraction, missing fields, unreadable receipt, reconciliation warning, date/currency formats).
  - `src/routes/receipts.test.ts` — 6 passed (valid scan/no expense write, duplicate scans, MIME + spoofed content, oversized, unreadable + OCR failure, auth required).
  - `src/services/notifications.test.ts` — 7 passed (metadata storage, dedupe/P2002, reminder preference vs in-app, per-recipient dedupe, payment mapping, failure propagation).
  - `src/routes/notifications.test.ts` — 6 passed (scoping, unread count, type filter rejection, ownership on read, read-all scoping, delete scoping).
  - `src/routes/settlements.test.ts` — 4 passed (existing settlement/payment protection tests with notifications enabled).
  - `src/financialEngine.test.ts` — existing suite passed.
  - `src/services/subscriptionService.test.ts` — 2 passed.
- Frontend build: `npm run build` (`tsc -b && vite build`) — passed.
- Frontend lint: `npm run lint` — 0 errors, 92 warnings (mostly pre-existing; no failures).
- Frontend focused unit tests: `npx vitest run src/utils/itemSplit.test.ts` — **3 tests passed**.

Not executed / could not execute:

- Playwright end-to-end tests and browser visual verification: no usable browser in the sandbox (cloud browser unavailable; local Chromium lacks `libglib`). No screenshots were captured for the new UI. The receipt dialog, item editor, notification bell and notification page have not been visually checked in a running browser.
- Real Tesseract OCR against real receipt photos: not executed here (route tests use an injected recognizer). Tesseract will download/load English trained data at runtime and needs verification in deployment.
- Full frontend test suite was not run; only the new focused util test was executed, along with build and lint.
- Live database migration/API integration against PostgreSQL was not executed (no production credentials, no migrations allowed).

## 9. Screenshots

No screenshots of the new interfaces are included because browser/Playwright tooling was unavailable. Existing audit images under `screenshots/audit-*.png` are unrelated pre-existing untracked artifacts and must not be committed.

## 10. Known limitations

- **Notifications realtime:** polling every 60 seconds while visible is used; there is no WebSocket/Supabase Realtime. Polling is a fallback, not instant delivery.
- **Notification events not triggered by existing logic:** there is no scheduler for settlement reminders or “payment requested” events from the current netted settlement flow. The service supports `settlement_reminder` preference checks and a legacy `notifySettlementCreated` helper, but no new scheduler was added. Weekly email summaries and browser push sending were not implemented; `pushNotifications` remains separate from in-app history.
- **Recurring expenses:** notifications are created for member/admin renewal routes and admin manual renewal; automatic scheduled renewal jobs outside those routes are not present in the codebase.
- **OCR accuracy:** parsing is heuristic and depends on receipt layout/language. It never fabricates missing values and warns on low confidence; users must review and correct data. Tesseract runtime data download and memory/cpu cost should be verified on Render.
- **Receipt duplicates:** scanning is in-memory and idempotent in output, but there is no server-side receipt fingerprint store; duplicate expenses are prevented only by the existing expense Idempotency-Key and user review.
- **Item editing:** item-level expenses cannot be edited for split/amount after creation; metadata edits only, otherwise delete and recreate. Per-member manual item share overrides are supported by the backend API (`assignments[].share`) and engine, but the current UI exposes equal-within-item assignment only; proportional charge allocation is automatic.
- **Charges in UI:** Add Expense UI edits fixed charge amounts (₹); backend also accepts percentage charge fields (`taxPercent`, `discountPercent`, `tipPercent`), not exposed as percent inputs in the UI. OCR tax is applied as a fixed amount.
- **Mock mode:** `VITE_USE_MOCK=true` has basic notification support but OCR scanning and item split creation require the real backend.

## 11. Deployment instructions

1. Back up the database, then apply the additive migration in a non-production environment first:
   - From `backend/`: `npx prisma migrate deploy`
   - The migration folder is `backend/prisma/migrations/20261231000000_v2_smart_expense/`.
   - Do not use production credentials for tests. If the migration fails, fix the DB URL/permissions before retrying; do not reset the database.
2. Install backend dependencies from the lockfile (`npm ci` in `backend/`) so `tesseract.js` is present in `backend/node_modules`. Re-run `npx prisma generate` if the deployment pipeline does not generate automatically.
3. Optional OCR environment variables on the backend (Render):
   - `OCR_MAX_FILE_SIZE` (bytes, default `5242880` = 5MB)
   - `OCR_RATE_LIMIT_WINDOW_MS` (default `600000` = 10 minutes)
   - `OCR_RATE_LIMIT_MAX` (default `10` scans per window per user)
   - Ensure the runtime has enough memory/CPU for Tesseract workers and can download/cache `eng` language data. `backend/package.json` includes the dependency; no paid OCR API is used.
4. Rebuild and redeploy the frontend (Vercel) from the updated branch after review. No new frontend build-time env vars are required beyond existing `VITE_API_BASE` / mock settings.
5. Verify after deploy: scan a real receipt, review/apply, create an item-split expense, open the expense detail, confirm the bell unread count and notifications page/click-through, and check group isolation with a second user.
6. Rollback plan: the schema changes are additive/nullable; application rollback is safe before ITEM expenses are created. If ITEM expenses exist, keep the migration applied; do not run destructive rollback that drops item rows.

No commit, merge or deploy was performed. Awaiting explicit approval before committing or pushing.
