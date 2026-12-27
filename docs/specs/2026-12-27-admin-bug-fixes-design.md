# SubTrack Admin Panel — Bug Fixes & Responsive UI Design Spec

**Date:** 2026-12-27  
**Status:** Approved  
**File:** `docs/specs/2026-12-27-admin-bug-fixes-design.md`

---

## 1. Overview

Fix 8 critical bugs and UI issues across the SubTrack Admin Panel:

### Backend Issues
1. **`/admin/settlements`** — Infinite loading state (error handling, `finally` block)
2. **`/admin/expenses`** — `₹NaN` amounts, `Unknown` group/member names, broken category filter (case mismatch), dead 3-dot menu
3. **`/admin/dashboard`** — `₹NaN` Total Volume, `Unknown` user/group names in Recent Activity
4. **`/admin/groups`** — Zeroed aggregates (0 members, 0 expenses, ₹0 total)
5. **`/admin/subscriptions`** — Initial load failure (auth race condition)

### Frontend Issues
6. **`/admin/feedback`** — Search icon overlapping placeholder text
7. **`/admin/dashboard`** — Quick Actions grid (3 cards in 2-col), theme toggle stuck disabled
8. **`/admin/groups`** — Singular/plural grammar ("Manage all 1 groups")

---

## 2. Backend Changes

### `backend/src/routes/admin.ts`

#### `/admin/dashboard`
- Return `totalAmount` as raw `number` (not `formatCurrency` string) — frontend formats it
- Recent expenses already include `group.name` and `paidBy.name` — frontend just needs to read them correctly

#### `/admin/expenses`
- Return `amount` as raw number (not `formatCurrency(e.amount)` string)
- Frontend will format with `formatCurrency()`

#### `/admin/groups`
- Add `expenses: { _count: true, select: { amount: true } }` to include expense sum
- Compute `totalAmount` from expenses sum on backend or frontend

### `backend/src/routes/feedback.ts`
- No changes needed (already works)

---

## 3. Frontend Changes

### `src/features/admin/AdminDashboardPage.tsx`
- `totalAmount` from backend is now a number — `formatCurrency()` works correctly
- Recent activity: use `e.group?.name || 'Unknown'` and `e.paidBy?.name || 'Unknown'` (backend returns nested objects)
- Quick Actions: change `grid-cols-1 sm:grid-cols-2` to `grid-cols-1 sm:grid-cols-3` for 3 cards
- Theme toggle: ensure `disabled` state resets properly after theme change

### `src/features/admin/AdminExpensesPage.tsx`
- `e.amount` from backend is now a number — `formatCurrency(expense.amount)` works
- Category filter: compare `expense.category.toUpperCase() === selectedCategory.toUpperCase()`
- Empty state: change message to "No expenses match your filters" when filters are active
- Wire up the 3-dot menu with View/Edit/Delete actions

### `src/features/admin/AdminGroupsPage.tsx`
- Read `memberCount`, `totalExpenses`, `totalAmount` from backend response (now populated)
- Fix subtitle grammar: `"Manage all 1 groups"` → `"Manage 1 group"` / `"Manage all N groups"`

### `src/features/admin/AdminSubscriptionsPage.tsx`
- Add retry/wait-for-auth logic on initial load (retry up to 3 times with delay)

### `src/features/admin/AdminFeedbackPage.tsx`
- Search input: add `pl-10` padding to clear the magnifying glass icon

### `src/components/ui/UpdateNotification.tsx`
- Position banner above bottom nav on mobile: `bottom: calc(4rem + env(safe-area-inset-bottom) + 1rem)`

---

## 4. Acceptance Criteria

- [ ] `/admin/settlements` loads without infinite loading, shows error/retry on failure
- [ ] `/admin/expenses` shows correct amounts (not `₹NaN`), group/member names (not "Unknown"), working category filter, working 3-dot menu
- [ ] `/admin/dashboard` shows correct Total Volume (not `₹NaN`), user/group names in Recent Activity
- [ ] `/admin/groups` shows correct member/expense/total counts
- [ ] `/admin/subscriptions` loads on first try without "Request failed"
- [ ] `/admin/feedback` search icon doesn't overlap placeholder
- [ ] `/admin/dashboard` Quick Actions grid shows 3 cards properly
- [ ] `/admin/dashboard` theme toggle doesn't stick disabled
- [ ] `/admin/groups` shows correct singular/plural grammar
- [ ] TypeScript compiles cleanly, build passes
- [ ] All 8 admin routes render without console errors in light and dark modes
