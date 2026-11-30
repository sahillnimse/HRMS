# HRMS AI — Data-Reflection Contract & Query-Key Map

Single reference for Rule **R1–R10**: how every mutation reflects across Postgres, derived caches, and the frontend `@tanstack/react-query` cache so no screen ever requires a manual browser reload.

---

## 1. Frontend Shared Cache (`@tanstack/react-query`)

Configured in [`frontend/src/lib/queryClient.ts`](../frontend/src/lib/queryClient.ts):
- **Library choice:** `@tanstack/react-query` (~13 kB gzipped) — chosen for deterministic key-prefix invalidation, automatic `refetchOnWindowFocus`, 60s background polling (`refetchInterval: 60_000`) on Dashboard & Notifications, request deduplication, and low-risk optimistic updates with rollback.
- **Defaults:** `staleTime: 30_000` (results are never staler than 30s, including Command Palette), `gcTime: 5 * 60_000`, `refetchOnWindowFocus: true`, `retry: 1`.
- **Cross-tab sync:** Theme, density, and sign-out events broadcast via `localStorage` `storage` events (and `BroadcastChannel` when supported) so all open tabs update immediately.

### Canonical Query-Key Map (`queryKeys`)

| Domain | Query Key | Endpoint | Stale / Poll Policy |
|---|---|---|---|
| Auth / Me | `['auth', 'me']` | `GET /auth/me` | Refetch on focus; invalidated on preference/account change |
| Candidates List | `['candidates', 'list', filters]` | `GET /candidates/` | `30s` staleTime |
| Candidates Search | `['candidates', 'search', params]` | `GET /candidates/search` | `30s` staleTime (used by Dashboard & CommandPalette) |
| Candidates NL Search | `['candidates', 'nl-search', query, page, blind]` | `POST /candidates/nl-search` | `30s` staleTime |
| Candidate Stats | `['candidates', 'stats']` | `GET /candidates/stats` | `30s` staleTime + `60s` poll on Dashboard |
| Candidate Detail | `['candidates', 'detail', id, blind]` | `GET /candidates/{id}` | `30s` staleTime |
| Candidate Timeline | `['candidates', 'timeline', id, blind]` | `GET /candidates/{id}/timeline` | `30s` staleTime |
| Candidate Brief | `['candidates', 'brief', id, blind]` | `GET /candidates/{id}/brief` | `30s` staleTime; hash-invalidated server-side |
| Candidate Notes/Activity | `['candidates', 'notes', id]`, `['candidates', 'activity', id]` | `GET /candidates/{id}/notes`, `/activity` | `30s` staleTime |
| Candidate Talent Pools | `['candidates', 'pools', id]` | `GET /candidates/{id}/talent-pools` | `30s` staleTime |
| Jobs List | `['jobs', 'list', filters]` | `GET /jobs/` | `30s` staleTime (used by Jobs & CommandPalette) |
| Job Detail (Kanban) | `['jobs', 'detail', jobId]` | `GET /jobs/{id}` | `30s` staleTime |
| Job Matches | `['jobs', 'matches', jobId]` | `GET /jobs/{id}/matches` | `30s` staleTime |
| Job Resurface | `['jobs', 'resurface', jobId, blind]` | `GET /jobs/{id}/resurface` | `30s` staleTime |
| Interviews (Mine / All) | `['interviews', 'mine', blind]`, `['interviews', 'list', params]` | `GET /interviews/mine`, `/interviews` | `60s` poll on Dashboard & NotificationBell |
| Analytics | `['analytics', metric, params]` | `GET /analytics/{funnel,time-in-stage,time-to-hire,sources,stuck}` | `30s` staleTime (`stuck` polled `60s` on Dashboard) |
| Talent Pools | `['talent-pools', 'list']`, `['talent-pools', 'members', poolId]` | `GET /talent-pools/`, `/members` | `30s` staleTime |
| Privacy & DPDP | `['privacy', 'settings']`, `['privacy', 'erasure-requests']` | `GET /privacy/settings`, `/erasure-requests` | `30s` staleTime |
| Users / Team | `['auth', 'users']` | `GET /auth/users` | `30s` staleTime |
| Parse Jobs / Pending | `['resumes', 'parse-jobs', batchId]`, `['resumes', 'pending']` | `GET /resumes/parse-jobs`, `/pending` | Polled while active jobs exist |
| Settings (Phase B) | `['settings', 'registry']` | `GET /settings/registry` | `30s` staleTime |
| Notifications (Phase C) | `['notifications', 'list']`, `['notifications', 'unread-count']` | `GET /notifications` | `60s` poll |

---

## 2. Derived Data Policy (Rule R4)

| Derived Artifact | Storage / Cache | Recompute Policy | Invalidation Trigger |
|---|---|---|---|
| Candidate Brief | `candidate_briefs` (`source_hash`) | **Lazy on next read** (auto-regenerated when hash changes; manual Regenerate supported) | Candidate edit, skills/alias change, section remap, `checks_version` or `settings_version` bump |
| Career Timeline, Gaps & Consistency Flags | Computed on read from `work_experience`, `education`, `projects`, `technical_skills` | **Live / lazy on read** | Candidate edit, settings threshold change (`live` / `recompute`) |
| Skill Evidence Map | Computed on read via `load_skill_alias_map` | **Live / lazy on read** | Candidate edit, skill alias change |
| Candidate / Job Embeddings | `candidates.embedding`, `jobs.embedding` | **Sync / background on save** | Candidate create/update, Job create/update |
| JD Match Scores | `job_matches` table | **On-demand / background re-score** when job requirements or aliases change | `POST /jobs/{id}/match`, job edit, skill alias update (Phase B) |
| Duplicate Flags | `candidates.is_duplicate_flagged` | **Evaluated on upload & candidate save** | Resume upload, candidate create/update |

---

## 3. Mutation Reflection Matrix (Rule R10)

| Change / Mutation | Backend Side Effects | UI Query Keys Invalidated (`invalidateAfterMutation`) | How to Verify |
|---|---|---|---|
| **Update user preferences** (`PATCH /auth/me/preferences`) | Persists `users.preferences` JSONB, writes audit log, returns updated `UserResponse` | `['auth', 'me']` + `localStorage` cross-tab broadcast | Change theme/density in header -> reload page & open 2nd tab -> both reflect preference immediately |
| **Create candidate** (`POST /candidates/`) | Persists row, normalizes skills, attaches `resume_file`, computes embedding & duplicate flag, writes audit | `['candidates']`, `['analytics']`, `['jobs', 'matches']`, `['jobs', 'resurface']`, `['resumes', 'pending']` | Save reviewed resume -> Dashboard KPI & Candidates list update immediately without refresh |
| **Update candidate** (`PUT /candidates/{id}`) | Updates row + `manual_edited_sections`, refreshes embedding, invalidates brief hash on next read, writes audit | `['candidates']`, `['jobs', 'detail']`, `['jobs', 'matches']`, `['jobs', 'resurface']`, `['analytics']` | Edit education/role/projects -> save -> Brief, Timeline, Skill Evidence & Candidate list update automatically |
| **Delete candidate** (`DELETE /candidates/{id}`) | Deletes candidate, cascades applications/briefs/pool members/matches, removes stored CV file, retains PII-free audit | `['candidates']`, `['jobs']`, `['interviews']`, `['analytics']`, `['talent-pools']`, `['privacy']` | Delete candidate -> disappears from Dashboard, Candidates, Kanban, Talent Pools, Analytics |
| **Create / Update / Delete Job** (`POST/PUT/DELETE /jobs/*`) | Persists/deletes job (cascades applications/matches), updates embedding, writes audit | `['jobs']`, `['analytics']`, `['interviews']` | Create or edit job -> Jobs list, Command Palette, and Analytics reflect change immediately |
| **Run JD Match** (`POST /jobs/{id}/match`) | Computes deterministic 0–100 scores & breakdown, upserts `job_matches` | `['jobs', 'matches', jobId]`, `['jobs', 'detail', jobId]` | Click Score All Candidates -> Ranked Matches tab updates immediately |
| **Add / Move / Remove Application** (`POST/PATCH/DELETE /applications/*`) | Updates `applications.stage`, logs `application_events`, optional opt-in stage email, writes audit | `['jobs', 'detail']`, `['jobs', 'matches']`, `['jobs', 'resurface']`, `['candidates', 'detail']`, `['candidates', 'activity']`, `['analytics']` | Move card on Kanban (optimistic with rollback) -> Job Kanban, Candidate activity, Silver Medalists & Analytics funnel update |
| **Schedule / Update Interview & Scorecard** (`POST/PUT/DELETE /interviews/*`) | Persists interview/scorecard, generates ICS, optional email, writes audit | `['interviews']`, `['candidates', 'activity']`, `['jobs', 'detail']`, `['analytics']` | Schedule interview -> appears in Dashboard upcoming strip, Interviews page & Candidate workflow tab |
| **Send Candidate Email** (`POST /emails/send`) | Renders template snapshot, sends via `EmailSender`, writes immutable `email_logs` + audit | `['candidates', 'activity']`, `['emails']` | Send email -> appears in Candidate activity log; later template edit does not alter sent log |
| **Create / Update Offer** (`POST/PATCH /offers/*`) | Persists offer, syncs application stage (`offer`/`hired`), writes audit | `['offers']`, `['jobs', 'detail']`, `['candidates', 'activity']`, `['analytics']` | Mark offer accepted -> Kanban stage syncs to `hired` and Analytics time-to-hire updates |
| **Candidate Notes** (`POST/DELETE /candidates/{id}/notes`) | Persists/deletes note, writes audit | `['candidates', 'notes', id]`, `['candidates', 'activity', id]` | Add note -> appears immediately in Notes & Activity |
| **Talent Pool CRUD & Membership** (`POST/DELETE /talent-pools/*`) | Updates `talent_pools` / `talent_pool_members`, writes audit | `['talent-pools']`, `['candidates', 'pools']`, `['jobs', 'resurface']` | Add/remove pool tag on Candidate -> tag & Silver Medalists pool badges update immediately |
| **DPDP Erasure Execute & Retention Purge** (`POST /privacy/erasure-requests/{id}/execute`, `/purge-expired`) | Permanently deletes candidate(s) & stored CV files, retains PII-free `candidate_ref_hash` & audit | `['candidates']`, `['jobs']`, `['interviews']`, `['analytics']`, `['talent-pools']`, `['privacy']` | Execute erasure -> candidate removed from all lists/search; DPDP row shows `completed` with hash |
| **Admin Remap Sections** (`POST /candidates/admin/remap-sections`) | Backfills education dates, `employment_type`, projects on non-hand-edited sections, bumps brief hash implicitly | `['candidates']`, `['privacy']` | Run remap -> candidate timelines & briefs regenerate on next view |
| **Upload / Bulk Upload / Discard Pending CV** (`POST /resumes/*`, `DELETE /resumes/{id}`) | Saves file to storage, queues `parse_jobs` or deletes pending file, writes audit | `['resumes']`, `['candidates']` | Upload or discard pending CV -> queue & pending list update immediately |
| **Create Team User** (`POST /auth/users`) | Creates user with Argon2 hash, writes audit | `['auth', 'users']` | Add user in Workspace Team -> table updates immediately |
| **Update / Reset Setting** (`PUT/POST /settings/{key}*`) | Persists `app_settings` override, bumps version, clears memory cache, bumps brief `settings_version` if hiring-check, bumps `consent_notice_version` on consent text edit, writes audit | `['settings']`, `['candidates']`, `['analytics']`, `['privacy']` | Change gap threshold in `/settings` -> preview impact -> save -> open Candidate Timeline/Brief -> gap flag updates & brief regenerates |
| **Update / Deactivate Team User** (`PATCH /auth/users/{id}`) | Guards last admin & self-demotion, revokes all refresh tokens on role change/deactivation (R7), checks upcoming interviews, writes audit | `['auth', 'users']`, `['auth', 'me']` | Demote/deactivate user -> old refresh cookie immediately fails with 401; past audit entries show `(deactivated)` |
| **Change Own Password / Forgot-Reset** (`POST /auth/me/change-password`, `/reset-password`) | Updates Argon2 hash, marks single-use token used, revokes all prior refresh tokens, writes audit | `['auth', 'sessions']` | Reset or change password -> other browser sessions are immediately invalidated |
| **Export Audit CSV** (`GET /audit-logs/export/csv`) | Streams filtered CSV and writes an `export_csv` audit entry | `['audit-logs']` | Export CSV on `/audit` -> new `export_csv` entry appears on refresh |
| **Email Template Edit / Restore** (`PUT /email-templates/{id}`, `POST /restore/{ver}`) | Saves snapshot in `email_template_versions`; past `email_logs` remain immutable (R6) | `['email-templates']` | Edit template -> check Version History -> restore previous version -> past sent email logs unchanged |
| **Saved Views CRUD** (`POST/DELETE /saved-views/*`) | Persists private/shared candidate filter views per user, writes audit | `['saved-views', 'candidates']` | Save search+domain view on `/candidates` -> reload -> view appears and reapplies filters on click |
| **Candidate Bulk Actions** (`POST /candidates/bulk-action`) | Per-item isolated `add_to_pool` or `delete`, writes per-item + summary audit entries | `['candidates']`, `['talent-pools']`, `['analytics']` | Select candidates -> Add to Pool or Delete via ConfirmDialog -> counts, pool members & list update immediately |
| **Talent Pool Rename / Merge** (`PATCH /talent-pools/{id}`, `POST /talent-pools/{id}/merge`) | Renames pool or merges members deduplicated into target and deletes source, writes audit | `['talent-pools']`, `['candidates', 'pools']`, `['jobs', 'resurface']` | Merge Pool A into Pool B on `/pools` -> Pool A removed, Pool B member count reflects merged total |
| **Notifications Read / Reminders** (`POST /notifications/{id}/read`, `/read-all`, `/generate-reminders`) | Marks notification(s) read or generates deduplicated 24h interview & stuck-candidate reminders | `['notifications']` | Click notification in bell or `/notifications` -> unread badge decrements immediately; 60s poll stays synced |
| **Public Careers Application** (`POST /public/careers/jobs/{id}/apply`) | Validates honeypot/magic bytes/consent, stores `ResumeFile`, creates `Candidate` (`source=careers_page|referral`, `referrer_name`, `consent_notice_version`) & `Application`, sends confirmation email, notifies recruiters, writes audit | `['candidates']`, `['jobs']`, `['notifications']` (refreshed via 60s poll / focus) | Submit application on `/careers` -> new candidate appears in Candidates & Job Kanban with referral source & notification |
| **JD Writer Draft** (`POST /jd-writer/generate`) | Generates/improves JD, runs deterministic inclusive-language check, stores draft in `jd_drafts` (last 5 per user), never auto-saves Job, writes audit | Local modal state until Job is explicitly created/saved | Click Draft/Improve JD in Create Job modal -> review inclusive flags -> save Job |
| **Requisition Create / Approve / Reject** (`POST /requisitions/*`) | Creates requisition or records admin decision; approval auto-creates draft `Job`, notifies requester, writes audit | `['requisitions']`, `['jobs']`, `['notifications']` | Admin approves requisition on `/requisitions` -> draft Job appears immediately in `/jobs` and link opens directly |
| **Offer Letter Generate / PDF Download** (`POST /offers/{id}/letter/generate`, `GET .../pdf`) | Persists immutable `OfferLetter` snapshot (`rendered_body`, `snapshot_json`); template edits never alter past letters (R6); PDF downloads audited; 403 for viewers | `['offers']`, `['audit-logs']` | Generate letter -> edit template -> re-fetch letter -> original text unchanged; PDF download logged in `/audit` |
| **2FA Enable / Disable / Admin Reset** (`POST /auth/2fa/*`, `/auth/users/{id}/reset-2fa`) | Updates `totp_enabled`/`totp_secret`/`totp_recovery_hashes`, revokes refresh tokens on enable or admin reset, writes audit | `['auth', 'me']`, `['auth', 'sessions']` | Enable 2FA on `/account` -> sign out -> `/login` prompts for 6-digit code; admin reset removes requirement |
