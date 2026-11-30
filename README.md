# HRMS AI — Talent Intelligence & Internal Hiring Platform

Production-ready internal HR & recruiting platform built with **FastAPI + async PostgreSQL (Neon)** and **React 18 + TypeScript + Tailwind CSS**. Upload single or bulk CVs (PDF/DOCX with OCR fallback), inspect AI-generated candidate briefs, career timelines, and interactive skill-to-role graphs, run deterministic 0–100 JD match scoring, manage drag-and-drop hiring pipelines, schedule interviews with blind scorecards, track hiring analytics, and govern workspace settings, DPDP compliance, and opt-in growth workflows.

---

## Core Capabilities

### Resume Intelligence & Candidate Clarity
- **AI CV Parsing & Bulk Queue:** Single and bulk PDF/DOCX uploads with automatic OCR fallback (Tesseract / Gemini multimodal), magic-byte validation, duplicate detection (normalized email, normalized phone, `pg_trgm` fuzzy name), and review-before-save editing.
- **Candidate Brief, Timeline & Skill Evidence:** Lazy-cached AI candidate brief (deterministic fallback when AI is off/unavailable), normalized career timeline with study windows (real or estimated), gap/overlap markers, employment-type-aware tenure stats, whole-CV skill evidence, and informational-only consistency checks (never altering JD match scores).
- **Hybrid & Natural-Language Search:** Full-text (`tsvector`), `pg_trgm`, optional `pgvector` semantic search, and natural-language queries (e.g., `"Python, 3+ yrs, Pune, notice < 30 days"`).
- **Interactive Skill Graph & Candidate Comparison:** Side-by-side comparison (up to 3 candidates), blind screening mode (`blind=true`), and multi-page Shortlist Pack PDF / XLSX exports.

### Jobs, Pipeline & Productivity
- **Drag-and-Drop Kanban Pipeline:** Stage movement with optimistic updates, 10-second **Undo move** banner, auto-email stage indicator from Settings, immutable stage transition history, and silver-medalist resurfacing.
- **Deterministic JD Matching:** Explainable 0–100 match scoring with canonical skill normalization & alias management, adjacent-skill hints, and one-sentence explanations.
- **Bento Dashboard & Notifications:** 14-day candidate sparkline, open roles, interviews this week, pending offers, average time-to-hire, Needs Attention alerts, persisted in-app notifications (`60s` polling), and scheduled reminders/digests.
- **Saved Views, Bulk Actions & Talent Pools:** Private/shared candidate filter views, bulk add-to-pool and bulk delete with impact confirmation, and dedicated `/pools` management (CRUD, rename, merge pools).
- **Command Palette & Themes:** `Ctrl/Cmd+K` global navigation/search, **Ocean Teal** (light) and **Midnight** (dark) semantic themes, comfortable/compact density persisted per user (`users.preferences`), cross-tab theme/sign-out sync, and `@tanstack/react-query` shared cache.

### Interviews, Scorecards, Outreach & Offers
- **Interviews & `.ics` Calendar Invites:** UTC storage with `Asia/Kolkata` (IST) + local timezone indicator, List / By-Day toggle, interviewer scheduling conflict checks (`GET /api/v1/interviews/conflicts`), and RFC 5545 `.ics` invite downloads (`CALENDAR_PROVIDER=ics`; Google Calendar OAuth sync is intentionally skipped unless configured).
- **Blind Scorecards:** 1–5 weighted competency templates; assigned interviewers cannot view peer scorecards until submitting their own, and `viewer` sees aggregates only.
- **Email Templates & Offers:** Pluggable `EmailSender` (`console` dev default, `smtp` in production) with template version history/restore, immutable sent email logs, mandatory confirmation for rejections, and CTC-protected offer management synced with `offer`/`hired` stages.
- **Hiring Analytics:** Funnel conversion, time-in-stage, time-to-hire, source performance, and SLA stuck-candidate alerts with URL-synced filters (`?job=&start=&end=`) and CSV export.

### Settings, Team, Audit & Privacy (DPDP)
- **Typed Settings Hub (`/settings`):** 22 database-backed settings (`app_settings`) with env fallbacks, min/max validation, explicit effect declarations (`live`, `recompute`, `new_only`), impact preview before save, reset-to-default, and `hiring_checks_settings_version` cache invalidation.
- **Account, Team & Audit (`/account`, `/team`, `/audit`):** Self-service profile/password/sessions, single-use 30-minute forgot/reset password links, admin team lifecycle with last-admin & self-demotion guards and immediate refresh-token revocation on role change/deactivation, and paginated Audit Log explorer with audited CSV exports.
- **Privacy & DPDP (`/privacy`):** Retention purge, India DPDP erasure & consent-withdrawal request ledger with cascading full PII/file deletion and PII-free compliance hashes, plus admin legacy section remapping.

### Opt-In Growth Modules (All Default OFF)
Enable independently via environment flags in `backend/.env`:
- **Public Careers Portal (`/careers`, `ENABLE_PUBLIC_CAREERS`):** Unauthenticated listing of open, `is_public=true` roles (no internal metadata exposed) and direct apply form with honeypot, IP rate limiting, PDF/DOCX magic-byte validation, DPDP consent notice version capture, and recruiter notifications.
- **JD Writer & Inclusive-Language Checker (`ENABLE_JD_WRITER`):** Drafts or improves JDs and flags gendered/age-coded/biased terms with neutral suggestions (keeps last 5 drafts per user; never auto-saves to a Job).
- **Requisitions Approval Workflow (`/requisitions`, `ENABLE_REQUISITIONS`):** Recruiters submit headcount requests; admins approve/reject with review notes, automatically creating a draft `Job` on approval.
- **Referral Tracking:** Captures `referrer_name` and managed `source_options` across candidates, applications, and source analytics.
- **Offer Letter PDF Templates (`ENABLE_OFFER_LETTERS`):** Reusable templates generating immutable `offer_letters` snapshots streamed as `reportlab` PDFs (`admin`/`recruiter` only; `403` for `viewer`; downloads audited).
- **TOTP 2FA & Optional OIDC Status (`ENABLE_TOTP_2FA`, `REQUIRE_ADMIN_2FA`, `ENABLE_OIDC_SSO`):** Zero-dependency pure-Python RFC 6238 authenticator enrolment, 8 single-use hashed recovery codes, `2FA_REQUIRED` login flow, and admin 2FA reset.

---

## Tech Stack

- **Frontend:** React 18, Vite 5, TypeScript, Tailwind CSS (Ocean Teal light + Midnight dark tokens), `@tanstack/react-query`, `@dnd-kit`, `react-dropzone`, Lucide Icons, Vitest + Testing Library
- **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 async + `asyncpg`, Alembic (`0001`–`0014`), `reportlab` (PDF), `openpyxl` (XLSX), `pypdf`/`python-docx`/`pymupdf`
- **Auth & Security:** Argon2id password hashing, short-lived PyJWT bearer tokens in memory, rotating `HttpOnly` refresh cookies with reuse detection, login brute-force lockout, RBAC (`admin`, `recruiter`, `viewer`), optional RFC 6238 TOTP 2FA
- **Database:** PostgreSQL 16 / Neon Lakebase Postgres (`JSONB`, `tsvector`, `pg_trgm`, optional `pgvector`)
- **AI:** Google Gemini (`google-genai`) structured output (also supports OpenRouter) with deterministic offline fallbacks
- **Storage:** `BaseStorage` abstraction — `LocalStorage` (dev default) and `S3Storage` (Cloudflare R2 / S3) streamed strictly through authenticated routes

---

## Workspace Routes & Role Access

| Route | Purpose | Roles |
|---|---|---|
| `/login` | Sign in, 2FA verification, forgot/reset password | Public |
| `/careers` | Public job board & direct CV application (when enabled) | Public |
| `/` | Bento Dashboard, KPIs, Needs Attention, NL search | All authenticated |
| `/candidates`, `/candidates/:id`, `/compare` | Candidate directory, Saved Views, bulk actions, profile/brief/timeline/graph, compare | All authenticated (write actions: `admin`, `recruiter`) |
| `/jobs`, `/jobs/:id` | Job listings, JD Writer, Kanban pipeline, Ranked Matches, Silver Medalists | All authenticated (write actions: `admin`, `recruiter`) |
| `/requisitions` | Hiring requisition requests & admin approval | All authenticated (approve: `admin`) |
| `/pools` | Talent Pools CRUD, rename, merge, members | All authenticated (write: `admin`, `recruiter`) |
| `/interviews` | My Interviews (IST + local TZ, List/By-Day), `.ics`, scorecard & email templates | All authenticated (templates: `admin`) |
| `/analytics` | Hiring funnel, velocity, sources, stuck SLAs, URL filters & CSV export | All authenticated |
| `/upload`, `/review` | Single & bulk CV upload, parse queue, review-before-save | `admin`, `recruiter` |
| `/notifications` | In-app notification center & mark-read controls | All authenticated |
| `/account` | Profile, appearance/density, password, active sessions, TOTP 2FA | All authenticated |
| `/settings` | Typed Workspace Settings hub, skills/aliases, templates, integrations | `admin`, `recruiter` |
| `/team`, `/audit`, `/privacy` | Team user lifecycle, Audit Log explorer/CSV, DPDP erasure & retention | `admin` |

---

## Quick Start (Local Development)

### 1. Backend

```bash
cd backend
cp .env.example .env
# Edit backend/.env with DATABASE_URL, DATABASE_URL_UNPOOLED, GEMINI_API_KEY, SECRET_KEY

python -m venv venv
# Windows PowerShell: .\venv\Scripts\Activate.ps1
# macOS / Linux:      source venv/bin/activate
pip install -r requirements.txt

# Apply database migrations (0001 -> 0014; uses DATABASE_URL_UNPOOLED)
alembic upgrade head

# Create an initial admin account
python -m app.scripts.create_admin --email admin@company.com --password "strong-password" --name "Admin" --role admin

# Start API server
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

- **Frontend:** http://localhost:5173 (sign in at `/login`)
- **Backend OpenAPI Docs:** http://localhost:8000/docs

---

## Environment Variables (`backend/.env.example`)

### Core, Database & Storage
| Variable | Description | Default |
|---|---|---|
| `APP_ENV` | `development` or `production` (`production` enforces ≥32-char `SECRET_KEY`) | `development` |
| `BACKEND_URL` / `FRONTEND_URL` | Base URLs used for reset links and CORS context | `http://localhost:8000` / `http://localhost:5173` |
| `DATABASE_URL` | Pooled async Postgres URL (`postgresql+asyncpg://...`) | local Postgres |
| `DATABASE_URL_UNPOOLED` | Direct Postgres URL used by Alembic migrations | — |
| `STORAGE_BACKEND` | `local` (default), `s3`, or `r2` | `local` |
| `UPLOAD_DIR` / `MAX_FILE_SIZE_MB` / `ALLOWED_EXTENSIONS` | Local upload directory, size cap, allowed CV extensions | `./uploads` / `10` / `.pdf,.docx` |
| `S3_ENDPOINT_URL`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PREFIX` | Cloudflare R2 / S3 configuration when `STORAGE_BACKEND` is `s3` or `r2` | — |
| `CORS_ORIGINS` | Allowed frontend origins (JSON array or comma-separated) | `["http://localhost:5173"]` |

### AI, Parsing, Clarity & Analytics
| Variable | Description | Default |
|---|---|---|
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Google Gemini (or OpenRouter `sk-or-`) key & model | `""` / `gemini-2.0-flash` |
| `ENABLE_SEMANTIC_SEARCH` / `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | pgvector + Gemini semantic search & matching | `true` / `gemini-embedding-001` / `768` |
| `ENABLE_CANDIDATE_BRIEF` / `CANDIDATE_BRIEF_TIMEOUT_SECONDS` | AI candidate brief generation (deterministic fallback when off) | `true` / `25` |
| `ENABLE_INTERVIEW_QUESTIONS` / `ENABLE_NL_SEARCH` | AI interview questions & natural-language candidate search | `true` / `true` |
| `ENABLE_OCR_FALLBACK` / `OCR_MIN_TEXT_LENGTH` | OCR fallback for scanned PDFs | `true` / `40` |
| `BULK_UPLOAD_MAX_FILES` / `REDIS_URL` | Bulk upload batch cap & optional Redis/ARQ queue (falls back to FastAPI `BackgroundTasks`) | `25` / — |
| `TIMELINE_GAP_THRESHOLD_MONTHS` / `SHORT_STINT_MAX_MONTHS` / `EXPERIENCE_MISMATCH_YEARS_THRESHOLD` | Default career timeline & consistency-check thresholds (overridable in `/settings`) | `3` / `12` / `1.5` |
| `EDU_DURATION_BACHELORS_MONTHS` / `EDU_DURATION_MASTERS_MONTHS` / `EDU_DURATION_DIPLOMA_MONTHS` / `EDU_ESTIMATED_GRADUATION_MONTH` | Estimated study window lengths (months) & graduation month (`6` = June) | `48` / `24` / `36` / `6` |
| `COUNT_INTERNSHIPS_IN_EXPERIENCE` | Whether internship/trainee roles count toward `years_experience` | `true` |
| `STUCK_APPLIED_DAYS` / `STUCK_SCREENED_DAYS` / `STUCK_INTERVIEW_DAYS` / `STUCK_OFFER_DAYS` | Default per-stage SLA thresholds in days (overridable in `/settings`) | `7` / `7` / `10` / `7` |
| `DUPLICATE_NAME_SIMILARITY_THRESHOLD` | `pg_trgm` fuzzy name duplicate threshold (`0.0`–`1.0`) | `0.6` |

### Auth, Email, Calendar, Retention & Observability
| Variable | Description | Default |
|---|---|---|
| `SECRET_KEY` | JWT signing key (must be ≥32 random chars in `production`) | `change-me-in-production` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` / `REFRESH_TOKEN_EXPIRE_DAYS` | Access JWT TTL (min) & rotating `HttpOnly` refresh cookie TTL (days) | `15` / `7` |
| `REFRESH_COOKIE_NAME` / `REFRESH_COOKIE_SECURE` / `REFRESH_COOKIE_SAMESITE` | Refresh cookie configuration (`Secure` auto-enabled in production) | `hrms_refresh_token` / auto / `lax` |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` / `LOGIN_LOCKOUT_MINUTES` | Login rate-limiting & lockout policy | `5` / `15` / `15` |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` / `BOOTSTRAP_ADMIN_NAME` | Optional auto-seeded initial admin on startup | — |
| `DEFAULT_TIMEZONE` / `CALENDAR_PROVIDER` | Display timezone & calendar provider (`ics` default) | `Asia/Kolkata` / `ics` |
| `EMAIL_BACKEND` / `SMTP_HOST` / `SMTP_PORT` / `SMTP_USERNAME` / `SMTP_PASSWORD` / `SMTP_FROM_EMAIL` / `SMTP_USE_TLS` | Pluggable email sender (`console` or `smtp`) | `console` / `587` |
| `ORPHAN_MAX_AGE_HOURS` / `ORPHAN_CLEANUP_INTERVAL_MINUTES` / `ENABLE_CLEANUP_SCHEDULER` / `RETENTION_DAYS` | Scheduled orphan CV cleanup, notification reminders & retention purge (`0` disables purge) | `24` / `60` / `true` / `365` |
| `INBOUND_EMAIL_WEBHOOK_SECRET` | Shared `X-Inbound-Webhook-Secret` header for inbound email CV ingestion | — |
| `SENTRY_DSN` / `SENTRY_TRACES_SAMPLE_RATE` | Optional Sentry error tracking (`send_default_pii=False` strictly enforced) | — / `0.1` |

### Opt-In Growth Feature Flags (Phase D — Default OFF)
| Variable | Description | Default |
|---|---|---|
| `ENABLE_PUBLIC_CAREERS` | Enable public `/careers` page & unauthenticated apply endpoint (or toggle `careers_page_enabled` in `/settings`) | `false` |
| `ENABLE_JD_WRITER` | Enable JD writer/improver & deterministic inclusive-language checker | `false` |
| `ENABLE_REQUISITIONS` | Enable hiring requisitions approval workflow (`POST /api/v1/requisitions/*`) | `false` |
| `ENABLE_OFFER_LETTERS` | Enable offer letter templates & immutable `reportlab` PDF snapshots | `false` |
| `ENABLE_TOTP_2FA` / `REQUIRE_ADMIN_2FA` | Enable RFC 6238 TOTP 2FA and optional mandatory admin 2FA | `false` / `false` |
| `ENABLE_OIDC_SSO` / `OIDC_ISSUER_URL` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | Optional OIDC SSO configuration status endpoint | `false` / — |

---

## Deployment Topology (Vercel + Render + Neon + R2)

```text
Browser (https://your-app.vercel.app)
   │  same-origin requests to /api/v1/* (HttpOnly; SameSite=Lax; Secure cookie)
   ▼
Vercel Edge (vercel.json)
   ├── /api/(.*)  ──► https://<your-render-service>.onrender.com/api/$1
   └── /(.*)      ──► /index.html (React SPA)
                         │
                         ▼
                  Render Web Service (FastAPI + Alembic preDeployCommand)
                    ├── Neon Lakebase Postgres (pooled DATABASE_URL + unpooled migrations)
                    └── Cloudflare R2 / S3 (STORAGE_BACKEND=r2, streamed via auth endpoints)
```

### Why `/api/(.*)` is rewritten through Vercel
The refresh cookie uses `HttpOnly; SameSite=Lax; Secure; Path=/api/v1/auth`. Proxying `/api/(.*)` through `vercel.json` keeps API and auth requests strictly same-origin so browsers always send the `SameSite=Lax` cookie reliably.

### Required deployment settings
1. **Vercel (`vercel.json`):** Point the `/api/(.*)` rewrite destination to your Render Web Service URL and keep `VITE_API_BASE_URL=/api/v1` (relative).
2. **Render (`backend/render.yaml`):** Runs `alembic upgrade head` automatically via `preDeployCommand`. Set `APP_ENV=production`, a 32+ char `SECRET_KEY`, `REFRESH_COOKIE_SAMESITE=lax`, `REFRESH_COOKIE_SECURE=true`, `STORAGE_BACKEND=r2` + S3/R2 credentials, `GEMINI_API_KEY`, and `CORS_ORIGINS=https://your-app.vercel.app`.

---

## Testing, Linting & CI

GitHub Actions (`.github/workflows/ci.yml`) runs automatically on every push to `main` and every pull request:
- **Backend job:** `ruff check --select E9,F63,F7,F82 app tests` (plus non-blocking full `ruff` and `pip-audit` reports), `alembic upgrade head` on fresh PostgreSQL 16, and `pytest -v` (73 tests).
- **Frontend job:** `npx tsc --noEmit`, `npm test` (Vitest + Testing Library), `npm run build`, and non-blocking `npm audit`.

Run locally:

```bash
# Backend
cd backend
ruff check --select E9,F63,F7,F82 app tests
pytest -v
```

```bash
# Frontend
cd frontend
npx tsc --noEmit && npm test && npm run build
```

```bash
# Optional Playwright E2E smoke test (requires running backend + frontend and @playwright/test)
npx playwright test frontend/e2e/smoke.spec.ts
```

---

## Architecture & Reference Docs

- **[docs/build-progress.md](docs/build-progress.md):** Full checklist of Phases A–E and audit baseline notes.
- **[docs/data-reflection.md](docs/data-reflection.md):** Query-key map, derived-data invalidation policies, and end-to-end mutation reflection matrix (Rules R1–R10).
