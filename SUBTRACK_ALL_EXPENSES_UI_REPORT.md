# SubTrack All Expenses Page UI Refinement Report

Date: 2026-12-29
Scope: focused UI refinement of the existing Admin All Expenses page. No backend changes. Existing routes, auth, API calls, visual identity and navigation are preserved.

## Changed files

- `src/features/admin/AdminExpensesPage.tsx` — refined page.
- `src/features/admin/AdminExpensesPage.test.tsx` — new tests (7).
- `SUBTRACK_ALL_EXPENSES_UI_REPORT.md` — this report.

No backend file, financial calculation or unused FastAPI code was touched.

## 1. Expense list redesign

- Rows are more compact: smaller icon, tighter padding and smaller meta text.
- Each row keeps category, payer, group, amount and date visible. The category chip, split method chip, payer and group are always rendered.
- Amount and date are right aligned in a fixed right column. Long titles and member/group names wrap with `break-words` and `overflow-wrap: anywhere` instead of overflowing.
- The three-dot action menu stays available on every row. It has an accessible name ("Actions for <title>"), `aria-haspopup`, `aria-expanded`, menu roles and clear labels:
  - View details
  - Edit expense
  - Delete expense
- The menu closes on outside click, on Escape, after choosing an action, or after the list changes.

## 2. Sorting and filtering

- Added a sort selector with: Newest first (default), Oldest first, Highest amount, Lowest amount, Payer, Category, Group.
- Sorting is deterministic with a date tie-break.
- Existing search, group filter and category filter are kept.
- Active filter chips appear for search, group and category. Each chip has its own remove button with an accessible label.
- Added a "Clear all" button. The empty state also offers "Clear all filters" when filters hide all rows.
- Active filter chips animate in and out with a small height/fade transition, respecting reduced motion.

## 3. Expense summary

- The header now has three summary tiles: Total expenses, Total amount, Average expense.
- The summary is calculated from the filtered dataset only.
- The section is labelled "Expense Summary" or "Filtered Summary" and states the source: "Calculated from all N expenses" or "Calculated from N filtered expenses".
- Pagination was not changed. The page still loads expenses with the existing `adminListAllExpenses()` call and applies filtering, sorting and summaries on the client.

## 4. Spending breakdown

- New "Spending Breakdown" card.
- Uses only real expense rows that pass the current filters and search.
- Each row shows the category icon and label, total amount, percentage of the filtered total, and an animated horizontal progress bar.
- Percentages are derived from category totals over the filtered total. No statistics are invented.
- Rows are sorted by amount, highest first.
- Progress bars have `progressbar` roles and exact accessible values.
- If no expenses match, the card is not shown; the existing empty state is shown instead.

## 5. Expense actions

- Preserved View Details (navigates to `/member/expenses/:id`) and Delete (uses existing `deleteExpense` API).
- Added Edit expense using the existing `updateExpense` API (`PATCH /expenses/:expenseId`). The modal edits title, amount, category, date and description with validation before the request.
- Added clear action labels to menu items and modal buttons.
- Delete still asks for confirmation first.
- Duplicate submissions are blocked: delete tracks `deletingId`, edit shows a loading "Saving…" state and ignores repeat submits, and Clear All Expenses already had a clearing guard.
- Backend authorization is unchanged. The edit call uses the existing endpoint and shows its error message if the server refuses the change.

## 6. Animation

- Uses the existing Motion for React (`framer-motion`) library only. No new dependencies.
- Smooth list entrance with the existing `StaggerGroup` and `listItemVariants`, with reduced-motion support.
- Subtle filter-chip transitions and summary value fades.
- Animated spending progress bars.
- Smooth action dropdown open/close transition.
- All motion checks `prefers-reduced-motion` and removes movement when it is enabled.

## 7. Technical checks

- Reused existing components: `PageHeading`, `Card`, `Button`, `Modal`, `Input`, `Select`, `Textarea`, `EmptyState`, `StateBanner`, `LoadingSkeleton`, `CategoryIcon`, `Motion`.
- Reused existing API services: `adminListAllExpenses`, `listGroups`, `deleteExpense`, `updateExpense`, `adminClearGroupExpenses`.
- No duplicate financial logic. Totals, averages and percentages are simple display sums over the loaded expense rows. No settlement or expense calculation was changed.
- Dark mode uses existing theme tokens (`surface-container-*`, `on-surface*`, `outline-variant`, `accent-tint`, `danger-container`), so both themes follow the same styles.
- Mobile layout stacks controls, keeps the summary in 3 compact columns and keeps the compact row layout.
- Screenshot note: `screenshots/14-admin-expenses.png` showed the login screen, not the mobile expenses page. The available audit screenshot was the desktop dark-mode view. No visual browser verification was possible in the sandbox.

## 8. Tests and results

- `npm run build` (`tsc -b && vite build`): passed.
- `npx vitest run src/features/admin/AdminExpensesPage.test.tsx`: 7 passed.
  - Summary, compact list content, category breakdown and progress values, accessible action menu and View details navigation.
  - All sort orders.
  - Filter chips, individual removal, Clear all and filtered summaries.
  - Delete confirmation, delete once, list and summary update.
  - Edit through the existing API with list/summary update.
  - Edit validation before API call.
  - Empty state and clear filters.

## 9. Performance impact

- Filtering, sorting, summaries and category breakdown are computed with `useMemo` on the existing in-memory list: O(n) for filtering and totals, O(n log n) for sorting. This is negligible for typical admin lists.
- No new network requests were added. Edit adds one existing PATCH request only when the user saves. Delete and Clear All Expenses keep their existing requests.
- Outside-click and Escape listeners are attached only while a menu is open.
- No new dependencies. The page uses components and motion code already in the bundle.

## 10. Remaining issues

- The backend `PATCH /expenses/:expenseId` still requires the user to be an ACTIVE member of the expense group, even for a SUPER_ADMIN. An admin who is not in the group will get the server's forbidden message when editing. Backend authorization was not changed, as required.
- The admin expenses endpoint returns at most 50 rows by default (`limit` default 50). The page loads via the existing `adminListAllExpenses()` call without paging controls, so this was not changed. Large datasets would need paging or a higher limit later.
- Clearing all expenses in a group still uses the browser confirmation dialog and the existing group-level endpoint; it is not part of this refinement.
- No commit or deploy was made. Changes are uncommitted in the workspace.
