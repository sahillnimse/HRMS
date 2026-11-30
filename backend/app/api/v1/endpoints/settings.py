"""Phase B0/B1 — Workspace settings registry, previews, reset, integrations health, and unmapped skills."""

from collections import Counter
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.models.candidate import Candidate
from app.models.matching import SkillNormalization
from app.models.pipeline import Job
from app.models.user import User, UserRole
from app.schemas.settings import (
    IntegrationStatusItem,
    SettingItemResponse,
    SettingPreviewResponse,
    SettingsRegistryResponse,
    SettingUpdateRequest,
    UnmappedSkillItem,
)
from app.services.app_settings import (
    build_integrations_status,
    list_settings_registry,
    preview_setting_impact,
    reset_setting,
    upsert_setting,
)
from app.services.audit import record_audit
from app.services.email_sender import email_sender

router = APIRouter()

SETTINGS_VIEW_ROLES = (UserRole.admin, UserRole.recruiter)


@router.get("/registry", response_model=SettingsRegistryResponse)
async def get_settings_registry(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*SETTINGS_VIEW_ROLES)),
):
    """Return typed settings schema, current values, defaults, effects, and masked integration statuses."""
    version, items = await list_settings_registry(db)
    return SettingsRegistryResponse(
        settings_version=version,
        items=items,
        integrations=build_integrations_status(),
    )


@router.put("/{key}", response_model=SettingItemResponse)
async def update_setting_endpoint(
    key: str,
    payload: SettingUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: validate, persist, bump version, invalidate cache, and audit a setting change."""
    try:
        item, prev_val = await upsert_setting(db, key, payload.value, actor_id=current_user.id)
    except KeyError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown setting: {key}")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="app_setting",
        entity_id=key,
        metadata={
            "key": key,
            "before": prev_val if key != "consent_notice_text" else f"len:{len(str(prev_val))}",
            "after": item.value if key != "consent_notice_text" else f"len:{len(str(item.value))}",
            "version": item.version,
            "effect": item.effect,
        },
    )
    return item


@router.post("/{key}/preview", response_model=SettingPreviewResponse)
async def preview_setting_endpoint(
    key: str,
    payload: SettingUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: preview impact counts before saving a setting change."""
    try:
        return await preview_setting_impact(db, key, payload.value)
    except KeyError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown setting: {key}")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@router.post("/{key}/reset", response_model=SettingItemResponse)
async def reset_setting_endpoint(
    key: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: reset a setting back to its env/config default."""
    try:
        item, prev_val = await reset_setting(db, key)
    except KeyError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown setting: {key}")

    await record_audit(
        db,
        user_id=current_user.id,
        action="reset",
        entity="app_setting",
        entity_id=key,
        metadata={"key": key, "previous": str(prev_val)[:120], "reset_to": str(item.default_value)[:120]},
    )
    return item


@router.get("/integrations/health", response_model=List[IntegrationStatusItem])
async def integrations_health_check(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: live health check of database and configured integrations (never returns secrets)."""
    db_ok = True
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    items = [
        IntegrationStatusItem(
            key="database",
            label="PostgreSQL Database",
            configured=True,
            status="healthy" if db_ok else "degraded",
            summary="Connected and responding to SELECT 1" if db_ok else "Database ping failed",
        ),
        *build_integrations_status(),
    ]
    return items


@router.post("/integrations/test-email", response_model=dict)
async def send_test_email_endpoint(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: send a diagnostic test email to the current admin's email address."""
    ok, err = await email_sender.send_email(
        to_email=current_user.email,
        subject="[HRMS AI] Test Email Delivery Check",
        body=(
            f"Hi {current_user.full_name or current_user.email},\n\n"
            "This is a test email triggered from HRMS AI Settings > Integrations.\n"
            "If you received this, outbound email delivery is working."
        ),
    )
    await record_audit(
        db,
        user_id=current_user.id,
        action="test_email",
        entity="integration",
        entity_id="smtp",
        metadata={"sent": ok, "error": err[:120] if err else None},
    )
    return {"sent": ok, "recipient": current_user.email, "error": err}


@router.get("/skills/unmapped", response_model=List[UnmappedSkillItem])
async def list_unmapped_skills(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*SETTINGS_VIEW_ROLES)),
):
    """Return the top frequent candidate/job skills not yet present in `skill_normalizations`."""
    norms = (await db.execute(select(SkillNormalization))).scalars().all()
    known = set()
    for n in norms:
        known.add((n.canonical_name or "").strip().lower())
        for al in n.aliases or []:
            known.add(str(al).strip().lower())

    cand_counter: Counter[str] = Counter()
    display_map: dict[str, str] = {}
    cands = (await db.execute(select(Candidate.technical_skills, Candidate.tools))).all()
    for tech, tools in cands:
        seen_c = set()
        for raw in list(tech or []) + list(tools or []):
            s = str(raw).strip()
            low = s.lower()
            if s and low not in known and low not in seen_c:
                seen_c.add(low)
                cand_counter[low] += 1
                display_map.setdefault(low, s)

    job_counter: Counter[str] = Counter()
    jobs = (await db.execute(select(Job.required_skills, Job.nice_to_have_skills))).all()
    for req, nice in jobs:
        seen_j = set()
        for raw in list(req or []) + list(nice or []):
            s = str(raw).strip()
            low = s.lower()
            if s and low not in known and low not in seen_j:
                seen_j.add(low)
                job_counter[low] += 1
                display_map.setdefault(low, s)

    all_keys = set(cand_counter.keys()) | set(job_counter.keys())
    ranked = sorted(
        all_keys,
        key=lambda k: (cand_counter[k] + job_counter[k], cand_counter[k], k),
        reverse=True,
    )[:30]
    return [
        UnmappedSkillItem(
            skill=display_map[k],
            candidate_count=cand_counter[k],
            job_count=job_counter[k],
            total_count=cand_counter[k] + job_counter[k],
        )
        for k in ranked
    ]
