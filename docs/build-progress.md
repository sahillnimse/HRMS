# HRMS AI — Build Progress Tracker (Phases A–E)

Tracks implementation status across the multi-phase upgrade round (premium Light/Dark theme, shared data cache & reflection contract, Settings/Admin hub, productivity features, growth modules, and engineering hygiene).

---

## Audit Notes (Verified Against `main` @ `e4e7c97`)
- **Roles:** `admin`, `recruiter`, `viewer` (`require_role` in `backend/app/api/deps.py`).
- **Migrations:** Latest on `main` is `0010_backlog_pools_dpdp` (`0010_backlog_pools_ingestion_dpdp.py`). Note: `alembic_version.version_num` is `VARCHAR(32)` — keep every revision ID `<= 32` chars.
- **User preferences:** `users.preferences` JSONB did not exist on `main`; added in `0011_user_preferences` (Phase A) so theme/density/notification preferences persist per user.
- **Initial JS bundle baseline (before Phase A):** `726.63 kB` raw / **`202.02 kB` gzipped** (`dist/assets/index-*.js`), single eager chunk, no `ErrorBoundary`, no `darkMode`.
- **Largest page files before A1 split:** `JobDetailPage.tsx` (1,047 lines), `DashboardPage.tsx` (1,031), `AnalyticsPage.tsx` (816), `PrivacyPage.tsx` (779).
- **Data-cache dependency adopted (R3):** `@tanstack/react-query` (~13 kB gzipped; zero heavy dependencies) for shared cache, focus refetch, 60s polling, optimistic updates with rollback, and deterministic query-key invalidation.

---

## Phase A — Foundation (`feature/ui-phase-a`)
- [x] Audit repository and initialize `docs/build-progress.md` & `docs/data-reflection.md`
- [x] Backend migration `0011_user_preferences` + `PATCH /api/v1/auth/me/preferences` + tests
- [x] **A1:** Split 4 giant pages (`DashboardPage`, `JobDetailPage`, `AnalyticsPage`, `PrivacyPage`) into `frontend/src/features/*` folders (zero behavior change)
- [x] **A2:** Shared `@tanstack/react-query` data layer (`lib/queryClient.ts`, `queryKeys`, `invalidateAfterMutation`), migrate `useCandidates`/`useJobs`/`useResumes`, cross-tab auth & theme sync, 60s polling
- [x] **A3:** Route-level `React.lazy` + `Suspense` skeletons, Vite `manualChunks` (initial JS shell dropped from 202.0 kB gz -> **121.0 kB gz**, 0 warnings), global + per-route `ErrorBoundary`
- [x] **A4:** Semantic CSS tokens (Ocean Teal light + Midnight dark), `darkMode: 'class'`, flash-free inline script in `index.html`, `ThemeContext` (`system|light|dark`, `comfortable|compact`), unified `statusColors.ts`
- [x] **A5:** Shared UI kit (`StatCard`, `BentoGrid`, `DataTable`, `StatusBadge`, `EmptyState`, `Skeleton`, `PageHeader` breadcrumbs, `AIBadge`, `ThemeToggle`, `NotificationBell`, `ChartKit`, `KeyboardShortcutsModal`), restyle shell & base primitives for WCAG AA light/dark + accessibility (skip link, focus rings, `aria-live` toasts)
- [x] **A6:** `CommandPalette` (`Ctrl/Cmd+K`): search candidates/jobs (<=30s stale), role-aware quick actions, recent items, NL search hand-off (`/?nl=...`)
- [x] Phase A verification: `alembic upgrade/downgrade/upgrade`, `pytest`, `tsc --noEmit`, `npm run build`, bundle report

---

## Phase B — Settings, Account & Admin (`feature/ui-phase-b`)
- [x] **B0:** `app_settings` table (migration `0012_phase_b_settings_auth`), typed registry (`app/services/app_settings.py`), cached reads, `GET /settings/registry`, `PUT /settings/{key}`, `POST /settings/{key}/preview`, `POST /settings/{key}/reset`, `settings_version` in brief/derived caches
- [x] **B1:** `/settings` hub (Hiring checks, Pipeline & emails + template versions/restore, Scorecards, Skills & aliases + CSV import + unmapped queue, Privacy & retention + remap, Integrations health + test email, Notification defaults)
- [x] **B2:** `/account` (name, password change revoking other sessions, active sessions list/revoke, notification preferences, appearance)
- [x] **B3:** `/team` (admin user lifecycle, last-admin/self-demotion guard, token revocation on role change/deactivate, upcoming interview reassignment alert, admin reset link)
- [x] **B4:** `/audit` (admin read-only audit log explorer, filters, pagination, audited CSV export, deep links)
- [x] **B5:** Trim `/privacy` to privacy ops only; quick links to `/team`, `/audit`, `/settings`; remap moved to Settings
- [x] **B6:** Forgot / reset password flow on `/login` (single-use 30m token, rate-limited, identical response for unknown emails, audited)

---

## Phase C — Productivity & Polish on Existing Pages (`feature/ui-phase-c`)
- [ ] Dashboard bento layout (30-day sparklines, Needs Attention, mini funnel, upcoming interviews, recent uploads, NL search, deep links)
- [ ] Candidates `DataTable` upgrades, `saved_views` table, bulk actions (>25 background job + progress + audit), duplicates review
- [ ] Jobs & Job Detail Kanban (stuck-days chips from settings, interviewer avatar stack, scorecard aggregate, 10s undo toast, email-will-be-sent chip, background re-scoring on job edit)
- [ ] Candidate Detail sticky header, lazy tabs, scorecard radar, evidence-colored skill chips, `AIBadge` regenerate, "Updating insights..." flow
- [ ] Interviews week/month calendar + list, drag-to-reschedule with confirm, interviewer conflict detection, timezone label
- [ ] Analytics URL-synced filters, drill-down funnel, stage-flow, time-to-hire distribution, interview-load heatmap, scorecard radar, CSV export & table fallback
- [ ] Notifications (`notifications` table, bell + `/notifications` page, scheduler reminders 24h/1h & daily stuck digest, 60s poll)
- [ ] Upload & Review per-file progress/retry, parse confidence, instant list/search reflection
- [ ] Compare reuse brief/timeline/radar, add to shortlist, export
- [ ] `/pools` dedicated Talent Pools management page (CRUD, rename, merge, members, resurfacing)
- [ ] Login visual polish

---

## Phase D — Growth Modules (`feature/ui-phase-d`)
- [ ] **D1:** Public `/careers` page (`is_public` jobs, apply form, honeypot, rate limit, magic-byte validation, DPDP consent capture)
- [ ] **D2:** JD writer/improver + inclusive-language check (`ENABLE_JD_WRITER`, last 5 drafts)
- [ ] **D3:** Requisitions workflow (request, approve/reject with note, auto-create draft Job)
- [ ] **D4:** Source & referral tracking (`referrer_name`, settings-managed source options)
- [ ] **D5:** Offer letter PDF templates & immutable snapshots (`reportlab`, CTC RBAC, audited downloads)
- [ ] **D6:** Optional Google Calendar provider behind `CalendarProvider` (encrypted tokens, or documented skip if no OAuth creds)
- [ ] **D7:** TOTP 2FA (QR, recovery codes, admin enforcement/reset) & optional OIDC SSO

---

## Phase E — Engineering Hygiene (`feature/ui-phase-e`)
- [ ] ESLint + `ruff` in CI
- [ ] Non-blocking `npm audit` / `pip-audit` report in CI
- [ ] Vitest + Testing Library unit tests for shared UI kit & query invalidation helpers
- [ ] Extended Playwright smoke test (login -> change setting -> verify effect on dependent page)
- [ ] Finalize `README.md` and `docs/data-reflection.md`
