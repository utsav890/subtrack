# SubTrack — User Management UI Refinement Report

Date: 2026-12-30
Scope: Admin User Management page (`/admin/users`).
No commit, merge or deploy was done.

## Summary of changes

### 1. Compact user cards
- Reduced vertical spacing in each user row (compact padding and tighter line spacing).
- Avatar, name, email, join date and account status stay visible on every card.
- Status uses a clear pill (Active / Suspended).
- All actions live in one consistent bottom action row below a thin divider.
- Long names and emails wrap safely with `break-words` and `[overflow-wrap:anywhere]`, and the full value is available in the `title` tooltip.

### 2. Clear user actions
- Replaced icon-only buttons with labelled buttons:
  - `View details`
  - `Suspend` / `Activate`
  - `Reset password`
- Every button has an accessible name and a tooltip that includes the user name.
- Suspend now asks for confirmation before it calls the existing API.
- Password reset still uses the existing modal and API, now with a name in the description and a minimum-length hint.
- Buttons block duplicate requests while a request is in flight.
- Protected accounts (Super Admin or the signed-in account) show no suspend or reset actions.

### 3. Search, filters and sorting
- Added filter pills with live counts: All users, Active users, Suspended users, Super Admins.
- Added sorting: Newest joined, Oldest joined, Alphabetical.
- Search (name or email), filter and sort work together on the real user list.
- Added a "Showing X of Y users" counter and a Clear filters action.
- Empty state tells the user to adjust filters and offers Clear all filters.

### 4. User details drawer
- Added a right-side drawer built on the existing `Modal` drawer variant.
- It loads real data from the existing admin user detail endpoint (`GET /admin/users/:userId`), extended with read-only activity counts.
- Drawer shows:
  - Name, email, You and Super Admin badges.
  - Account status and role.
  - Registration date.
  - Groups joined (active memberships with group name and role).
  - Expense activity: expenses created and expenses paid.
  - Settlement activity: total settlements and completed settlements.
  - Last recorded activity (action, target, time).
- Missing data is shown honestly: "No active groups", "No recorded activity".
- Loading skeleton and an error banner with Retry are included.

### 5. Super Admin protection
- Shield badge and Super Admin indicator are kept.
- Permanent protection is unchanged. Backend authorization was not weakened.
- Prohibited actions are hidden for Super Admin accounts and for the signed-in account.
- The Super Admin Protection explanation is now a collapsible section with `aria-expanded` and `aria-controls`.

### 6. Animation
- Uses the existing `framer-motion` library only.
- Card entrance uses the shared `StaggerGroup` and `listItemVariants`.
- Filter and clear-filter controls have small tap feedback.
- List re-animates when search, filter or sort changes.
- The details drawer uses the existing drawer transition from `Modal`.
- The protection section expands and collapses smoothly.
- All effects respect `prefers-reduced-motion` through `useReducedMotion`.

## Changed files
- `src/features/admin/AdminUsersPage.tsx` — refined page.
- `src/features/admin/AdminUsersPage.test.tsx` — new tests (7).
- `src/services/apiClient.ts` — added `adminGetUserDetail` and the `AdminUserDetail` type.
- `src/services/mockClient.ts` — added `adminGetUserDetail` for mock mode.
- `backend/src/routes/admin.ts` — `GET /admin/users/:userId` now also returns read-only activity counts (expenses created, expenses paid, settlement totals, last activity) and computed status. Existing authorization (`requireSuperAdmin`) is unchanged.

No financial calculation, settlement logic, auth rule or FastAPI backend was changed. No new dependency was added.

## Tests and checks
- `npx vitest run src/features/admin/AdminUsersPage.test.tsx` — 7/7 passed:
  - Compact cards, status, labels, protection badges, hidden actions for protected accounts.
  - Combined search, filter and sorting on the real list.
  - Suspend and activate workflows with confirmation and toast feedback.
  - Duplicate-request guard while a suspend request is pending.
  - Password reset validation and API call.
  - Details drawer with real data and honest empty values.
  - Collapsible protection explanation.
- `npm run build` — passed.
- Backend `npx tsc --noEmit` — passed.
- In the tests, `prefers-reduced-motion` is set to reduced, so covered animations run without motion.

## Remaining issues and limits
- Visual check in a real browser was not done. The sandbox has no working browser, so mobile and desktop layout and dark mode were not viewed. They rely on existing design tokens, responsive Tailwind classes and shared components. Please check these views in a browser:
  - Mobile: card action row wrapping and long names.
  - Desktop: card density.
  - Dark mode: badge, status pill and drawer contrast.
- `GET /admin/users` still returns the default first 50 users and the page has no paging controls (unchanged from before).
- The details drawer shows activity counts only. It does not list individual expenses or settlements.
- Suspend confirmation uses the browser `confirm()` dialog, the same pattern used on the All Expenses page.
