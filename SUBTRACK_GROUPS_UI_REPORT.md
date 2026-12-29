# SubTrack Groups Page UI/UX Refinement Report

Date: 2026-12-29
Scope: Member Groups page (`/member/groups`) only. No financial, settlement or membership logic changed.

## Changes

1. Group cards
   - Stronger group name hierarchy with a one-line description.
   - Member avatar stack with initials or images, plus an overflow chip (`+N`) when more members exist.
   - Clear member count, for example `3 members`.
   - Total group expenses and the current user's outstanding balance from `GET /financial/summary`.
   - Balance status badge: `Settled`, `You are owed` or `You owe`. The sign mapping follows the existing `myBalance` value from the backend financial engine. The frontend does not calculate balances.
   - Recent activity preview shows up to two expenses with title, amount, payer name and relative date when available.
   - Inline `No recent activity yet.` state when a group has no recent expenses.
   - The whole card opens the group details page. It shows a `Details` label with a chevron and has an accessible link name: `Open <group name> group details`.

2. Group discovery
   - Search by group name. The filter runs on the loaded group list.
   - Compact search field with a clear button.
   - Sort selector with three options: Recent activity (default), Total expenses and Member count.
   - Results count text with `aria-live` while a search is active.
   - Active/archived filtering was not added because the backend has no group archive or status field. No status was invented.

3. Group creation
   - Kept the existing Create Group modal, form fields, submit handler, API call and validation.
   - Added a short modal description.
   - Buttons keep the existing primary style, 44px touch height and Motion press feedback.
   - Empty-state action also opens the same modal.

4. Group balance information
   - Shows `Settled`, `You are owed` and `You owe` badges.
   - Amount comes from the backend `myBalance` (calculated by the existing financial engine in `loadGroupFinancialResult`).
   - Balance values animate only when the value changes after the first render. Reduced motion shows the value immediately.

5. Empty states
   - No groups: `No groups yet` with a `Create Your First Group` action.
   - No recent group activity: inline message inside the affected card.
   - No search results: `No groups found` with the search text and a `Clear search` action.

6. Animations
   - Staggered group card entrance.
   - Layout and exit transitions when search or sort changes the list.
   - Subtle card press feedback through the existing `HoverCard`.
   - Balance values animate only on actual data change.
   - All motion respects `prefers-reduced-motion` through `useReducedMotion`.

7. Responsive behaviour
   - Grid: 1 column on mobile, 2 on medium screens, 3 on large screens.
   - Controls stack on mobile and sit in one row on larger screens.
   - `min-w-0` and truncation guards avoid horizontal overflow.
   - Consistent card spacing using the existing gutter tokens.
   - Main content stays inside `AppShell` bottom safe-area padding for the member bottom navigation.

## Files modified

Frontend:
- `src/features/member/MemberGroupsPage.tsx` — refined page.
- `src/features/member/MemberGroupsPage.test.tsx` — new tests.
- `src/services/apiClient.ts` — maps the additive `membersPreview` field from the summary response.
- `src/services/mockService.ts` — mock summary returns `membersPreview`.
- `src/types/domain.ts` — optional `membersPreview` on `GroupSummary`.

Backend:
- `backend/src/routes/financial.ts` — `/financial/summary` now includes an additive `membersPreview` list (id, name, avatarUrl, up to 5 active members) for each group. Balances and all other fields are unchanged.

No new dependencies were added. No changes to the unused FastAPI backend.

## API changes

`GET /financial/summary`
- Authorization: unchanged.
- Additive field per group: `membersPreview: Array<{ id, name, avatarUrl }>` (up to 5 active members, ordered by join date).
- No existing field changed. No extra request is made by the Groups page; it still loads from `getDashboardData()`.

## Tests performed

- `npm run build` (`tsc -b && vite build`): passed.
- `npx vitest run src/features/member/MemberGroupsPage.test.tsx`: 4 tests passed after one label fix.
  - Cards render members, totals, balance status labels, recent activity with payer and date, and detail links.
  - Search filters by name, shows the no-results state and clears it.
  - Sorting by recent activity, total expenses and member count works.
  - No-groups empty state and Create Group workflow call the same API with trimmed values and reload the list.
- Backend `npx tsc --noEmit`: passed.

## Remaining limitations

- No browser or device testing was done. The sandbox has no working browser. Check `/member/groups` on narrow Android and desktop, in light and dark themes.
- Active/archived filter is not available because the backend has no archived status.
- Recent activity in each card comes from the latest 5 expenses returned by the summary and displays the first 2.
- `membersPreview` needs the backend to be deployed. Until then, initials fall back to names already present in the recent expense payload, and the member count still comes from the server.
- No visual accessibility scan was run because no browser was available.
- Nothing was committed, merged or deployed.
