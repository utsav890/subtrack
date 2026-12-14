# SubTrack — Transform to Group Expense Sharing App

**Type:** feature
**Asked:** Design SubTrack as a premium, minimal, easy-to-use group expense-sharing application with one permanent Super Admin, group privacy, expense splitting, settlements, and 12 specific screens.

## Summary

- **Finding:** Current codebase is a subscription billing manager (YouTube Premium style), not an expense sharing app. The design system (colors, typography, components) is already aligned with SubTrack specs (#F6F6F2 bg, #171923 text, #C9F36A accent).
- **What to do:** Replace domain types, mock data, API client, contexts, and all feature pages with expense-sharing equivalents. Keep the design system, layout components, and routing structure.
- **Biggest risk:** Scope creep — the spec lists 12 screens with detailed requirements. Must deliver the smallest complete version that satisfies all core requirements.

## Design

### Domain Model Changes

**New types needed** (replace `src/types/domain.ts`):
- `UserRole`: `'super_admin' | 'member'` (Super Admin is permanent, single owner)
- `Group`: id, name, description, currency, ownerId, createdAt, memberIds[]
- `Member`: id, groupId, userId, name, email, avatar?, role: `'admin' | 'member'`, status, joinedAt
- `Expense`: id, groupId, title, amount, category, date, paidBy, participants[], splitMethod: `'equal' | 'custom'`, shares[], description?, createdBy, createdAt, updatedAt
- `ExpenseShare`: memberId, amount, paid: boolean, paidAt?
- `Settlement`: id, groupId, fromMemberId, toMemberId, amount, expenseId?, status: `'pending' | 'partial' | 'completed'`, notes?, createdAt, completedAt?
- `ActivityEvent`: expense/settlement/group/member actions

**Remove:** Subscription, BillingCycle, BillingItem, ReminderRule, ReminderLog, GroupSettings, PaymentMethod

### Data Layer

- Replace `mockData.ts` with expense-sharing seed data (2-3 groups, 5-6 users, sample expenses, settlements)
- Replace `mockService.ts` with expense CRUD, settlement recording, group/member management
- Update `apiClient.ts` to match new endpoints (or keep as mock service facade)

### Authentication & Authorization

- `AuthContext`: Add `isSuperAdmin` flag (user.id === SUPER_ADMIN_USER_ID)
- Role checks: Super Admin sees all groups; Members see only their groups
- Admin routes protected by `isSuperAdmin`
- Group routes protected by membership

### Routing Structure (replace current)

```
/login
/register (Super Admin only? or invite-based)
/member/home          → Dashboard
/member/groups        → Groups list
/member/groups/:id    → Group details (tabs: Overview, Expenses, Members, Settlements)
/member/expenses/:id  → Expense details
/member/settlements   → Settlement center
/member/activity      → Transaction history
/member/profile       → Profile
/admin/dashboard      → Admin overview
/admin/users          → User management
/admin/groups         → Group management
/admin/expenses       → Expense oversight
/admin/settings       → App settings
```

### Component Architecture

**Keep:** AppShell, Sidebar, AppHeader, Button, Modal, FormControls, Avatar, Toast, LoadingSkeleton, EmptyState, ConfirmDialog, Tooltip, SplitCalculator (adapt for expense splits)

**New pages needed (12 screens):**
1. LoginPage (redesign)
2. MemberDashboardPage
3. MemberGroupsPage
4. MemberGroupDetailPage (with tabs)
5. AddExpenseModal/Page
6. ExpenseDetailPage
7. SettlementPage
8. TransactionHistoryPage
9. MemberProfilePage
10. AdminDashboardPage
11. AdminUsersPage
12. AdminGroupsPage

### Navigation

- Member: Bottom nav on mobile (Home, Groups, Activity, Profile), Sidebar on desktop
- Admin: Sidebar only (Dashboard, Users, Groups, Expenses, Settings)

## Acceptance Criteria

- [ ] Super Admin is single permanent owner (hardcoded user ID)
- [ ] Members only see their groups' expenses (group privacy enforced)
- [ ] Add Expense: title, amount, category, date, paid by, group, participants, split (equal/custom), live calculation
- [ ] Group page: name, avatars, totals, owed/owing, recent expenses, tabs
- [ ] Dashboard: total owed, total owing, groups, recent expenses, pending settlements, quick add
- [ ] Expense detail: all fields, shares, paid/pending, settlement status, actions
- [ ] Settlement: clear payment instructions, partial payments, manual confirmation
- [ ] Admin panel: user mgmt, group mgmt, role/permission controls, expense oversight
- [ ] Visual design: premium minimalism, warm off-white, dark text, lime green accent, refined cards
- [ ] Mobile: bottom nav, responsive layouts
- [ ] All 12 screens implemented and connected

## Steps

### Phase 1: Foundation (Types, Data, API)
1. Replace `src/types/domain.ts` with expense-sharing types
2. Replace `src/data/mockData.ts` with SubTrack seed data
3. Replace `src/services/mockService.ts` with expense/service methods
4. Update `src/services/apiClient.ts` to match new domain
5. Update `src/context/AuthContext.tsx` for Super Admin + group membership auth

### Phase 2: Core Layout & Navigation
6. Update `src/components/layout/AppShell.tsx` for new nav structure
7. Update `src/components/layout/Sidebar.tsx` for member/admin nav
8. Add mobile bottom navigation component
9. Update `src/App.tsx` with new routes

### Phase 3: Auth Screens
10. Redesign `src/features/auth/LoginPage.tsx`
11. Create RegisterPage (Super Admin only) or remove if invite-only

### Phase 4: Member Screens (7 screens)
12. MemberDashboardPage (`/member/home`)
13. MemberGroupsPage (`/member/groups`)
14. MemberGroupDetailPage with tabs (`/member/groups/:id`)
15. AddExpenseModal/Page (accessible from group page + dashboard)
16. ExpenseDetailPage (`/member/expenses/:id`)
17. SettlementPage (`/member/settlements`)
18. TransactionHistoryPage (`/member/activity`)
19. MemberProfilePage (`/member/profile`)

### Phase 5: Admin Screens (4 screens)
20. AdminDashboardPage (`/admin/dashboard`)
21. AdminUsersPage (`/admin/users`)
22. AdminGroupsPage (`/admin/groups`)
23. AdminExpensesPage (`/admin/expenses`)
24. AdminSettingsPage (`/admin/settings`)

### Phase 6: Polish & Verify
25. Ensure all components use design system tokens
26. Test group privacy enforcement
27. Run lint, build, e2e tests

## How to Check It

```
npm run lint
npm run build
npm run test:e2e
npm run dev  (manual verification of all 12 screens)
```

## Do Not Touch

- `src/index.css` — design system tokens already match spec
- `src/components/ui/` — reusable UI components (Button, Modal, Avatar, etc.) can be reused
- `src/main.tsx` — entry point unchanged
- `vite.config.ts`, `tsconfig*.json`, `package.json` — config unchanged unless new deps needed
- `public/` — static assets

## Evidence

- **Code:** `src/types/domain.ts` — current subscription types must be replaced entirely
- **Code:** `src/data/mockData.ts` — subscription seed data must become expense seed data
- **Code:** `src/App.tsx` — routing structure must change from subscription to expense routes
- **Code:** `src/context/AuthContext.tsx` — auth must support Super Admin + group membership
- **Design:** `src/index.css` — colors (#F6F6F2, #171923, #C9F36A) already match spec exactly

## Open Questions

1. **Authentication model:** Is registration open or invite-only? Spec says "owner has complete control" — likely invite-only for members, Super Admin pre-created.
2. **Super Admin user ID:** Hardcode a specific UUID/email, or first registered user becomes Super Admin?
3. **Persistence:** Stay with mock service (localStorage) or add a real backend? Spec doesn't specify — mock is fine for demo.
4. **Categories:** Fixed list or customizable? Spec mentions "Category" field — need a default set.
5. **Currency:** Spec shows ₹ — INR only or multi-currency? Groups have currency field.
6. **Real-time:** Any websocket needs for live updates? Not specified — skip for v1.