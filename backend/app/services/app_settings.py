"""
Phase B0 — Typed App Settings Registry & In-Memory Cache.

- Env/config.py values remain fallback defaults.
- DB overrides live in `app_settings` (key, value JSONB, version, updated_by, updated_at).
- Reads are cached in memory and invalidated on write/reset.
- Settings that affect hiring checks bump `hiring_checks_version` so candidate briefs
  invalidate lazily via `compute_candidate_source_hash`.
- Match scoring NEVER reads or changes based on these settings.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Literal, Optional, Tuple
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings as env_settings
from app.models.candidate import Candidate
from app.models.settings import AppSetting
from app.models.user import User
from app.schemas.settings import (
    IntegrationStatusItem,
    SettingEffect,
    SettingItemResponse,
    SettingPreviewResponse,
    SettingType,
)


@dataclass(frozen=True)
class SettingSpec:
    key: str
    label: str
    category: str
    description: str
    value_type: SettingType
    default_fn: Callable[[], Any]
    effect: SettingEffect
    effect_note: str
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    min_role: str = "admin"
    affects_brief_hash: bool = False


REGISTRY: Tuple[SettingSpec, ...] = (
    # --- Hiring Checks (recompute; included in brief source_hash) ---
    SettingSpec(
        key="timeline_gap_threshold_months",
        label="Employment Gap Threshold (months)",
        category="hiring_checks",
        description="Minimum gap in months between non-overlapping work roles (outside study windows) before surfacing an informational gap note.",
        value_type="int",
        default_fn=lambda: env_settings.TIMELINE_GAP_THRESHOLD_MONTHS,
        min_value=1,
        max_value=36,
        effect="recompute",
        effect_note="Applies on next profile view; cached briefs and shortlist PDFs regenerate lazily.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="short_stint_max_months",
        label="Short Stint Threshold (months)",
        category="hiring_checks",
        description="Completed core roles shorter than this duration count toward repeated-short-stint verification notes (internships/contracts excluded).",
        value_type="int",
        default_fn=lambda: env_settings.SHORT_STINT_MAX_MONTHS,
        min_value=1,
        max_value=36,
        effect="recompute",
        effect_note="Applies on next profile view; cached briefs regenerate lazily.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="experience_mismatch_years_threshold",
        label="Experience Mismatch Threshold (years)",
        category="hiring_checks",
        description="Difference in years between stated experience and computed work timeline before adding a neutral verification prompt.",
        value_type="float",
        default_fn=lambda: env_settings.EXPERIENCE_MISMATCH_YEARS_THRESHOLD,
        min_value=0.5,
        max_value=10.0,
        effect="recompute",
        effect_note="Applies on next profile view; cached briefs regenerate lazily.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="edu_duration_bachelors_months",
        label="Estimated Bachelor's Study Window (months)",
        category="hiring_checks",
        description="Estimated degree length when a CV lists only a Bachelor's graduation year.",
        value_type="int",
        default_fn=lambda: env_settings.EDU_DURATION_BACHELORS_MONTHS,
        min_value=12,
        max_value=72,
        effect="recompute",
        effect_note="Recalculates estimated study windows on next timeline/brief load.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="edu_duration_masters_months",
        label="Estimated Master's Study Window (months)",
        category="hiring_checks",
        description="Estimated degree length when a CV lists only a Master's graduation year.",
        value_type="int",
        default_fn=lambda: env_settings.EDU_DURATION_MASTERS_MONTHS,
        min_value=6,
        max_value=48,
        effect="recompute",
        effect_note="Recalculates estimated study windows on next timeline/brief load.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="edu_duration_diploma_months",
        label="Estimated Diploma Study Window (months)",
        category="hiring_checks",
        description="Estimated program length when a CV lists only a Diploma graduation year.",
        value_type="int",
        default_fn=lambda: env_settings.EDU_DURATION_DIPLOMA_MONTHS,
        min_value=6,
        max_value=60,
        effect="recompute",
        effect_note="Recalculates estimated study windows on next timeline/brief load.",
        affects_brief_hash=True,
    ),
    SettingSpec(
        key="count_internships_in_experience",
        label="Count Internships in Experience Mismatch Check",
        category="hiring_checks",
        description="Controls whether internship/trainee months count when comparing stated vs computed experience (never changes JD match scores).",
        value_type="bool",
        default_fn=lambda: env_settings.COUNT_INTERNSHIPS_IN_EXPERIENCE,
        effect="recompute",
        effect_note="Applies on next brief/timeline view; match scores remain unchanged.",
        affects_brief_hash=True,
    ),
    # --- Pipeline & Stage Auto-Emails ---
    SettingSpec(
        key="auto_email_stage_screened",
        label="Auto-email on Screened Stage",
        category="pipeline_emails",
        description="Optionally send the stage_screened template automatically when moving a candidate to Screened (rejection emails are always manual).",
        value_type="bool",
        default_fn=lambda: False,
        effect="new_only",
        effect_note="Applies to future stage transitions only; past email logs are immutable.",
    ),
    SettingSpec(
        key="auto_email_stage_interview",
        label="Auto-email on Interview Stage",
        category="pipeline_emails",
        description="Optionally send the stage_interview template automatically when moving a candidate to Interview.",
        value_type="bool",
        default_fn=lambda: False,
        effect="new_only",
        effect_note="Applies to future stage transitions only.",
    ),
    SettingSpec(
        key="auto_email_stage_offer",
        label="Auto-email on Offer Stage",
        category="pipeline_emails",
        description="Optionally send the stage_offer template automatically when moving a candidate to Offer.",
        value_type="bool",
        default_fn=lambda: False,
        effect="new_only",
        effect_note="Applies to future stage transitions only.",
    ),
    SettingSpec(
        key="auto_email_stage_hired",
        label="Auto-email on Hired Stage",
        category="pipeline_emails",
        description="Optionally send the stage_hired welcome template automatically when marking a candidate Hired.",
        value_type="bool",
        default_fn=lambda: False,
        effect="new_only",
        effect_note="Applies to future stage transitions only.",
    ),
    # --- Stuck-Stage SLA Thresholds ---
    SettingSpec(
        key="stuck_applied_days",
        label="Stuck SLA: Applied (days)",
        category="pipeline_emails",
        description="Days an active candidate can stay in Applied before triggering a stuck-candidate alert.",
        value_type="int",
        default_fn=lambda: env_settings.STUCK_APPLIED_DAYS,
        min_value=1,
        max_value=180,
        effect="live",
        effect_note="Takes effect immediately on Dashboard, Analytics, and Kanban SLA badges.",
    ),
    SettingSpec(
        key="stuck_screened_days",
        label="Stuck SLA: Screened (days)",
        category="pipeline_emails",
        description="Days an active candidate can stay in Screened before triggering a stuck-candidate alert.",
        value_type="int",
        default_fn=lambda: env_settings.STUCK_SCREENED_DAYS,
        min_value=1,
        max_value=180,
        effect="live",
        effect_note="Takes effect immediately on Dashboard, Analytics, and Kanban SLA badges.",
    ),
    SettingSpec(
        key="stuck_interview_days",
        label="Stuck SLA: Interview (days)",
        category="pipeline_emails",
        description="Days an active candidate can stay in Interview before triggering a stuck-candidate alert.",
        value_type="int",
        default_fn=lambda: env_settings.STUCK_INTERVIEW_DAYS,
        min_value=1,
        max_value=180,
        effect="live",
        effect_note="Takes effect immediately on Dashboard, Analytics, and Kanban SLA badges.",
    ),
    SettingSpec(
        key="stuck_offer_days",
        label="Stuck SLA: Offer (days)",
        category="pipeline_emails",
        description="Days an active candidate can stay in Offer before triggering a stuck-candidate alert.",
        value_type="int",
        default_fn=lambda: env_settings.STUCK_OFFER_DAYS,
        min_value=1,
        max_value=180,
        effect="live",
        effect_note="Takes effect immediately on Dashboard, Analytics, and Kanban SLA badges.",
    ),
    # --- Privacy & Retention ---
    SettingSpec(
        key="retention_days",
        label="Candidate Data Retention (days)",
        category="privacy",
        description="Candidate profiles older than this many days (0 disables purge) become eligible for retention purge.",
        value_type="int",
        default_fn=lambda: env_settings.RETENTION_DAYS,
        min_value=0,
        max_value=3650,
        effect="live",
        effect_note="Next retention purge preview and run immediately uses the new window.",
    ),
    SettingSpec(
        key="consent_notice_text",
        label="DPDP Candidate Consent Notice Text",
        category="privacy",
        description="Privacy consent notice shown on applications and public careers forms. Editing automatically increments consent_notice_version.",
        value_type="string",
        default_fn=lambda: (
            "I consent to the processing of my application and resume data for internal "
            "recruitment evaluation in accordance with applicable data-protection regulations (India DPDP Act)."
        ),
        effect="new_only",
        effect_note="Bumps consent version for new submissions; existing candidate consents preserve their original version.",
    ),
    SettingSpec(
        key="consent_notice_version",
        label="Consent Notice Version",
        category="privacy",
        description="Monotonic version number of the active candidate consent notice.",
        value_type="int",
        default_fn=lambda: 1,
        min_value=1,
        max_value=10000,
        effect="new_only",
        effect_note="Recorded on future candidate applications and consents.",
    ),
    SettingSpec(
        key="dpdp_sla_days",
        label="DPDP Erasure SLA (days)",
        category="privacy",
        description="Target turnaround days to complete pending candidate erasure / consent-withdrawal requests.",
        value_type="int",
        default_fn=lambda: 15,
        min_value=1,
        max_value=90,
        effect="live",
        effect_note="Immediately updates DPDP due-date reminders and Dashboard Needs Attention alerts.",
    ),
    # --- Notifications, Sources & Growth ---
    SettingSpec(
        key="notification_defaults",
        label="Default Role Notification Routing",
        category="notifications",
        description="Default event-to-role notification matrix for interviews, scorecards, parse jobs, offers, requisitions, and DPDP SLAs.",
        value_type="json",
        default_fn=lambda: {
            "interview_scheduled": ["admin", "recruiter", "viewer"],
            "scorecard_submitted": ["admin", "recruiter"],
            "parse_job_finished": ["admin", "recruiter"],
            "offer_status_changed": ["admin", "recruiter"],
            "requisition_pending": ["admin"],
            "erasure_due": ["admin"],
            "stuck_digest": ["admin", "recruiter"],
        },
        effect="live",
        effect_note="Applies immediately to newly generated notifications.",
    ),
    SettingSpec(
        key="source_options",
        label="Candidate Source Options",
        category="general",
        description="Managed list of allowed candidate sourcing channels (used in forms, filters, and source analytics).",
        value_type="string_list",
        default_fn=lambda: [
            "manual_upload",
            "bulk_upload",
            "inbound_email",
            "careers_page",
            "referral",
            "linkedin",
            "naukri",
            "agency",
        ],
        effect="live",
        effect_note="Dropdowns and filters immediately display the updated source options.",
    ),
    SettingSpec(
        key="careers_page_enabled",
        label="Public Careers Page Enabled",
        category="general",
        description="Enables the unauthenticated /careers portal listing jobs marked public (Phase D1).",
        value_type="bool",
        default_fn=lambda: False,
        effect="live",
        effect_note="Takes effect immediately on /careers and public API routes.",
    ),
)

REGISTRY_BY_KEY: Dict[str, SettingSpec] = {spec.key: spec for spec in REGISTRY}

# In-memory cache: key -> (value, version)
_CACHE: Dict[str, Tuple[Any, int]] = {}
_CACHE_LOADED: bool = False
_HIRING_CHECKS_VERSION: int = 1


def invalidate_settings_cache() -> None:
    global _CACHE, _CACHE_LOADED, _HIRING_CHECKS_VERSION
    _CACHE = {}
    _CACHE_LOADED = False
    _HIRING_CHECKS_VERSION = 1


def get_effective_setting(key: str) -> Any:
    """Synchronous read from in-memory cache with env/config fallback."""
    if key in _CACHE:
        return _CACHE[key][0]
    spec = REGISTRY_BY_KEY.get(key)
    if spec is None:
        raise KeyError(f"Unknown setting key: {key}")
    return spec.default_fn()


def get_hiring_checks_settings_version() -> int:
    """Monotonic sum of versions for hiring-check settings (included in brief source_hash)."""
    return _HIRING_CHECKS_VERSION


def _recompute_hiring_checks_version() -> None:
    global _HIRING_CHECKS_VERSION
    total = 1
    for spec in REGISTRY:
        if spec.affects_brief_hash and spec.key in _CACHE:
            total += int(_CACHE[spec.key][1])
    _HIRING_CHECKS_VERSION = total


async def refresh_settings_cache(db: AsyncSession) -> None:
    """Load all persisted overrides from `app_settings` into the process memory cache."""
    global _CACHE, _CACHE_LOADED
    rows = (await db.execute(select(AppSetting))).scalars().all()
    next_cache: Dict[str, Tuple[Any, int]] = {}
    for row in rows:
        if row.key in REGISTRY_BY_KEY:
            next_cache[row.key] = (row.value, int(row.version or 1))
    _CACHE = next_cache
    _CACHE_LOADED = True
    _recompute_hiring_checks_version()


async def ensure_settings_loaded(db: AsyncSession) -> None:
    if not _CACHE_LOADED:
        await refresh_settings_cache(db)


def validate_setting_value(spec: SettingSpec, raw_value: Any) -> Any:
    """Validate and coerce an incoming setting value against its typed spec."""
    t = spec.value_type
    if t == "bool":
        if isinstance(raw_value, bool):
            return raw_value
        raise ValueError(f"Setting '{spec.key}' must be a boolean")
    if t == "int":
        if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float)):
            raise ValueError(f"Setting '{spec.key}' must be an integer")
        val = int(raw_value)
        if spec.min_value is not None and val < spec.min_value:
            raise ValueError(f"Setting '{spec.key}' must be >= {int(spec.min_value)}")
        if spec.max_value is not None and val > spec.max_value:
            raise ValueError(f"Setting '{spec.key}' must be <= {int(spec.max_value)}")
        return val
    if t == "float":
        if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float)):
            raise ValueError(f"Setting '{spec.key}' must be a number")
        val = float(raw_value)
        if spec.min_value is not None and val < spec.min_value:
            raise ValueError(f"Setting '{spec.key}' must be >= {spec.min_value}")
        if spec.max_value is not None and val > spec.max_value:
            raise ValueError(f"Setting '{spec.key}' must be <= {spec.max_value}")
        return round(val, 2)
    if t == "string":
        if not isinstance(raw_value, str):
            raise ValueError(f"Setting '{spec.key}' must be a string")
        cleaned = raw_value.strip()
        if not cleaned:
            raise ValueError(f"Setting '{spec.key}' cannot be empty")
        return cleaned[:4000]
    if t == "string_list":
        if not isinstance(raw_value, list) or not all(isinstance(x, str) for x in raw_value):
            raise ValueError(f"Setting '{spec.key}' must be a list of strings")
        cleaned_list = []
        seen = set()
        for x in raw_value:
            s = x.strip()
            if s and s.lower() not in seen:
                seen.add(s.lower())
                cleaned_list.append(s[:64])
        if not cleaned_list:
            raise ValueError(f"Setting '{spec.key}' must contain at least one item")
        return cleaned_list
    if t == "json":
        if not isinstance(raw_value, dict):
            raise ValueError(f"Setting '{spec.key}' must be a JSON object")
        return raw_value
    return raw_value


def build_integrations_status() -> List[IntegrationStatusItem]:
    """Return configured/not-configured status for integrations — NEVER exposes secret values."""
    gemini_ok = bool((env_settings.GEMINI_API_KEY or "").strip())
    smtp_ok = env_settings.EMAIL_BACKEND.lower() == "smtp" and bool(env_settings.SMTP_HOST)
    redis_ok = bool((env_settings.REDIS_URL or "").strip())
    sentry_ok = bool((env_settings.SENTRY_DSN or "").strip())
    inbound_ok = bool((env_settings.INBOUND_EMAIL_WEBHOOK_SECRET or "").strip())
    r2_ok = env_settings.STORAGE_BACKEND.lower() in ("s3", "r2") and bool(env_settings.S3_BUCKET)

    return [
        IntegrationStatusItem(
            key="gemini",
            label="Gemini / LLM Parser",
            configured=gemini_ok,
            status="healthy" if gemini_ok else "not_configured",
            summary=f"Model: {env_settings.GEMINI_MODEL}" if gemini_ok else "Deterministic fallbacks active (no API key)",
            details={"model": env_settings.GEMINI_MODEL, "brief_enabled": env_settings.ENABLE_CANDIDATE_BRIEF},
        ),
        IntegrationStatusItem(
            key="smtp",
            label="Email Delivery (SMTP)",
            configured=smtp_ok,
            status="healthy" if smtp_ok else "not_configured",
            summary=f"SMTP host: {env_settings.SMTP_HOST}:{env_settings.SMTP_PORT}" if smtp_ok else f"Backend: {env_settings.EMAIL_BACKEND} (console mode)",
            details={"backend": env_settings.EMAIL_BACKEND, "from_email": env_settings.SMTP_FROM_EMAIL},
        ),
        IntegrationStatusItem(
            key="inbound_email",
            label="Inbound CV Webhook",
            configured=inbound_ok,
            status="healthy" if inbound_ok else "not_configured",
            summary="Webhook secret configured (masked)" if inbound_ok else "Accepts recruiter/admin JWT only (secret unset)",
            details={"endpoint": "/api/v1/resumes/inbound-email"},
        ),
        IntegrationStatusItem(
            key="storage",
            label="Object Storage (Local / R2 / S3)",
            configured=True,
            status="healthy",
            summary=f"Backend: {env_settings.STORAGE_BACKEND.upper()}" + (f" ({env_settings.S3_BUCKET})" if r2_ok else ""),
            details={"backend": env_settings.STORAGE_BACKEND},
        ),
        IntegrationStatusItem(
            key="ocr",
            label="OCR Fallback (Scanned PDFs)",
            configured=bool(env_settings.ENABLE_OCR_FALLBACK),
            status="healthy" if env_settings.ENABLE_OCR_FALLBACK else "not_configured",
            summary="Enabled for image-only PDFs" if env_settings.ENABLE_OCR_FALLBACK else "Disabled via env",
        ),
        IntegrationStatusItem(
            key="redis",
            label="Redis / ARQ Background Queue",
            configured=redis_ok,
            status="healthy" if redis_ok else "not_configured",
            summary="Redis queue configured" if redis_ok else "Using FastAPI BackgroundTasks fallback",
        ),
        IntegrationStatusItem(
            key="sentry",
            label="Sentry Error Monitoring",
            configured=sentry_ok,
            status="healthy" if sentry_ok else "not_configured",
            summary="Active (send_default_pii=False)" if sentry_ok else "Not configured",
        ),
        IntegrationStatusItem(
            key="calendar",
            label="Calendar Provider",
            configured=True,
            status="healthy",
            summary=f"Provider: {env_settings.CALENDAR_PROVIDER.upper()} (RFC 5545 invites)",
            details={"provider": env_settings.CALENDAR_PROVIDER, "timezone": env_settings.DEFAULT_TIMEZONE},
        ),
    ]


async def list_settings_registry(db: AsyncSession) -> Tuple[int, List[SettingItemResponse]]:
    """Return full registry enriched with current DB overrides and last-editor names."""
    await refresh_settings_cache(db)
    rows = (await db.execute(select(AppSetting))).scalars().all()
    row_map = {r.key: r for r in rows}

    editor_ids = {r.updated_by for r in rows if r.updated_by is not None}
    user_names: Dict[UUID, str] = {}
    if editor_ids:
        urows = (await db.execute(select(User).where(User.id.in_(editor_ids)))).scalars().all()
        user_names = {u.id: (u.full_name or u.email) for u in urows}

    items: List[SettingItemResponse] = []
    for spec in REGISTRY:
        default_val = spec.default_fn()
        row = row_map.get(spec.key)
        items.append(
            SettingItemResponse(
                key=spec.key,
                label=spec.label,
                category=spec.category,
                description=spec.description,
                value_type=spec.value_type,
                value=row.value if row is not None else default_val,
                default_value=default_val,
                is_overridden=row is not None,
                min_value=spec.min_value,
                max_value=spec.max_value,
                min_role=spec.min_role,
                effect=spec.effect,
                effect_note=spec.effect_note,
                version=int(row.version) if row is not None else 1,
                updated_by=row.updated_by if row is not None else None,
                updated_by_name=user_names.get(row.updated_by) if row and row.updated_by else None,
                updated_at=row.updated_at if row is not None else None,
            )
        )
    return _HIRING_CHECKS_VERSION, items


async def upsert_setting(
    db: AsyncSession,
    key: str,
    raw_value: Any,
    *,
    actor_id: UUID,
) -> Tuple[SettingItemResponse, Any]:
    """Validate and persist a setting override, returning (updated_item, previous_value)."""
    spec = REGISTRY_BY_KEY.get(key)
    if spec is None:
        raise KeyError(key)

    validated = validate_setting_value(spec, raw_value)
    existing = (await db.execute(select(AppSetting).where(AppSetting.key == key))).scalar_one_or_none()
    prev_val = existing.value if existing is not None else spec.default_fn()

    now = datetime.now(timezone.utc)
    if existing is None:
        row = AppSetting(key=key, value=validated, version=2, updated_by=actor_id, updated_at=now)
        db.add(row)
    else:
        existing.value = validated
        existing.version = int(existing.version or 1) + 1
        existing.updated_by = actor_id
        existing.updated_at = now
        row = existing

    # Automatically bump consent_notice_version when consent_notice_text changes
    if key == "consent_notice_text" and validated != prev_val:
        ver_row = (
            await db.execute(select(AppSetting).where(AppSetting.key == "consent_notice_version"))
        ).scalar_one_or_none()
        if ver_row is None:
            db.add(
                AppSetting(
                    key="consent_notice_version",
                    value=2,
                    version=2,
                    updated_by=actor_id,
                    updated_at=now,
                )
            )
        else:
            next_num = int(ver_row.value or 1) + 1
            ver_row.value = next_num
            ver_row.version = int(ver_row.version or 1) + 1
            ver_row.updated_by = actor_id
            ver_row.updated_at = now

    await db.commit()
    await refresh_settings_cache(db)

    _, items = await list_settings_registry(db)
    item = next(i for i in items if i.key == key)
    return item, prev_val


async def reset_setting(db: AsyncSession, key: str) -> Tuple[SettingItemResponse, Any]:
    spec = REGISTRY_BY_KEY.get(key)
    if spec is None:
        raise KeyError(key)
    existing = (await db.execute(select(AppSetting).where(AppSetting.key == key))).scalar_one_or_none()
    prev_val = existing.value if existing is not None else spec.default_fn()
    if existing is not None:
        await db.delete(existing)
        await db.commit()
    await refresh_settings_cache(db)
    _, items = await list_settings_registry(db)
    item = next(i for i in items if i.key == key)
    return item, prev_val


async def preview_setting_impact(
    db: AsyncSession,
    key: str,
    proposed_raw: Any,
) -> SettingPreviewResponse:
    """Compute a concrete impact preview before an admin saves a setting change (R5)."""
    await ensure_settings_loaded(db)
    spec = REGISTRY_BY_KEY.get(key)
    if spec is None:
        raise KeyError(key)

    proposed = validate_setting_value(spec, proposed_raw)
    current = get_effective_setting(key)

    if key == "retention_days":
        days = int(proposed)
        if days <= 0:
            return SettingPreviewResponse(
                key=key,
                proposed_value=proposed,
                current_value=current,
                effect=spec.effect,
                summary="Retention purge will be disabled (0 candidates matched).",
                affected_count=0,
            )
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        count = (
            await db.execute(
                select(func.count())
                .select_from(Candidate)
                .where(func.coalesce(Candidate.consent_given_at, Candidate.created_at) < cutoff)
            )
        ).scalar_one()
        return SettingPreviewResponse(
            key=key,
            proposed_value=proposed,
            current_value=current,
            effect=spec.effect,
            summary=f"{count} candidate(s) would be eligible for purge on the next retention run.",
            affected_count=int(count),
        )

    if spec.affects_brief_hash:
        from app.services.consistency import run_consistency_checks
        from app.services.timeline import build_career_timeline

        cands = (await db.execute(select(Candidate).limit(200))).scalars().all()
        changed = 0
        gained = 0
        lost = 0

        saved_cache = dict(_CACHE)
        try:
            # Evaluate current flags vs proposed flags in-memory without mutating DB
            for cand in cands:
                _CACHE.clear()
                _CACHE.update(saved_cache)
                roles1, gaps1, ov1, stats1 = build_career_timeline(
                    cand.work_experience or [], education=cand.education or []
                )
                checks1 = run_consistency_checks(
                    roles=roles1,
                    gaps=gaps1,
                    overlaps=ov1,
                    tenure_stats=stats1,
                    stated_years=float(cand.years_experience or 0.0),
                    llm_stated_years=None,
                    work_experience=cand.work_experience or [],
                    profile_summary=cand.profile_summary or "",
                    technical_skills=cand.technical_skills or [],
                    tools=cand.tools or [],
                    projects=getattr(cand, "projects", None) or [],
                    certifications=cand.certifications or [],
                    education=cand.education or [],
                )
                codes1 = {c.code for c in checks1}

                _CACHE[key] = (proposed, 999999)
                roles2, gaps2, ov2, stats2 = build_career_timeline(
                    cand.work_experience or [], education=cand.education or []
                )
                checks2 = run_consistency_checks(
                    roles=roles2,
                    gaps=gaps2,
                    overlaps=ov2,
                    tenure_stats=stats2,
                    stated_years=float(cand.years_experience or 0.0),
                    llm_stated_years=None,
                    work_experience=cand.work_experience or [],
                    profile_summary=cand.profile_summary or "",
                    technical_skills=cand.technical_skills or [],
                    tools=cand.tools or [],
                    projects=getattr(cand, "projects", None) or [],
                    certifications=cand.certifications or [],
                    education=cand.education or [],
                )
                codes2 = {c.code for c in checks2}

                if codes1 != codes2:
                    changed += 1
                    if len(codes2) > len(codes1):
                        gained += 1
                    elif len(codes2) < len(codes1):
                        lost += 1
        finally:
            _CACHE.clear()
            _CACHE.update(saved_cache)

        return SettingPreviewResponse(
            key=key,
            proposed_value=proposed,
            current_value=current,
            effect=spec.effect,
            summary=f"{changed} of {len(cands)} scanned candidate(s) would change flags ({gained} gain, {lost} lose). Match scores remain unchanged.",
            affected_count=changed,
            details={"scanned": len(cands), "gained": gained, "lost": lost},
        )

    return SettingPreviewResponse(
        key=key,
        proposed_value=proposed,
        current_value=current,
        effect=spec.effect,
        summary=spec.effect_note,
        affected_count=0,
    )
