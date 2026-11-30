"""Skill normalization management endpoints (Phase 2 + Phase B1 delete/preview/CSV import)."""

import csv
from io import StringIO
from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.crud.matching import list_skill_normalizations, upsert_skill_normalization
from app.models.candidate import Candidate
from app.models.matching import SkillNormalization
from app.models.pipeline import Job
from app.models.user import User, UserRole
from app.schemas.matching import SkillNormalizationCreate, SkillNormalizationResponse
from app.services.audit import record_audit

router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)


class SkillCsvImportRequest(BaseModel):
    csv_text: str = Field(..., min_length=3, max_length=100_000)


@router.get("/normalizations", response_model=List[SkillNormalizationResponse])
async def get_skill_normalizations(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    return await list_skill_normalizations(db)


@router.get("/normalizations/preview", response_model=dict)
async def preview_skill_alias_impact(
    alias: str = Query(..., min_length=1, max_length=120),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin, UserRole.recruiter)),
):
    """Preview how many candidates and jobs reference a skill alias."""
    needle = alias.strip().lower()
    cand_hits = 0
    for tech, tools in (await db.execute(select(Candidate.technical_skills, Candidate.tools))).all():
        items = {str(s).strip().lower() for s in list(tech or []) + list(tools or [])}
        if needle in items:
            cand_hits += 1
    job_hits = 0
    for req, nice in (await db.execute(select(Job.required_skills, Job.nice_to_have_skills))).all():
        items = {str(s).strip().lower() for s in list(req or []) + list(nice or [])}
        if needle in items:
            job_hits += 1
    return {
        "alias": alias.strip(),
        "candidates_affected": cand_hits,
        "jobs_affected": job_hits,
    }


@router.post(
    "/normalizations",
    response_model=SkillNormalizationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_or_update_skill_normalization(
    payload: SkillNormalizationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    created = await upsert_skill_normalization(db, payload)
    await record_audit(
        db,
        user_id=current_user.id,
        action="upsert",
        entity="skill_normalization",
        entity_id=created.id,
        metadata={"canonical_name": created.canonical_name, "aliases": list(created.aliases or [])[:10]},
    )
    return created


@router.post("/normalizations/import-csv", response_model=dict)
async def import_skill_normalizations_csv(
    payload: SkillCsvImportRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: bulk import `alias,canonical_name` rows from CSV text."""
    reader = csv.reader(StringIO(payload.csv_text.strip()))
    grouped: dict[str, list[str]] = {}
    skipped = 0
    for idx, row in enumerate(reader):
        if len(row) < 2:
            skipped += 1
            continue
        alias_val = row[0].strip()
        canon_val = row[1].strip()
        if idx == 0 and alias_val.lower() in ("alias", "from", "skill"):
            continue
        if not alias_val or not canon_val:
            skipped += 1
            continue
        grouped.setdefault(canon_val, []).append(alias_val)

    imported = 0
    for canon_val, aliases_list in grouped.items():
        existing = (
            await db.execute(
                select(SkillNormalization).where(SkillNormalization.canonical_name == canon_val)
            )
        ).scalar_one_or_none()
        merged = list(existing.aliases or []) if existing else []
        merged_low = {a.lower() for a in merged}
        for a in aliases_list:
            if a.lower() not in merged_low:
                merged.append(a)
                merged_low.add(a.lower())
        await upsert_skill_normalization(
            db, SkillNormalizationCreate(canonical_name=canon_val, aliases=merged)
        )
        imported += len(aliases_list)

    await record_audit(
        db,
        user_id=current_user.id,
        action="import_csv",
        entity="skill_normalization",
        entity_id=None,
        metadata={"imported": imported, "skipped": skipped},
    )
    return {"imported": imported, "skipped": skipped}


@router.delete("/normalizations/{norm_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_skill_normalization(
    norm_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    row = (
        await db.execute(select(SkillNormalization).where(SkillNormalization.id == norm_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Skill normalization not found"
        )
    canon_name = row.canonical_name
    await db.delete(row)
    await db.commit()
    await record_audit(
        db,
        user_id=current_user.id,
        action="delete",
        entity="skill_normalization",
        entity_id=norm_id,
        metadata={"canonical_name": canon_name},
    )
    return None
