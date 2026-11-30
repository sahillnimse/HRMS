"""Phase C: Saved Filter Views (`/api/v1/saved-views`)."""

from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_role
from app.models.productivity import SavedView
from app.models.user import User, UserRole
from app.services.audit import record_audit

router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)


class SavedViewCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    entity: str = Field(default="candidates", max_length=32)
    is_shared: bool = False
    filters: Dict[str, Any] = Field(default_factory=dict)


class SavedViewResponse(BaseModel):
    id: UUID
    user_id: UUID
    name: str
    entity: str
    is_shared: bool
    filters: Dict[str, Any]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


@router.get("/", response_model=List[SavedViewResponse])
async def list_saved_views(
    entity: Optional[str] = Query(default="candidates"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*READ_ROLES)),
):
    q = select(SavedView).where(
        or_(SavedView.user_id == current_user.id, SavedView.is_shared.is_(True))
    )
    if entity:
        q = q.where(SavedView.entity == entity)
    rows = (await db.execute(q.order_by(SavedView.created_at.desc()))).scalars().all()
    return [SavedViewResponse.model_validate(r) for r in rows]


@router.post("/", response_model=SavedViewResponse, status_code=status.HTTP_201_CREATED)
async def create_saved_view(
    payload: SavedViewCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Viewers can save private views; only admin/recruiter can create shared workspace views
    is_shared = bool(payload.is_shared and current_user.role in (UserRole.admin, UserRole.recruiter))
    row = SavedView(
        user_id=current_user.id,
        name=payload.name.strip(),
        entity=payload.entity.strip()[:32] or "candidates",
        is_shared=is_shared,
        filters=payload.filters or {},
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)

    await record_audit(
        db,
        user_id=current_user.id,
        action="create",
        entity="saved_view",
        entity_id=row.id,
        metadata={"name": row.name, "is_shared": row.is_shared},
    )
    return SavedViewResponse.model_validate(row)


@router.delete("/{view_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_saved_view(
    view_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = (await db.execute(select(SavedView).where(SavedView.id == view_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved view not found")
    if row.user_id != current_user.id and current_user.role != UserRole.admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to delete this view")
    await db.delete(row)
    await db.commit()
    await record_audit(
        db,
        user_id=current_user.id,
        action="delete",
        entity="saved_view",
        entity_id=view_id,
        metadata={},
    )
    return None
