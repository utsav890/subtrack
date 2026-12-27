# Admin Dashboard Redesign — Design Spec

**Date:** 2026-12-27  
**Status:** Draft (pending user review)  
**File:** `docs/specs/2026-12-27-admin-dashboard-redesign-design.md`

---

## 1. Overview

Redesign the admin dashboard (`src/features/admin/AdminDashboardPage.tsx`) from a basic generic layout to a premium, anti-generic admin experience following the taste-design principles: strict typography, calibrated color, asymmetric layouts, perpetual micro-motion, and hardware-accelerated performance.

## 2. Goals

- Make Total Volume (₹) the hero metric — largest, most prominent, full-width top card
- Improve visual hierarchy with asymmetric layout (hero + stats grid + two-column split)
- Add micro-motion entrances via Framer Motion stagger variants
- Maintain full state coverage: success, empty, loading, error
- Keep all existing API endpoints (`adminDashboard`, `adminListUsers`, `adminListAllExpenses`, `adminListAllSettlements`, `listGroups`)

## 3. Aesthetic Direction

**Premium / Anti-Generic** (Linear / Stripe reference)

- **Typography:** Strict hierarchy — `text-headline-lg` for section titles, `text-label-sm` for labels, `text-4xl` money tabular-nums for hero metrics
- **Color:** Calibrated palette — accent for primary actions, success/warning/danger for status, surface layers for depth
- **Layout:** Asymmetric — hero stat card spans full width at top, remaining stats in a tighter grid below
- **Motion:** Perpetual micro-motion — Framer Motion `listItemVariants` stagger on stats, subtle hover lifts on cards

## 4. Layout Architecture

```
┌─────────────────────────────────────────────────────────┐
│ PageHeading: "Admin Dashboard" + subtitle               │
├─────────────────────────────────────────────────────────┐
│ HERO: Total Volume (₹X,XX,XXX) — full width, large      │
│   subtitle: "Total expense volume across all groups"    │
│   trend chip: "+12% vs last period"                     │
├─────────────────────────────────────────────────────────┐
│ Stats Grid (5 cards, responsive 2/3/5 col):             │
│   Total Users | Total Groups | Total Expenses           │
│   Pending Settlements | Completed Settlements           │
├─────────────────────────────────────────────────────────┐
│ Two-column split:                                       │
│   Left (60%): Recent Activity — chronological list      │
│   Right (40%): Quick Actions — 3 cards + status overview│
└─────────────────────────────────────────────────────────┐
```

## 5. Component Changes

| Element | Current | Proposed |
|---------|---------|----------|
| Stats layout | 6 equal cards in grid | Hero Total Volume (full width) + 5 stats in responsive grid |
| Recent Activity | Full width card | Left column (60%) in two-column split |
| Quick Actions | Full width card, 3 link-cards | Right column (40%), 3 action cards + System Status mini-card |
| Card styling | Basic Card with border | Elevated cards with hover lift, border transitions |
| Motion | None | Framer Motion `listItemVariants` stagger on stats + activity items |
| Container | `max-w-4xl mx-auto` | Full width with responsive padding (`lg:px-gutter-xl`) |

## 6. State Coverage

| State | Behavior |
|-------|----------|
| **Success** (approved) | Hero volume + full stats grid + activity feed + quick actions |
| **Empty** (no data) | Hero shows ₹0, stats show 0, activity shows EmptyState with "Create your first group" CTA, quick actions still available |
| **Loading** | Skeleton cards for hero + stats + activity shimmer |
| **Error** | StateBanner error with Retry button, partial data shown if available |

## 7. Data Flow

- `adminDashboard()` API → returns `stats` object (totalUsers, totalGroups, totalExpenses, totalAmount, pendingSettlements, completedSettlements)
- `adminListUsers()` → user count + recent users
- `adminListAllExpenses()` → expense list for activity feed + total amount
- `adminListAllSettlements()` → settlement list for activity feed + pending/completed counts
- `listGroups()` → group count
- Activity feed: merge expenses + settlements, sort by date desc, limit to 10 items
- Trend chip: approximate % change (placeholder until historical data available)

## 8. Super Admin "View as Member" Switcher

Super admins can toggle into a read-only member view of the app. This uses the existing `AppStateContext.role`/`setRole` mechanism and `RouteRoleSync`:

- **Trigger:** A "View as Member" toggle in the admin dashboard header, visible only when `isSuperAdmin`
- **Action:** Sets role to `'member'` via `setRole('member')` and navigates to `/member/home`
- **Return:** A banner on member pages (when entered via admin switcher) with "Return to Admin" that sets role back to `'admin'` and navigates to `/admin/dashboard`
- **Authorization:** Super admin only — the toggle is hidden for non-super-admin users

This reuses existing infrastructure: `RouteRoleSync` auto-syncs role to route, `AppShell` renders member vs admin sidebar based on `role`.

## 9. Files Affected

- `src/features/admin/AdminDashboardPage.tsx` — complete rewrite of layout + View as Member toggle
- `src/App.tsx` — add "Return to Admin" banner when role is member and entered via admin switcher
- `docs/specs/2026-12-27-admin-dashboard-redesign-design.md` — this document

No new dependencies required (Framer Motion and lucide-react already installed).

## 9. Acceptance Criteria

- [ ] Total Volume is the hero metric (full-width, largest text)
- [ ] 5 stat cards display below hero in responsive grid
- [ ] Recent Activity and Quick Actions in two-column split on desktop
- [ ] Stats and activity items stagger in on load (Framer Motion)
- [ ] Empty state shows ₹0 hero, 0 stats, EmptyState for activity
- [ ] Loading state shows skeletons
- [ ] Error state shows StateBanner with Retry
- [ ] Super admin sees "View as Member" toggle in dashboard header
- [ ] Clicking toggle sets role to 'member' and navigates to /member/home
- [ ] Member pages show "Return to Admin" banner when entered via switcher
- [ ] Non-super-admin users do not see the toggle
- [ ] Mobile: single column, hero stacks above stats, activity and quick actions stack vertically
- [ ] TypeScript compiles cleanly (`tsc --noEmit`)
- [ ] Build passes (`vite build`)

## 10. Out of Scope

- Charts / graphs (recharts already installed but not requested)
- Historical trend data beyond approximate % chip
- Real-time updates / WebSocket
- Export functionality

---

**Spec Self-Review:**

1. **Placeholder scan:** No TBD or TODO remaining. All sections complete.
2. **Internal consistency:** Layout matches component changes. State coverage maps to implementation. Data sources all exist in current API.
3. **Scope check:** Focused on AdminDashboardPage only. No unrelated refactoring.
4. **Ambiguity check:** Trend chip marked as approximate/placeholder. Primary metric explicitly Total Volume.

---

**Next step:** Please review this spec. If approved, I'll commit it and proceed to implementation via the writing-plans skill.
