# SubTrack Bug & Responsive UI Fixes — Design Spec

**Date:** 2026-12-27  
**Status:** Approved  
**File:** `docs/specs/2026-12-27-bug-fixes-responsive-ui-design.md`

---

## 1. Overview

Fix 7 bugs and responsive UI issues across the SubTrack member-facing frontend:

1. Unresponsive "+ Create Group" buttons on `/member/groups`
2. Silent redirect on `/member/add-expense` when no groups exist
3. "Member since Invalid Date" on `/member/profile`
4. Bottom nav bar wrapping (5 items in 4-col grid)
5. Update notification banner overlapping bottom nav
6. Broken icon ligature (`receipt_add`) in hamburger drawer
7. Inconsistent hamburger drawer items across `/member/*` routes

---

## 2. Changes by Issue

### Issue 1: Unresponsive "+ Create Group" Buttons

**Root cause:** Both buttons call `handleCreateGroup` directly (which tries to create with empty name) instead of opening the modal (`setShowCreateDialog(true)`).

**Fix:**
- Top-right button: `onClick={() => setShowCreateDialog(true)}`
- Empty-state button: `onClick={() => setShowCreateDialog(true)}`
- Keep the form submit handler for actual creation

**File:** `src/features/member/MemberGroupsPage.tsx`

---

### Issue 2: Silent Redirect on "+ Add Expense"

**Root cause:** `AddExpenseRedirect` navigates silently to `/member/groups` when no groups exist, with no user feedback.

**Fix:**
- Show a toast message: "Create or join a group first to add an expense"
- Then navigate to `/member/groups`
- Optionally auto-open the Create Group modal on the groups page

**File:** `src/App.tsx` (`AddExpenseRedirect`)

---

### Issue 3: "Member since Invalid Date"

**Root cause:** `new Date(profile?.createdAt || '')` creates an Invalid Date when `createdAt` is missing/empty.

**Fix:** Add a safe date-formatting guard:
- If `createdAt` exists and is valid, format as "Dec 2026"
- Otherwise show "Member since —" or skip the line

**File:** `src/features/member/MemberProfilePage.tsx`

---

### Issue 4: Bottom Nav Wrapping (5 items in 4-col grid)

**Root cause:** `grid grid-cols-4` with 5 NavLink items causes the 5th (Feedback) to wrap to a second row and get clipped.

**Fix:** Change `grid-cols-4` to `grid-cols-5` so all 5 items fit on one row.

**File:** `src/components/layout/AppShell.tsx`

---

### Issue 5: Update Banner Overlapping Bottom Nav

**Root cause:** Banner is fixed at `bottom-4`, bottom nav is at `bottom-0`. On mobile they overlap.

**Fix:** When the bottom nav is visible (member routes, mobile breakpoint), position the banner above it:
- `bottom: calc(4rem + env(safe-area-inset-bottom) + 1rem)` on mobile
- `bottom: 4rem` on desktop

**File:** `src/components/ui/UpdateNotification.tsx`

---

### Issue 6: Broken Icon Ligature in Hamburger Drawer

**Root cause:** `receipt_add` is not a valid Google Material Symbols icon name.

**Fix:** Change to `receipt_long` (valid Material Symbol)

**File:** `src/components/layout/Sidebar.tsx`

---

### Issue 7: Inconsistent Hamburger Drawer Items

**Root cause:** `memberNavItems` is shared between all member routes in the Sidebar component, so items should already be consistent. However, the Sidebar may not render on some routes or the drawer may not open consistently.

**Fix:** Verify Sidebar renders on all `/member/*` routes via AppShell (it does — Sidebar is rendered once outside route-specific rendering). No code change needed if Sidebar is consistently rendered. Add a comment documenting this.

**File:** `src/components/layout/AppShell.tsx` (verify Sidebar renders consistently)

---

## 3. Files Affected

| File | Changes |
|------|---------|
| `src/features/member/MemberGroupsPage.tsx` | Fix Create Group button onClick handlers |
| `src/App.tsx` | Fix AddExpenseRedirect redirect with toast |
| `src/features/member/MemberProfilePage.tsx` | Safe date formatting for member since |
| `src/components/layout/AppShell.tsx` | Fix bottom nav grid-cols-4 → grid-cols-5 |
| `src/components/ui/UpdateNotification.tsx` | Position banner above bottom nav on mobile |
| `src/components/layout/Sidebar.tsx` | Fix `receipt_add` → `receipt_long` icon |

---

## 4. Acceptance Criteria

- [ ] Create Group buttons open modal instead of silently failing
- [ ] Redirect to groups shows toast banner when no groups exist
- [ ] Profile shows valid date or fallback instead of "Invalid Date"
- [ ] Bottom nav shows all 5 items on single row on mobile
- [ ] Update banner positions above bottom nav on mobile/tablet
- [ ] Hamburger drawer shows valid receipt icon
- [ ] Hamburger drawer items consistent across all /member/* routes
- [ ] TypeScript compiles cleanly (`tsc --noEmit`)
- [ vite build passes
- [ ] All 5 member routes render in light and dark modes without console errors

---

## 5. Out of Scope

- Backend API changes
- New dependencies
- Custom CSS files (use existing Tailwind utilities)
