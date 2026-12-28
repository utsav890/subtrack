# SubTrack — Smart Mutual Settlement Netting Report

**Date:** 2026-12-28  
**Branch:** `main` (uncommitted local changes; not committed/merged/deployed per instructions)

---

## 1. Existing Financial Architecture

- **Authoritative calculation engine (`backend/src/services/financialEngine.ts`)**: All monetary math runs in integer paise (`toPaise` / `fromPaise` / `assertPaise`) with zero floating-point arithmetic.
- **Expense → Obligation creation (`backend/src/routes/expenses.ts`)**: Each active `Expense` creates per-expense `Settlement` rows (`fromMemberId -> toMemberId`, `amount`, `status`: `PENDING` | `PARTIAL` | `COMPLETED`).
- **Payment reporting & confirmation (`backend/src/routes/settlements.ts`)**:
  - `POST /settlements/:groupId/report-payment` creates `Payment` rows (`AWAITING_CONFIRMATION`) inside a `Serializable` Prisma transaction and logs to `FinancialTransaction` + `AuditLog`.
  - `POST /settlements/payments/:paymentId/confirm` confirms receipt (`CONFIRMED`), updates `Settlement.status` (`PARTIAL` or `COMPLETED`) and `ExpenseShare.paid`, and records ledger entries.
- **Previous gap**: While `calculateGroupFinancials` computed `pairwiseBalances`, the API endpoints (`/financial/summary`, `/settlements`, `/groups/:groupId`, `/admin/settlements`, `/admin/dashboard`) still returned raw per-expense `Settlement` rows—producing multiple opposite-direction cards for the same member pair.

---

## 2. Calculation Approach

1. **Pure Engine Netting (`calculateNettedPairSettlements` in `backend/src/services/financialEngine.ts`)**:
   - Filters out `COMPLETED` settlements, zero-remaining settlements (`amountPaise - confirmedPaise <= 0`), and settlements whose `Expense` has `deletedAt != null` or `reversedAt != null`.
   - Buckets strictly by `(groupId, unorderedPair(min(from, to), max(from, to)))` — never across different groups.
   - Computes `amountAtoB` and `amountBtoA` using remaining confirmed-adjusted integer paise (`amountPaise - confirmedPaise`), then `netBalance = amountAtoB - amountBtoA`.
   - If `netBalance === 0`: omits the pair (no settlement required).
   - If `netBalance !== 0`: emits one `NettedPairSettlement` with `fromMemberId`, `toMemberId`, `netAmountPaise = |netBalance|`, `grossForwardPaise`, `grossOffsetPaise`, `pendingAmountPaise` (`AWAITING_CONFIRMATION` payments do **not** reduce `netAmountPaise`, only `payableRemainingPaise`), `awaitingPayments`, and `breakdown` of all contributing `FORWARD` and `OFFSET` obligations.
2. **DB Netting & Serializable FIFO Allocation (`backend/src/services/settlementNetting.ts`)**:
   - `loadNettedSettlements` loads open `Settlement` rows and delegates to `calculateNettedPairSettlements`.
   - `allocateNettedPayment` runs inside `prisma.$transaction(..., { isolationLevel: 'Serializable' })`, re-verifies `amountPaise <= payableRemainingPaise`, allocates FIFO across open `from -> to` `Settlement` rows, creates `Payment` (`AWAITING_CONFIRMATION`), updates `Settlement.status`, and writes ledger/audit entries.
   - Original `Expense` amounts, `Settlement` records, and `FinancialTransaction` history are never modified or combined into fake records.

---

## 3. Files Changed

| Area | File | Change |
|---|---|---|
| Engine | `backend/src/services/financialEngine.ts` | Added `calculateNettedPairSettlements` (integer paise mutual pair netting + breakdown) |
| Netting Service | `backend/src/services/settlementNetting.ts` | New: `loadNettedSettlements` and `Serializable` `allocateNettedPayment` |
| Financial API | `backend/src/routes/financial.ts` | `GET /financial/summary` returns netted `pendingSettlements` |
| Settlements API | `backend/src/routes/settlements.ts` | `GET /settlements` returns `nettedSettlements`; added `POST /settlements/:groupId/report-netted-payment` |
| Groups API | `backend/src/routes/groups.ts` | `GET /groups/:groupId` returns `nettedSettlements` |
| Admin API | `backend/src/routes/admin.ts` | `GET /admin/dashboard` & `GET /admin/settlements` include `nettedSettlements` and netted pending count |
| Domain & Client | `src/types/domain.ts`, `src/services/apiClient.ts` | Added `NettedBreakdownItem`, `listGroupSettlementsWithNetted`, `reportNettedPayment`, `adminListAllSettlementsWithNetted` |
| UI Components | `src/components/ui/NettedBreakdown.tsx` | New: expandable breakdown showing original expenses and reciprocal offsets |
| Member Views | `src/features/member/MemberDashboardPage.tsx`, `MemberGroupDetailPage.tsx`, `SettlementPage.tsx` | Display one netted settlement per pair per group with expandable breakdown and netted payment reporting |
| Admin Views | `src/features/admin/SettlementsPage.tsx` | Added **Netted Open Balances** card alongside full historical Settlements table |
| Tests | `backend/src/services/financialEngine.test.ts`, `backend/src/routes/settlements.test.ts`, `src/features/member/SettlementPage.test.tsx` | Added backend unit, route/concurrency, and React component tests |

---

## 4. Before-and-After Example

- **Before**:
  - `You owe AM — ₹165` (`Zepto`)
  - `AM owes you — ₹163` (`Coffee`)
  - `You owe AM — ₹137` (`Cab`)
- **After**:
  - Single actionable card: **`You owe AM — ₹139`** (`Netted across 3 obligations`)
  - Expandable breakdown: `You owed: ₹302` (`+₹165 Zepto`, `+₹137 Cab`), `Offset (AM owed): -₹163` (`-₹163 Coffee`).

---

## 5. Edge Case & Test Results

- **Backend unit & integration tests (`node --import tsx --test ...`)**: **35 passed, 0 failed** (6 suites):
  - Edge cases 1–6, 9–10 verified in `financialEngine.test.ts` (forward/reverse netting, zero-balance elimination, multi-expense netting, partial confirmed vs awaiting-confirmation payments, reversed/deleted expense exclusion, cross-group isolation, multi-member pair independence).
  - Edge case 7 (former/settled member) verified in `financialEngine.test.ts` and `security.test.ts`.
  - Edge case 8 (concurrent duplicate netted payment rejection) and `GET /settlements` `nettedSettlements` verified in `settlements.test.ts`.
- **Backend lint (`oxlint`)**: **0 warnings, 0 errors** (45 files).
- **Backend build (`tsc`)**: **Passed**.
- **Frontend unit & component tests (`npm run test:unit`)**: **19 passed** (3 test files, including `SettlementPage.test.tsx`).
- **Frontend lint (`oxlint`)**: **0 errors** (78 pre-existing warnings).
- **Frontend build (`npm run build`)**: **Passed** (TypeScript + Vite + PWA precache).

---

## 6. Financial Correctness Verification & Remaining Risks

- **Correctness**: All group balances continue to satisfy $\sum \text{netBalancePaise} = 0$; confirmed payments reduce obligations atomically; awaiting-confirmation payments cannot be double-spent across concurrent requests; historical expenses and `FinancialTransaction` rows remain immutable.
- **Remaining Risks**:
  - **Live DB E2E**: Route integration tests mock Prisma in-memory; running a live PostgreSQL E2E flow with `POST /settlements/:groupId/report-netted-payment` followed by `confirm` is recommended once deployed or connected to a test Postgres instance.
  - **Reversed offset after partial payment**: If a reciprocal offset expense is reversed *after* a partial payment, `calculateNettedPairSettlements` immediately re-exposes the full un-offset obligation accurately because historical `Settlement` rows are preserved.
