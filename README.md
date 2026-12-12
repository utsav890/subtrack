# SubTrack

**Shared subscriptions, without the awkward reminders.**

SubTrack is a consumer web application for friends to manage shared subscriptions. It currently includes:
- **Phase 1**: Responsive React + TypeScript + Vite + Tailwind CSS UI prototype and Playwright smoke suite.
- **Phase 3A**: FastAPI + SQLAlchemy 2.x + Alembic + PostgreSQL backend for authentication, group memberships, invitations, refresh sessions, and audit logs.

> **Scope note:** Subscription plans, billing cycles, payments/checkouts, and reminders in the UI remain explicitly labeled **demo data** until their backend API phases are built.

---

## Prerequisites

- **Node.js** 20+ and **npm** 10+
- **Python** 3.12+
- **Docker** & **Docker Compose** (for local PostgreSQL 16)

---

## Environment Variables

Copy `.env.example` to `.env` and replace placeholder secrets before running:

```bash
cp .env.example .env
```

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | SQLAlchemy connection string | `postgresql+psycopg://subtrack:subtrack_dev_password@localhost:5432/subtrack` |
| `JWT_SECRET_KEY` | Signing secret for short-lived access JWTs (min 32 chars in prod) | dev placeholder |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime (minutes) | `15` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh session lifetime (days) | `7` |
| `INVITATION_EXPIRE_HOURS` | One-time group invitation lifetime (hours) | `72` |
| `PASSWORD_RESET_EXPIRE_MINUTES` | Password reset token lifetime (minutes) | `30` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173` |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | Max auth requests per window | `20` |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | Rate-limit window in seconds | `60` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Dev seed admin credentials (never use weak defaults in prod) | `sacha@subtrack.dev` |
| `SEED_MEMBER_EMAIL` / `SEED_MEMBER_PASSWORD` | Dev seed member credentials | `neha@subtrack.dev` |
| `VITE_API_BASE_URL` | Frontend API base URL | `http://localhost:8000` |

---

## Backend Setup (PostgreSQL + FastAPI)

### 1. Start PostgreSQL & Redis with Docker Compose
```bash
docker compose up -d postgres redis
```

### 2. Create Python virtual environment & install dependencies
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Run Alembic migrations
```bash
cd backend
alembic upgrade head
```

### 4. Seed development data (1 admin, 1 member, "Weekend Crew")
```bash
cd backend
python -m app.seed
```

### 5. Start FastAPI server & Celery worker/beat (in-app reminders)
```bash
cd backend
uvicorn app.main:app --reload --port 8000
# Optional for automated daily reminders (09:00 Asia/Kolkata):
celery -A app.worker.celery_app worker --loglevel=info
celery -A app.worker.celery_app beat --loglevel=info
```

---

## Frontend Setup (React + Vite)

```bash
npm install
npm run dev
```
The app runs at `http://localhost:5173`. In development (`import.meta.env.DEV`), a **Demo UI** switcher appears in the header for previewing Admin/Member layouts only; it never grants backend permissions.

### Production build
```bash
npm run build
```

---

## Running Tests

### Backend unit & integration tests (`pytest`)
Uses an isolated SQLite test database by default (or `TEST_DATABASE_URL` if provided):
```bash
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v
```

### Frontend lint & production build
```bash
npm run lint
npm run build
```

### End-to-End Playwright & Accessibility tests
```bash
npm run test:e2e
npm run test:a11y
```

### Complete Local Release Verification Sequence (Windows PowerShell)
```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest tests -v; cd ..
npm run lint
npm run build
Remove-Item -Force -ErrorAction SilentlyContinue backend\e2e_subtrack.db; npm run test:e2e
npm audit --omit=dev
backend\.venv\Scripts\pip-audit.exe -r backend\requirements.txt
```

---

## Free Demo Deployment (Vercel + Render Free + Neon + Upstash)

> **Hobby/Demo Notice:** This free-tier stack is intended strictly for demonstration and personal testing. **Upgrade to paid, durable infrastructure (always-on backend, managed worker/scheduler, automated backups, and dedicated database tiers) before relying on SubTrack for important financial records.**

### Architecture & Free-Tier Behavior
- **Frontend (Vercel):** Hosts the React/Vite SPA and proxies API paths (`/health`, `/auth/*`, `/groups/*`, and `POST /invitations/accept`) same-origin to Render via `vercel.json`. The frontend uses relative API URLs in production so `HttpOnly; Secure; SameSite=Lax; Path=/auth` cookies work seamlessly without third-party cookie issues.
- **Backend (Render Free Web Service):** Hosts FastAPI only (`render.yaml`). **Sleeps after 15 minutes of inactivity**; the first request after idle incurs a **30–60 second cold-start delay**.
- **PostgreSQL (Neon Free):** Persistent managed PostgreSQL (`DATABASE_URL`).
- **Redis (Upstash Free):** TLS Redis (`REDIS_URL` with `rediss://...`) for multi-worker auth rate limiting.
- **Scheduled Reminders Disabled:** `DEPLOYMENT_PROFILE=free_demo` and `ENABLE_SCHEDULED_REMINDERS=false` disable Celery Worker and Celery Beat on Render Free. Manual in-app reminders (`Send reminder`) and in-app notifications continue working normally.

### Step-by-Step Setup

1. **Create Neon PostgreSQL Database**
   - Create a free project in Neon and copy the pooled or direct PostgreSQL connection string.
   - Format for SQLAlchemy + psycopg: `postgresql+psycopg://<user>:<password>@<host>/<db>?sslmode=require`.

2. **Create Upstash Redis Database**
   - Create a free Redis database in Upstash and copy the **TLS** connection URL (`rediss://default:<password>@<host>:<port>`).

3. **Create Render Free Web Service**
   - Connect your repository in Render (uses `render.yaml` with `rootDir: backend`, `buildCommand: pip install -r requirements.txt`, `startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT`, `healthCheckPath: /health`).
   - Set these environment variables in the **Render Dashboard** (see `.env.render.example` for all variable names; never commit secrets):
     - `ENVIRONMENT=production`
     - `DEPLOYMENT_PROFILE=free_demo`
     - `ENABLE_SCHEDULED_REMINDERS=false`
     - `DATABASE_URL` (from Neon)
     - `REDIS_URL` (from Upstash `rediss://...`)
     - `JWT_SECRET_KEY` (strong random secret, >= 32 characters)
     - `CORS_ORIGINS` (exact Vercel production origin, e.g. `https://your-app.vercel.app`, never `*`)

4. **Run Alembic Migrations Safely**
   - From a trusted local shell (or Render one-off shell) pointing `DATABASE_URL` at Neon:
     ```bash
     cd backend
     alembic upgrade head
     ```
   - Verify `/health` on Render returns `{"status":"ok","scheduled_reminders_enabled":false}`.

5. **Create the First Administrator (Without Dev Seed Data)**
   - **Never run `python -m app.seed` in production** (it is blocked when `ENVIRONMENT=production`).
   - Open your deployed Vercel URL `/register` (or `POST /auth/register`) to register the first user, then create your first group via `/groups` (or UI). That user becomes `super_admin` of the new group.

6. **Create & Deploy the Vercel Frontend**
   - Update `vercel.json` rewrite destinations if your Render service hostname differs from `https://subtrack-api.onrender.com`.
   - Import the repository in Vercel (Vite preset).
   - Leave `VITE_API_BASE_URL` **unset** (or empty) so production uses relative same-origin proxy paths (see `.env.vercel.example`). **Never add `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, or payment secrets to Vercel.**
   - Deploy to production, then confirm Render `CORS_ORIGINS` matches your exact Vercel `https://...` domain.

7. **Post-Deploy Verification Checklist**
   - Register/login -> verify `subtrack_refresh_token` cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/auth`.
   - Refresh browser on a protected route (`/admin/overview`) -> verify session restores via `/auth/refresh`.
   - Test unauthenticated redirect to `/login` and invitation link `/invitations/accept?token=...`.
   - Test subscription creation, billing cycle generation, member manual-UPI submission, admin approval/rejection, CSV export (`/admin/reports`), and manual in-app reminder + member notification read state.

8. **Rollback & Manual Database Export**
   - **Rollback:** Use Vercel **Instant Rollback** for frontend regressions and Render **Rollback** to a previous deploy for backend regressions.
   - **Database Backup / Export:** Export financial records anytime via `/admin/reports` CSV export in the UI, and take full PostgreSQL snapshots using `pg_dump "$DATABASE_URL" > subtrack_backup.sql` against Neon.
