"""Talent Pools & Tags endpoints (`/api/v1/talent-pools`)."""

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.crud.backlog import (
    add_candidate_to_pool,
    create_talent_pool,
    delete_talent_pool,
    list_pool_members,
    list_talent_pools,
    remove_candidate_from_pool,
)
from app.models.backlog import TalentPool, TalentPoolMember
from app.models.user import User, UserRole
from app.schemas.backlog import (
    TalentPoolCreate,
    TalentPoolMemberAdd,
    TalentPoolMemberItem,
    TalentPoolResponse,
)
from app.services.audit import record_audit


class TalentPoolUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    color: Optional[str] = Field(default=None, max_length=32)


class TalentPoolMergeRequest(BaseModel):
    target_pool_id: UUID

router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)
WRITE_ROLES = (UserRole.admin, UserRole.recruiter)


@router.get("/", response_model=List[TalentPoolResponse])
async def list_talent_pools_endpoint(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    return await list_talent_pools(db)


@router.post("/", response_model=TalentPoolResponse, status_code=status.HTTP_201_CREATED)
async def create_talent_pool_endpoint(
    payload: TalentPoolCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    try:
        return await create_talent_pool(db, payload, actor_id=current_user.id)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A talent pool with that name already exists",
        )


@router.patch("/{pool_id}", response_model=TalentPoolResponse)
async def update_talent_pool_endpoint(
    pool_id: UUID,
    payload: TalentPoolUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    """Rename or update a talent pool (never modifies candidates)."""
    pool = (await db.execute(select(TalentPool).where(TalentPool.id == pool_id))).scalar_one_or_none()
    if not pool:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Talent pool not found")
    if payload.name is not None:
        pool.name = payload.name.strip()
    if payload.description is not None:
        pool.description = payload.description.strip()
    if payload.color is not None:
        pool.color = payload.color.strip()
    try:
        db.add(pool)
        await db.commit()
        await db.refresh(pool)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A talent pool with that name already exists",
        )
    cnt = int(
        (
            await db.execute(
                select(func.count()).select_from(TalentPoolMember).where(TalentPoolMember.pool_id == pool.id)
            )
        ).scalar_one()
    )
    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="talent_pool",
        entity_id=pool.id,
        metadata={"name": pool.name},
    )
    return TalentPoolResponse(
        id=pool.id,
        name=pool.name,
        description=pool.description,
        color=pool.color,
        member_count=cnt,
        created_at=pool.created_at,
    )


@router.post("/{pool_id}/merge", response_model=dict)
async def merge_talent_pool_endpoint(
    pool_id: UUID,
    payload: TalentPoolMergeRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    """Merge all members from `pool_id` into `target_pool_id` and delete the source pool (candidates untouched)."""
    if pool_id == payload.target_pool_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot merge a pool into itself")
    src = (await db.execute(select(TalentPool).where(TalentPool.id == pool_id))).scalar_one_or_none()
    tgt = (
        await db.execute(select(TalentPool).where(TalentPool.id == payload.target_pool_id))
    ).scalar_one_or_none()
    if not src or not tgt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Talent pool not found")

    src_members = (
        await db.execute(select(TalentPoolMember).where(TalentPoolMember.pool_id == src.id))
    ).scalars().all()
    moved = 0
    for m in src_members:
        stmt = (
            pg_insert(TalentPoolMember)
            .values(
                pool_id=tgt.id,
                candidate_id=m.candidate_id,
                added_by=m.added_by or current_user.id,
                notes=m.notes or "",
            )
            .on_conflict_do_nothing(constraint="uq_talent_pool_members_pool_cand")
        )
        await db.execute(stmt)
        moved += 1

    src_name = src.name
    await db.delete(src)
    await db.commit()
    await record_audit(
        db,
        user_id=current_user.id,
        action="merge",
        entity="talent_pool",
        entity_id=tgt.id,
        metadata={"source_pool": src_name, "target_pool": tgt.name, "moved_members": moved},
    )
    return {"merged_from": src_name, "target_pool_id": str(tgt.id), "moved_members": moved}


@router.delete("/{pool_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_talent_pool_endpoint(
    pool_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    ok = await delete_talent_pool(db, pool_id)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Talent pool not found")
    return None


@router.get("/{pool_id}/members", response_model=List[TalentPoolMemberItem])
async def list_pool_members_endpoint(
    pool_id: UUID,
    blind: bool = Query(False),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    members = await list_pool_members(db, pool_id, blind=blind)
    if members is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Talent pool not found")
    return members


@router.post("/{pool_id}/members", status_code=status.HTTP_201_CREATED)
async def add_pool_member_endpoint(
    pool_id: UUID,
    payload: TalentPoolMemberAdd,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    ok, err = await add_candidate_to_pool(
        db, pool_id, payload.candidate_id, notes=payload.notes, actor_id=current_user.id
    )
    if err == "pool_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Talent pool not found")
    if err == "candidate_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")
    return {"status": "added", "pool_id": str(pool_id), "candidate_id": str(payload.candidate_id)}


@router.delete("/{pool_id}/members/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_pool_member_endpoint(
    pool_id: UUID,
    candidate_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    ok = await remove_candidate_from_pool(db, pool_id, candidate_id)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pool membership not found")
    return None
