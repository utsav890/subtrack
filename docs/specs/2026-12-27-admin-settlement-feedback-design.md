# Admin Settlement & Feedback Management — Design Spec

**Date:** 2026-12-27  
**Status:** Draft (pending user review)  
**File:** `docs/specs/2026-12-27-admin-settlement-feedback-design.md`

---

## 1. Overview

Add two new admin management pages:
1. **Admin Settlements** (`/admin/settlements`) — view-only super admin page showing all settlements across all groups
2. **Admin Feedback** (`/admin/feedback`) — backend-backed feedback management with status/priority tracking

Both follow the premium anti-generic aesthetic direction approved for the admin dashboard redesign.

## 2. Goals

- Super admin can see all group settlements in one place (view-only, no confirm/reject)
- Feedback moves from localStorage-only to backend-backed so admins see feedback from all users
- Admin can update feedback status (open/in-progress/resolved/declined) and priority
- Premium anti-generic UI consistent with admin dashboard redesign

## 3. Aesthetic Direction

**Premium / Anti-Generic** (Linear / Stripe reference)

- Strict typography hierarchy
- Calibrated color palette
- Asymmetric layouts where appropriate
- Framer Motion micro-motion entrances
- Elevated cards with hover states

## 4. Backend Changes

### 4.1 Prisma Schema — New `Feedback` model

```prisma
model Feedback {
  id          String    @id @default(uuid())
  userId      String
  type        String    // bug | feature | praise | general
  title       String
  description String
  status      String    @default("open") // open | in-progress | resolved | declined
  priority    String    @default("medium") // low | medium | high
  adminNotes  String?
  adminId     String?
  resolvedAt  DateTime?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  user   User   @relation(fields: [userId], references: [id])
  admin  User?  @relation(fields: [adminId], references: [id])

  @@index([userId])
  @@index([status])
  @@index([type])
  @@index([priority])
  @@index([createdAt])
}
```

### 4.2 New Backend Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/feedback` | POST | authenticated | Member submits feedback |
| `/admin/feedback` | GET | superAdmin | List all feedback with filters (type, status, priority, search) |
| `/admin/feedback/:id` | PATCH | superAdmin | Update status, priority, adminNotes |

Existing endpoint reused:
- `GET /admin/settlements` — already exists, super admin lists all settlements

### 4.3 Frontend API Client Additions

- `apiClient.submitFeedback(data)` — POST `/feedback`
- `apiClient.adminListFeedback(filters)` — GET `/admin/feedback`
- `apiClient.adminUpdateFeedback(id, data)` — PATCH `/admin/feedback/:id`

## 5. Frontend Pages

### 5.1 Admin Settlements Page (`/admin/settlements`)

**Layout:** Full-width table with header controls

**Controls:**
- Search input (member name, expense title, UPI reference)
- Status filter (pending/confirmed/rejected/completed/all)
- Group filter (dropdown of all groups)

**Table columns:**
- Payer (avatar + name)
- Payee (avatar + name)
- Amount (money format)
- Method (UPI / Cash / Bank Transfer)
- Reference / UTR
- Status badge (pending/confirmed/rejected/completed with color coding)
- Date (relative)

**Empty state:** "No settlements yet" with description

**Authorization:** Super admin only (enforced by backend `requireSuperAdmin`)

### 5.2 Admin Feedback Page (`/admin/feedback`)

**Layout:** Two-column split on desktop, single column on mobile

**Left column (60%): Feedback list table**
- Columns: Type icon + title, description preview, status badge, priority badge, date
- Filters: type (bug/feature/praise/general), status, priority, search

**Right column (40%): Feedback detail + admin actions**
- When a feedback item is selected: full details, admin notes input, status dropdown, priority dropdown, "Mark resolved" button
- When none selected: placeholder "Select a feedback item to manage"

**Empty state:** "No feedback yet" with description

**Authorization:** Super admin only

### 5.3 Member Feedback Page (updated)

Replace localStorage storage with backend `POST /feedback`. Keep the same UI but data persists server-side and is visible to admins.

## 6. State Coverage

| State | Settlements Page | Feedback Page |
|-------|-----------------|---------------|
| **Success** | Full table with filters | Full list + detail panel |
| **Empty** | EmptyState "No settlements yet" | EmptyState "No feedback yet" |
| **Loading** | Skeleton table rows | Skeleton list items |
| **Error** | StateBanner with Retry | StateBanner with Retry |

## 7. Files Affected

**Backend:**
- `backend/prisma/schema.prisma` — add `Feedback` model
- `backend/src/routes/feedback.ts` — new route file
- `backend/src/routes/admin.ts` — register feedback routes under `/admin`

**Frontend:**
- `src/services/apiClient.ts` — add feedback API methods
- `src/features/member/FeedbackPage.tsx` — switch from localStorage to backend API
- `src/features/admin/FeedbackPage.tsx` — new admin feedback management page
- `src/features/admin/SettlementsPage.tsx` — new admin settlements management page
- `src/App.tsx` — register `/admin/settlements` and `/admin/feedback` routes
- `src/components/layout/Sidebar.tsx` — add admin nav items for Settlements and Feedback

## 8. Acceptance Criteria

- [ ] Super admin can view all settlements across all groups at `/admin/settlements`
- [ ] Settlements table has search, status filter, group filter
- [ ] Member submits feedback via backend API (not localStorage)
- [ ] Super admin can view all feedback at `/admin/feedback`
- [ ] Super admin can update feedback status and priority
- [ ] Super admin can add admin notes to feedback
- [ ] Feedback list shows type icons, status badges, priority badges
- [ ] All pages are premium anti-generic design with Framer Motion entrances
- [ ] Empty states shown when no data
- [ ] TypeScript compiles cleanly (`tsc --noEmit`)
- [ ] Build passes (`vite build`)

## 9. Out of Scope

- Admin confirm/reject payments (receiver-only remains)
- Real-time WebSocket updates
- Feedback email notifications
- Feedback voting/upvoting

---

**Spec Self-Review:**

1. **Placeholder scan:** No TBD or TODO remaining. All sections complete.
2. **Internal consistency:** Backend endpoints match frontend API client methods. Database model matches form fields.
3. **Scope check:** Two new admin pages + feedback backend. No unrelated refactoring.
4. **Ambiguity check:** View-only for settlements confirmed. Priority field confirmed included.

---

**Next step:** Please review this spec. If approved, I'll commit it and proceed to implementation via the writing-plans skill.
