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

## Deployment

The repository deploys the React/Vite frontend on Vercel and the Express/Prisma backend on Render.

### Render

Render reads `render.yaml` from the repository. Set these variables in the Render dashboard:

- `DATABASE_URL`: Supabase PostgreSQL Session pooler URI (port `5432`) for the persistent Render service
- `DIRECT_URL`: Supabase direct PostgreSQL URI for Prisma schema operations; if Render or your local network cannot reach the direct endpoint over IPv6, use the Session pooler URI here too
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: Supabase project credentials
- `SUPABASE_STORAGE_BUCKET`: storage bucket name (defaults to `subtrack-files`)
- `JWT_SECRET`: a strong random production secret
- `JWT_EXPIRES_IN`: token lifetime (defaults to `7d`)
- `FRONTEND_URL`: exact Vercel frontend origin
- `RESEND_API_KEY`: Resend API key used to deliver password-reset emails
- `EMAIL_FROM`: sender verified by Resend; defaults to `onboarding@resend.dev` for testing
- `NODE_ENV=production`

Set the Resend API key in the Render dashboard, not in source control or Vercel. Email requests use Resend's HTTP API with a 10-second timeout. Password recovery returns a service-unavailable response until `RESEND_API_KEY` is configured and Resend accepts the request. The backend build runs `prisma generate` and `npm run build`. Startup runs `prisma migrate deploy` before starting Express. Versioned migration files live in `backend/prisma/migrations/`.

### Supabase PostgreSQL setup

The production Prisma database is Supabase PostgreSQL. `SUPABASE_URL` and the Supabase API keys are still used for file storage; Prisma connects to PostgreSQL using `DATABASE_URL` and `DIRECT_URL`.

1. In Supabase, open the project and choose **Connect**. Copy the **Session pooler** URI (port `5432`) for `DATABASE_URL`. Copy the **Direct connection** URI for `DIRECT_URL` if the machine can reach Supabase over IPv6; otherwise use the Session pooler URI for both variables. Use Session mode, not the transaction pooler (port `6543`), for Prisma schema pushes.
2. Before switching production from Neon, export/import any existing data you need to keep. `prisma migrate deploy` applies committed migrations but does not copy rows from another database.
3. From PowerShell, push the Prisma schema to Supabase. Replace both values with the connection URIs copied from Supabase; percent-encode reserved characters in the database password.

   ```powershell
   Set-Location backend
   $env:DATABASE_URL = "<Supabase Session pooler URI>"
   $env:DIRECT_URL = "<Supabase direct URI, or Session pooler URI if direct is unreachable>"
   npx prisma migrate deploy
   npx prisma generate
   ```

4. In Render, open the `subtrack-api` service's **Environment** settings. Set `DATABASE_URL` to the Supabase Session pooler URI and `DIRECT_URL` to the direct URI (or Session pooler fallback). Save, then choose **Manual Deploy → Deploy latest commit**. The configured start command also runs `prisma migrate deploy`; check the deploy logs for success.
5. In Supabase **SQL Editor**, confirm the Prisma tables exist. If the account already exists in this new database, promote it with:

   ```sql
   UPDATE public."User"
   SET role = 'SUPER_ADMIN'::public."UserRole"
   WHERE lower(email) = lower('sachanutsav714@gmail.com')
   RETURNING id, email, role;
   ```

   If the query returns no rows, that email has not been created in Supabase yet; register the account first, then run the update.

### Vercel

Import the repository with the Vite preset. Keep `VITE_API_BASE` and `VITE_API_BASE_URL` unset or empty when using the same-origin rewrites in `vercel.json`. Never add database, Supabase service-role, or JWT secrets to Vercel.

Update the backend destination in `vercel.json` if the Render service hostname changes. After deployment, verify `/health` and login/refresh from the browser.
