# SubTrack — Project Structure Map

> Generated using the **ponytail-audit**, **site-md**, and **stitch-extract-design-md** skill methodologies.
> Project root: `C:/Users/sacha/OneDrive/Desktop/yt remainder`

---

## 1. What This Repo Does (in two sentences)

SubTrack is a consumer web application for friends to manage shared subscriptions and group expenses. It consists of a React + Vite + Tailwind frontend and a dual backend (documented as Python/FastAPI + SQLAlchemy; implemented as Node.js/Express + Prisma ORM against PostgreSQL), deployed on Vercel (frontend) and Render (backend) with Supabase PostgreSQL and Upstash Redis.

**Assumed load:** Single team / small group of users (demo tier). Not built for high concurrency.

---

## 2. Top-Level Directory Tree

```
yt remainder/                              # Project root
├── .env                                   # Frontend env (VITE_API_BASE)
├── .env.example                           # Frontend env template
├── .env.render.example                    # Render backend env template
├── .env.vercel.example                    # Vercel frontend env template
├── .gitignore
├── .oxlintrc.json                         # Oxlint config
├── .tasks/
│   └── subtrack-transform.md              # Transformation spec (subscription → expense)
├── .vscode/
├── backend/                               # Dual backend (Python FastAPI + Node Express)
│   ├── .env                               # Backend env
│   ├── .env.example
│   ├── alembic/                           # Python Alembic migrations (10 versions)
│   │   ├── versions/
│   │   │   ├── 0001_initial_auth_groups.py
│   │   │   ├── 0002_subscriptions.py
│   │   │   ├── 0003_billing_cycles_obligations.py
│   │   │   ├── 0004_manual_upi_payments.py
│   │   │   ├── 0005_in_app_reminders.py
│   │   │   ├── 0006_manual_reminder_idempotency.py
│   │   │   ├── 0007_user_profile_and_prefs.py
│   │   │   ├── 0008_shared_expenses_and_saas_basics.py
│   │   │   ├── 0009_group_upi_qr_code.py
│   │   │   └── 0010_user_upi_qr_code.py
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   ├── alembic.ini
│   │   └── __pycache__/
│   ├── app/                               # Python FastAPI app
│   │   ├── api/
│   │   │   ├── analytics.py
│   │   │   ├── auth.py
│   │   │   ├── billing.py
│   │   │   ├── deps.py
│   │   │   ├── groups.py
│   │   │   ├── payments.py
│   │   │   ├── reminders.py
│   │   │   └── subscriptions.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── database.py
│   │   │   ├── rate_limit.py
│   │   │   └── security.py
│   │   ├── main.py
│   │   ├── models/
│   │   │   ├── audit_log.py
│   │   │   ├── billing.py
│   │   │   ├── group.py
│   │   │   ├── invitation.py
│   │   │   ├── payment.py
│   │   │   ├── reminder.py
│   │   │   ├── session.py
│   │   │   ├── subscription.py
│   │   │   └── token.py
│   │   └── __pycache__/
│   ├── node_modules/                      # Node backend dependencies (zod, etc.)
│   ├── package.json                       # Node backend (Express + Prisma + Zod)
│   ├── package-lock.json
│   ├── prisma/
│   │   └── schema.prisma                  # Prisma schema (User, Group, Expense, Settlement, etc.)
│   ├── requirements.txt                   # Python dependencies
│   ├── render.yaml                        # Render deployment config (Node runtime)
│   ├── src/                               # Node/Express backend source
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   ├── prisma.ts
│   │   │   └── supabase.ts
│   │   ├── index.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   ├── index.ts
│   │   │   └── validation.ts
│   │   ├── routes/
│   │   │   ├── admin.ts
│   │   │   ├── auth.ts
│   │   │   ├── expenses.ts
│   │   │   ├── groups.ts
│   │   │   ├── notifications.ts
│   │   │   ├── settlements.ts
│   │   │   └── users.ts
│   │   ├── services/
│   │   │   ├── activity.ts
│   │   │   ├── balance.ts
│   │   │   ├── files.ts
│   │   │   └── notifications.ts
│   │   ├── types/
│   │   │   └── express.d.ts
│   │   └── utils/
│   │       ├── currency.ts
│   │       └── errors.ts
│   ├── tests/                             # Python pytest tests
│   │   ├── conftest.py
│   │   ├── test_analytics.py
│   │   ├── test_auth.py
│   │   │   ├── test_billing.py
│   │   │   ├── test_groups_invitations.py
│   │   │   ├── test_payments.py
│   │   │   ├── test_reminders.py
│   │   │   ├── test_security_hardening.py
│   │   │   └── test_subscriptions.py
│   ├── test_subtrack.db                   # SQLite test DB
│   └── tsconfig.json
├── dist/                                  # Vite build output
├── e2e/                                   # Playwright E2E tests
│   ├── a11y.spec.ts
│   ├── analytics.spec.ts
│   ├── auth.spec.ts
│   ├── billing.spec.ts
│   ├── lifecycle_and_resilience.spec.ts
│   ├── payments.spec.ts
│   ├── reminders.spec.ts
│   ├── smoke.spec.ts
│   ├── subscriptions.spec.ts
│   ├── playwright.config.ts
│   └── test-results/
├── index.html                             # Vite entry HTML
├── node_modules/                          # Frontend dependencies
├── package.json                           # Frontend (React 19 + Vite + Tailwind v4)
├── package-lock.json
├── public/
│   ├── favicon.svg
│   └── icons.svg
├── screenshots/                           # Screenshot artifacts
├── screenshots.cjs                        # Screenshot generation script
├── src/                                   # Frontend React source
│   ├── App.tsx                            # App shell + routing
│   ├── index.css                          # Design system tokens (Tailwind v4)
│   ├── main.tsx                           # Entry point
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppHeader.tsx
│   │   │   ├── AppShell.tsx
│   │   │   ├── PageHeading.tsx
│   │   │   └── Sidebar.tsx
│   │   └── ui/
│   │       ├── Avatar.tsx
│   │       ├── Button.tsx
│   │       ├── Card.tsx
│   │       ├── ConfirmDialog.tsx
│   │       ├── EmptyState.tsx
│   │       ├── FormControls.tsx
│   │       ├── LoadingSkeleton.tsx
│   │       ├── Modal.tsx
│   │       ├── StateBanner.tsx
│   │       └── Toast.tsx
│   ├── context/
│   │   ├── AppStateContext.tsx
│   │   ├── AuthContext.tsx
│   │   └── ToastContext.tsx
│   ├── data/
│   │   └── mockData.ts                    # Mock seed data (subscription domain)
│   ├── features/
│   │   ├── admin/
│   │   │   ├── AdminDashboardPage.tsx
│   │   │   ├── AdminExpensesPage.tsx
│   │   │   ├── AdminGroupsPage.tsx
│   │   │   ├── AdminSettingsPage.tsx
│   │   │   └── AdminUsersPage.tsx
│   │   ├── auth/
│   │   │   ├── AuthLayout.tsx
│   │   │   ├── LoginPage.tsx
│   │   │   └── RegisterPage.tsx
│   │   └── member/
│   │       ├── AddExpensePage.tsx
│   │       ├── ExpenseDetailPage.tsx
│   │       ├── MemberDashboardPage.tsx
│   │       ├── MemberGroupDetailPage.tsx
│   │       ├── MemberGroupsPage.tsx
│   │       ├── MemberProfilePage.tsx
│   │       ├── SettlementPage.tsx
│   │       └── TransactionHistoryPage.tsx
│   ├── services/
│   │   ├── apiClient.ts
│   │   └── mockService.ts
│   ├── types/
│   │   └── domain.ts                      # Domain types (subscription domain)
│   └── utils/
│       └── format.ts
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts                         # Vite + React + Tailwind v4
└── vercel.json                            # Vercel routing + proxy to Render
```

---

## 3. Architecture & Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend Framework | React 19 + TypeScript | UI components and state |
| Build Tool | Vite 8 | Dev server, HMR, production build |
| Styling | Tailwind CSS v4 | Utility-first CSS, design tokens |
| Icons | lucide-react | Iconography |
| Charts | recharts | Data visualization |
| QR Codes | qrcode | QR generation |
| Routing | react-router-dom v7 | Client-side routing |
| State | React Context (AppState, Auth, Toast) | Global state management |
| Backend (Node) | Express 4 + TypeScript + Prisma | REST API, auth, groups, expenses, settlements |
| Backend (Python) | FastAPI + SQLAlchemy 2.x + Alembic | Documented alternative backend |
| Database | PostgreSQL (Supabase) | Primary data store |
| Cache/Rate Limit | Redis (Upstash) | Session rate limiting |
| Auth | JWT (access + refresh) + HttpOnly cookies | Authentication |
| E2E Testing | Playwright | Smoke, a11y, feature tests |
| Deployment | Vercel (frontend) + Render (backend) | Free-tier hosting |

---

## 4. Backend Dual-Implementation Issue

The repo contains **two parallel backend implementations**:

1. **Python/FastAPI** (`backend/app/`, `backend/alembic/`, `backend/tests/`, `backend/requirements.txt`) — documented extensively in README.md as the primary backend.
2. **Node.js/Express + Prisma** (`backend/src/`, `backend/prisma/schema.prisma`, `backend/package.json`) — actual code present, configured in `render.yaml` with `runtime: node`.

The README describes Python setup (venv, pip, alembic, uvicorn, celery) but `render.yaml` deploys the Node backend. This is a **documentation/code mismatch** that should be resolved.

---

## 5. Frontend Route Map

### Public Routes
| Path | Component | Purpose |
|------|-----------|---------|
| `/` | AppShell → redirects | Landing / redirect |
| `/login` | LoginPage | Auth login |
| `/register` | RegisterPage | Auth registration |

### Member Routes (auth required)
| Path | Component | Purpose |
|------|-----------|---------|
| `/member/home` | MemberDashboardPage | Dashboard |
| `/member/groups` | MemberGroupsPage | Groups list |
| `/member/groups/:id` | MemberGroupDetailPage | Group detail (tabs) |
| `/member/expenses/:id` | ExpenseDetailPage | Expense detail |
| `/member/settlements` | SettlementPage | Settlement center |
| `/member/activity` | TransactionHistoryPage | Transaction history |
| `/member/profile` | MemberProfilePage | Profile |

### Admin Routes (super_admin required)
| Path | Component | Purpose |
|------|-----------|---------|
| `/admin/dashboard` | AdminDashboardPage | Admin overview |
| `/admin/users` | AdminUsersPage | User management |
| `/admin/groups` | AdminGroupsPage | Group management |
| `/admin/expenses` | AdminExpensesPage | Expense oversight |
| `/admin/settings` | AdminSettingsPage | App settings |

---

## 6. Design System (extracted from `src/index.css`)

| Token | Value | Role |
|-------|-------|------|
| Background | `#F6F6F2` | Warm off-white page background |
| Text | `#171923` | Near-black primary text |
| Accent | `#C9F36A` | Lime green primary CTA / accent |

**Vibe:** Premium minimalism — warm, breathable, high contrast, refined cards.

**Components already present:** Button, Card, Modal, Avatar, Toast, LoadingSkeleton, EmptyState, ConfirmDialog, StateBanner, FormControls, AppShell, Sidebar, AppHeader, PageHeading.

---

## 7. Database Schema (Prisma — Node backend)

| Model | Key Fields | Purpose |
|-------|-----------|---------|
| `User` | id, email, passwordHash, role, avatarUrl | Auth users |
| `Group` | id, name, description, currency, ownerId | Expense groups |
| `GroupMember` | id, groupId, userId, role, status, upiHandle | Group membership |
| `Expense` | id, groupId, title, amount, category, paidById, splitMethod | Expenses |
| `ExpenseShare` | id, expenseId, memberId, amount, paid | Split shares |
| `Settlement` | id, groupId, fromMemberId, toMemberId, amount, status | Settlements |
| `Payment` | id, settlementId, memberId, amount, status, screenshotUrl | Payment proofs |
| `PaymentProfile` | id, userId, upiHandle, qrCodeUrl | UPI payment profile |
| `UploadedFile` | id, userId, fileName, filePath, bucket | File uploads |
| `Notification` | id, userId, title, body, type, read | In-app notifications |
| `Activity` | id, groupId, actorId, action, target, category | Activity feed |

---

## 8. Migration History (Alembic — Python backend)

| Version | Description |
|---------|-------------|
| 0001 | Initial auth + groups |
| 0002 | Subscriptions |
| 0003 | Billing cycles + obligations |
| 0004 | Manual UPI payments |
| 0005 | In-app reminders |
| 0006 | Manual reminder idempotency |
| 0007 | User profile + prefs |
| 0008 | Shared expenses + SaaS basics |
| 0009 | Group UPI QR code |
| 0010 | User UPI QR code |

---

## 9. E2E Test Coverage (Playwright)

| Spec File | Coverage |
|-----------|----------|
| `smoke.spec.ts` | Basic app smoke tests |
| `auth.spec.ts` | Authentication flows |
| `billing.spec.ts` | Billing / subscription flows |
| `payments.spec.ts` | Payment flows |
| `reminders.spec.ts` | Reminder flows |
| `subscriptions.spec.ts` | Subscription flows |
| `analytics.spec.ts` | Analytics |
| `a11y.spec.ts` | Accessibility (axe-core) |
| `lifecycle_and_resilience.spec.ts` | Edge cases, resilience |

---

## 10. Deployment Configuration

| File | Purpose |
|------|---------|
| `vercel.json` | Vercel rewrites (proxy `/auth/*`, `/groups`, `/expenses`, etc. to Render backend) + security headers |
| `render.yaml` | Render web service (Node runtime, rootDir: backend, build: `npm install && npx prisma generate && npm run build`, start: `npx prisma migrate deploy && npm start`) |
| `docker-compose.yml` | Local PostgreSQL + Redis |

---

## 11. Transformation Spec (`.tasks/subtrack-transform.md`)

The repo is mid-transformation from a **subscription billing manager** to a **group expense-sharing app** (SubTrack). Key changes:

**Keep (do not touch):**
- `src/index.css` — design tokens already match spec
- `src/components/ui/` — reusable UI components
- `src/main.tsx`, `vite.config.ts`, `tsconfig*.json`, `package.json`, `public/`

**Replace:**
- `src/types/domain.ts` → expense-sharing types (User, Group, Member, Expense, Settlement, Activity)
- `src/data/mockData.ts` → expense seed data
- `src/services/mockService.ts` → expense CRUD service
- `src/services/apiClient.ts` → new endpoints
- `src/context/AuthContext.tsx` → Super Admin + group membership
- `src/App.tsx` → new routing (12 screens)
- `src/components/layout/AppShell.tsx`, `Sidebar.tsx` → new nav structure
- `src/features/auth/LoginPage.tsx` → redesign
- All member + admin feature pages → 12 expense screens

**12 target screens:**
1. LoginPage
2. MemberDashboardPage
3. MemberGroupsPage
4. MemberGroupDetailPage (tabs: Overview, Expenses, Members, Settlements)
5. AddExpensePage/Modal
6. ExpenseDetailPage
7. SettlementPage
8. TransactionHistoryPage
9. MemberProfilePage
10. AdminDashboardPage
11. AdminUsersPage
12. AdminGroupsPage (+ AdminExpensesPage, AdminSettingsPage)

---

## 12. Key Findings (ponytail-audit style)

### Must fix
1. **Backend dual implementation** — Python FastAPI documented in README, Node/Express implemented in code and configured in render.yaml. The README setup instructions (venv, pip, alembic, uvicorn, celery) will not work for the deployed Node backend. **Fix:** Align README with the Node backend or vice versa.
2. **Domain mismatch** — Current frontend code is subscription-domain (types, mock data, pages) but the transformation spec requires expense-sharing domain. The app is in a half-transformed state. **Fix:** Complete the transformation per `.tasks/subtrack-transform.md`.
3. **No tests for Node backend** — Python `tests/` exist but Node `backend/src/` has no test files. **Fix:** Add tests for Node backend routes and services.

### Should fix
4. **Unused Python backend code** — If Node is the deployed backend, the Python `app/`, `alembic/`, `tests/` are dead code that still needs maintenance. **Fix:** Either remove Python backend or make it the primary and remove Node.
5. **Mock service facade** — `mockService.ts` and `mockData.ts` are subscription-domain and need replacement with expense-domain equivalents. **Fix:** Per transformation spec Phase 1.
6. **AuthContext lacks Super Admin flag** — No `isSuperAdmin` check; admin routes may not be properly protected. **Fix:** Add Super Admin role enforcement.

### Nice to have
7. **Consolidate env files** — `.env`, `.env.example`, `.env.render.example`, `.env.vercel.example` have overlapping but divergent variables. **Fix:** Unify into a single documented set.
8. **Add design-system tokens file** — Colors are currently only in `src/index.css`; extracting to a tokens file would help the transformation. **Fix:** Create `src/design-tokens.ts` or similar.

---

## 13. Verdict

**Healthy but in transition.** The codebase has a solid foundation (React 19, Vite, Tailwind v4, Prisma schema, Playwright E2E, Vercel + Render deployment) but is mid-transformation from subscription billing to group expense sharing. The backend duplication (Python vs Node) is the highest-risk issue. Complete the transformation per `.tasks/subtrack-transform.md` and align the README with the actual deployed backend.

**Lean:** No major bloat detected. The `backend/node_modules/` contains `zod` v3 and v4 duplicates (from nested installs) — could save ~2MB by deduplicating.

**Not checked:** The Python FastAPI runtime was not executed; Node backend was not started; E2E tests were not run against a live backend.
