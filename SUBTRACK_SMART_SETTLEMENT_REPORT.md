# SubTrack — Smart Settlement Grouping Report

Date: 2026-12-30
Backend: Express + Prisma (FastAPI backend untouched)
Status: Implemented and checked. No commit, merge or deploy done.

## 1. Summary

Smart Settlement Grouping now combines all open obligations between the same two group members into one consolidated settlement. Opposite-direction obligations between the same pair are netted with integer paise arithmetic. Obligations from different groups are never combined. The existing payment report → creditor confirm/reject workflow is preserved. Clicking **Settle** opens a confirmation dialog and does **not** mark any payment or settlement as completed.

## 2. What Was Already Present

- Netting engine: `backend/src/services/financialEngine.ts` (`calculateNettedPairSettlements`) netted open settlements per `(groupId, unordered member pair)` in paise.
- DB service: `backend/src/services/settlementNetting.ts` loaded open settlements, allocated a reported net payment FIFO across forward rows inside a `Serializable` transaction, and completed mutual pairs only after creditor confirmation.
- Route: `POST /settlements/:groupId/report-netted-payment` already existed with idempotency key support.
- `GET /groups/:groupId` already returned `nettedSettlements`, `pairwiseBalances`, `balances`, `totalExpenses`.

## 3. Implementation Details

### Backend

- `financialEngine.ts`
  - Added `expenseAmountPaise` to `RawSettlementForNetting` and breakdown items.
  - Added `NettedPaymentStatus` (`UNPAID`, `PARTIAL`, `AWAITING_CONFIRMATION`, `PAID`) and `nettedPaymentStatusFor`.
  - Breakdown rows now carry: expense title, expense date, original expense amount, debtor share (original + confirmed + remaining + pending), direction (`FORWARD` / `OFFSET`), and payment status.
- `settlementNetting.ts`
  - Loads `expense.amount` and maps it to `expenseAmountPaise`.
  - DTO breakdown now includes `expenseAmount`, `originalAmount`, `confirmedAmount`, `remainingAmount`, `pendingAmount`, `paymentStatus`.
- Existing financial calculations were **not** replaced or duplicated. Netting continues to use `calculateNettedPairSettlements`, `calculateSettlementStatus`, and `recordTransaction` / `recordPaymentReportedLedger`.
- Existing gaps closed at DTO/UI level only: no new balance formula was introduced.

### Frontend

- `src/components/ui/NettedBreakdown.tsx`
  - Expandable breakdown now shows each obligation: description, date, original expense amount, debtor's outstanding share, payment status (Unpaid / Partially paid / Awaiting confirmation / Settled).
  - Forward total, offset total, consolidated amount, and a reconciliation check message: "Breakdown totals match the consolidated amount."
- `src/components/ui/NettedSettlementConfirmDialog.tsx` (new)
  - Confirmation dialog shows debtor, creditor, total amount, group, obligations included, payment method, amount (defaults to remaining payable), optional reference/note, UPI link when available.
  - Shows a warning and disables confirm when the balance is already awaiting confirmation.
  - Disables confirm while submitting to prevent double submission and sends one idempotency key per dialog session.
  - Explains that reporting does not complete the settlement; the creditor must confirm.
- `src/features/member/MemberGroupDetailPage.tsx`
  - Group overview now shows: Members, Total Expenses, Owed to you, You owe, Pending settlements.
  - Owed-to-you / you-owe use the existing engine `pairwiseBalances` (fallback to member net balance if absent).
  - Pending Settlements section lists each consolidated settlement with debtor, creditor, combined amount, outstanding obligation count, expandable breakdown, remaining-payable note, and Settle action.
  - Settle opens the confirmation dialog for the debtor. Other members go to the settlements page. Settle is disabled when the debtor's payment is awaiting confirmation.
  - Confirming reports the netted payment, shows a toast, and reloads the group so balances and pending summaries refresh.
  - Settlements tab also uses the dialog and shows the same breakdown details.
- `src/features/member/SettlementPage.tsx`
  - Netted "Pay / Report" now opens the same confirmation dialog instead of the inline form.
  - Non-netted settlement reporting and payment confirm/reject buttons are unchanged.
- `src/services/apiClient.ts`
  - `getGroup` type includes `pairwiseBalances`.
  - `reportNettedPayment` accepts and sends `idempotencyKey` (body + `Idempotency-Key` header).
- `src/types/domain.ts`
  - Added breakdown fields and `NettedPaymentStatus`.

## 4. Financial Correctness Checks

- **Member-pair grouping:** obligations bucket by `groupId + unordered member IDs`; opposite directions net to one amount. Covered by engine tests.
- **No cross-group netting:** group ID is part of the bucket key. Covered by existing and new tests.
- **Excluded obligations:** `COMPLETED` settlements, deleted/reversed expenses, self-obligations, and zero-remaining rows are excluded. Partially settled rows count only their remaining amount.
- **Payments pending confirmation:** `AWAITING_CONFIRMATION` payments reduce `payableRemainingAmount` but not the net outstanding amount; they prevent duplicate reporting.
- **Precision:** all netting uses integer paise; no floating point in calculation. Breakdown forward minus offset equals consolidated net. Covered by paise precision test (`3333 + 3333` vs `3334` → `3332`).
- **Transaction safety / concurrency:** `allocateNettedPayment` re-reads open balances inside a `Serializable` Prisma transaction and creates one payment per forward obligation FIFO. Two concurrent full attempts produce one `201` and one `400`.
- **Not completed on click:** reported payments are created as `AWAITING_CONFIRMATION`; settlement rows stay `PENDING`/`PARTIAL` until the creditor confirms.
- **Balance updates:** only `CONFIRMED` payments feed `calculateGroupFinancials`. A new engine test confirms that after a grouped net payment is confirmed, both members' balances reach zero and `reconciliationDiffPaise` is `0`.
- **Audit/history:** existing audit logging and ledger entries in `allocateNettedPayment` and payment confirm/reject are unchanged.

## 5. Testing

Commands run:

- Frontend focused tests:
  `npx vitest run src/features/member/MemberGroupDetailPage.test.tsx src/features/member/SettlementPage.test.tsx`
  - Result: 2 files, 4 tests passed.
  - `MemberGroupDetailPage.test.tsx` (new, 3 tests):
    - overview totals, pending consolidated settlement, expandable breakdown, reconciliation message.
    - confirmation dialog shows members/total/obligations; confirm calls `reportNettedPayment` with idempotency key and refreshes group data; success toast shown.
    - Settle is disabled when a payment awaits confirmation.
  - `SettlementPage.test.tsx` (existing, 1 test): netted display, breakdown, and payment reporting still pass.
- Frontend build: `npm run build` → passed (TypeScript + Vite build).
- Backend typecheck: `npx tsc --noEmit` in `backend/` → passed.
- Backend engine tests: `npx tsx --test src/services/financialEngine.test.ts` → 25 tests passed.
  - New tests: same-direction grouping, excluded settled/cancelled/partial handling, awaiting-confirmation status, paise precision and reconciliation, balance update after confirmed grouped payment.
- Backend route tests: `npx tsx --test src/routes/settlements.test.ts` → 5 tests passed.
  - New assertions: breakdown fields (`expenseAmount`, `originalAmount`, `remainingAmount`, `paymentStatus`, direction) and truly concurrent double netted payment (only one succeeds).

## 6. Scope Mapping

| Requirement | Covered |
|---|---|
| Group obligations by exact member pair and direction | Yes (`calculateNettedPairSettlements`) |
| Combined outstanding amount | Yes (integer paise) |
| Exclude settled / cancelled / invalid | Yes (`COMPLETED`, deleted/reversed) |
| Never combine across groups | Yes |
| Prevent duplicate settlement records | Settle disabled during submit + idempotency key + backend payable check |
| Pending Settlements section | Yes (group overview + settlements tab) |
| Debtor / creditor / amount / obligation count / breakdown / Settle | Yes |
| Breakdown: description, date, original amount, debtor share, status | Yes |
| Breakdown reconciles with consolidated amount | Yes (displayed check + tests) |
| Confirmation screen with both members, total, obligations, confirm | Yes (`NettedSettlementConfirmDialog`) |
| Create/update settlement records, refresh balances | Yes (existing FIFO payment allocation + group reload) |
| Preserve confirm/reject workflow | Yes, unchanged |
| Reuse existing calculations, no new balance formulas | Yes |
| Transactions and concurrency protection | Yes (existing Serializable transaction + tests) |
| Do not complete on Settle click | Yes (`AWAITING_CONFIRMATION` until creditor confirms) |
| Audit history | Preserved |
| Group overview metrics | Members, Total Expenses, Owed to you, You owe, Pending settlements |

## 7. Outstanding Issues / Notes

- **Visual check not done:** no working browser in the sandbox. The UI was verified by tests and build only. Mobile/desktop layout, dark/light theme, and dialog spacing need a manual visual review.
- **Deployed database:** no schema change was needed for this feature, so no new migration was added.
- **No commit/merge/deploy:** changes remain in the working tree for approval.
- **Non-debtor Settle button:** in the group overview, a creditor clicking **Settle** is taken to the Settlements page (where they can confirm/reject reported payments). Only the debtor can open the payment reporting dialog.
- **Partial reporting from group overview:** the dialog allows an amount up to the remaining payable; it defaults to the full consolidated amount.
