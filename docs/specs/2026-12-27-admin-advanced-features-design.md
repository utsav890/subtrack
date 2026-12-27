# Admin Advanced Features — Design Spec

**Date:** 2026-12-27  
**Status:** Approved (per user confirmation)  
**File:** `docs/specs/2026-12-27-admin-advanced-features-design.md`

---

## 1. Overview

Add four advanced admin capabilities to SubTrack:

1. **Admin Password Reset** — Super admin can directly reset any member's password (no email reset flow needed)
2. **Admin Direct Member Access** — Super admin can directly add an existing user to a group, bypassing invitation flow
3. **Clear All Expenses in a Group** — Super admin can delete all expenses in a specific group
4. **Recurring Monthly Subscription Split** — New Subscription model with auto-renewal and equal split among active group members

All changes follow the premium anti-generic aesthetic established in the admin dashboard redesign.

---

## 2. Goals

- Admins can recover member accounts without waiting for email reset flows
- Admins can quickly onboard users into groups without invitation email delays
- Admins can clean up test/demo data by clearing all expenses in a group
- Groups can set up recurring monthly subscriptions that auto-split equally

---

## 3. Backend Changes

### 3.1 New Backend Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/admin/users/:userId/reset-password` | POST | SuperAdmin | Reset any user's password directly |
| `/admin/groups/:groupId/members/direct-add` | POST | SuperAdmin | Add existing user to group directly |
| `/admin/groups/:groupId/expenses/clear` | DELETE | SuperAdmin | Delete all expenses in a group |
| `/admin/subscriptions` | POST | SuperAdmin | Create a recurring subscription |
| `/admin/subscriptions` | GET | SuperAdmin | List all subscriptions |
| `/admin/subscriptions/:id` | PATCH | SuperAdmin | Update/cancel a subscription |
| `/admin/subscriptions/:id/renew` | POST | SuperAdmin | Manually trigger renewal |

### 3.2 Prisma Schema — New `Subscription` model

```prisma
model Subscription {
  id            String   @id @default(cuid())
  groupId       String
  name          String
  amount        Decimal  @db.Decimal(12, 2)
  currency      String   @default("INR")
  billingCycle  String   @default("monthly") // monthly, quarterly, yearly
  nextRenewalDate DateTime
  isActive      Boolean  @default(true)
  createdBy     String
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  group   Group    @relation(fields: [groupId], references: [id], onDelete: Cascade)
  creator User     @relation(fields: [createdBy], references: [id])

  @@index([groupId])
  @@index([nextRenewalDate])
  @@index([isActive])
}
```

Add to User model: `createdSubscriptions Subscription[] @relation("SubscriptionCreator")`

### 3.3 Renewal Logic

When `nextRenewalDate` is reached:
1. Create an Expense for the subscription amount in the group
2. Split equally among all ACTIVE group members
3. Create Settlement records for each member's share (payer = creator, payee = each member)
4. Update `nextRenewalDate` to next cycle (monthly = +1 month)

---

## 4. Frontend Changes

### 4.1 Admin Users Page — Reset Password Action

Add a "Reset Password" button to each user row (except super admin):
- Opens a modal with "New Password" field
- Validates min 8 characters
- Calls `POST /admin/users/:userId/reset-password`
- Shows success/error toast

### 4.2 Admin Groups Page — Direct Member Add

Add an "Add Member Directly" button:
- Opens a modal with email + role dropdown (ADMIN/MEMBER)
- Validates user exists in system
- Calls `POST /admin/groups/:groupId/members/direct-add`
- Shows success/error toast

### 4.3 Admin Expenses Page — Clear All Expenses

Add a "Clear All Expenses" danger button on the group expenses page:
- Confirmation dialog warning about irreversible deletion
- Calls `DELETE /admin/groups/:groupId/expenses/clear`
- Refreshes page on success

### 4.4 Admin Subscriptions Page (NEW)

New page at `/admin/subscriptions`:
- List all subscriptions with name, amount, currency, next renewal date, status
- "Create Subscription" modal (name, amount, currency, group, start date)
- "Renew Now" button for manual renewal
- "Cancel" toggle to deactivate
- Premium anti-generic design consistent with admin dashboard

### 4.5 API Client Additions

- `apiClient.adminResetPassword(userId, password)`
- `apiClient.adminDirectAddMember(groupId, { userId, role })`
- `apiClient.adminClearGroupExpenses(groupId)`
- `apiClient.adminCreateSubscription(data)`
- `apiClient.adminListSubscriptions()`
- `apiClient.adminUpdateSubscription(id, data)`
- `apiClient.adminRenewSubscription(id)`

---

## 5. State Coverage

| Feature | Success | Empty | Loading | Error |
|---------|---------|-------|---------|-------|
| Password Reset | Toast "Password reset" | N/A | Button loading state | Error toast |
| Direct Member Add | Member appears in group list | N/A | Button loading state | Error toast |
| Clear Expenses | Group expenses list empty | EmptyState | Button loading state | Error toast |
| Subscriptions | List of subscriptions | EmptyState "No subscriptions" | Skeleton | StateBanner with Retry |

---

## 6. Files Affected

**Backend:**
- `backend/prisma/schema.prisma` — add `Subscription` model + User relation
- `backend/src/routes/admin.ts` — add reset-password, direct-add, clear-expenses, subscription CRUD routes
- `backend/src/index.ts` — mount subscription routes (if separate file needed)

**Frontend:**
- `src/services/apiClient.ts` — add admin reset/direct-add/clear/subscription methods
- `src/features/admin/AdminUsersPage.tsx` — add Reset Password button + modal
- `src/features/admin/AdminGroupsPage.tsx` — add Direct Add Member button + modal
- `src/features/admin/AdminExpensesPage.tsx` — add Clear All Expenses button + confirm
- `src/features/admin/AdminSubscriptionsPage.tsx` — new page
- `src/App.tsx` — register `/admin/subscriptions` route
- `src/components/layout/Sidebar.tsx` — add Subscriptions nav item for admin

---

## 7. Acceptance Criteria

- [ ] Super admin can reset any member's password via Admin Users page
- [ ] Super admin can directly add an existing user to a group via Admin Groups page
- [ ] Super admin can clear all expenses in a group via Admin Expenses page
- [ ] Super admin can create, view, update, cancel recurring subscriptions
- [ ] Subscription renewal creates an expense with equal split among active group members
- [ ] Subscription renewal creates settlement records for each member's share
- [ ] All new pages use premium anti-generic design (consistent with admin dashboard)
- [ ] All actions have proper loading states and error toasts
- [ ] TypeScript compiles cleanly (`tsc --noEmit`)
- [ ] Frontend build passes (`vite build`)

---

## 8. Out of Scope

- Email notification when admin resets password (use in-app notification only)
- Subscription payment processing (SubTrack records, doesn't process money)
- Multiple billing cycles beyond monthly (schema supports it but UI focuses on monthly)
- Automatic cron-based renewal (manual trigger via "Renew Now" button)

---

**Next step:** Implementation via writing-plans skill.
