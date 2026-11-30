"""Admin-only audit log explorer, pagination, date filtering, and audited CSV export (Phase B4)."""

import csv
from datetime import date, datetime, time, timezone
from io import StringIO
import json
from typing import Any, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.crud.pipeline import list_audit_logs
from app.models.pipeline import AuditLog
from app.models.user import User, UserRole
from app.schemas.pipeline import AuditLogResponse
from app.services.audit import record_audit

router = APIRouter()


def _build_audit_filters(
    *,
    entity: Optional[str],
    entity_id: Optional[str],
    action: Optional[str],
    user_id: Optional[UUID],
    start_date: Optional[date],
    end_date: Optional[date],
):
    conds = []
    if entity:
        conds.append(AuditLog.entity == entity)
    if entity_id:
        conds.append(AuditLog.entity_id == entity_id)
    if action:
        conds.append(AuditLog.action == action)
    if user_id:
        conds.append(AuditLog.user_id == user_id)
    if start_date:
        conds.append(AuditLog.timestamp >= datetime.combine(start_date, time.min, tzinfo=timezone.utc))
    if end_date:
        conds.append(AuditLog.timestamp <= datetime.combine(end_date, time.max, tzinfo=timezone.utc))
    return conds


@router.get("/", response_model=List[AuditLogResponse])
async def get_audit_logs(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin)),
    entity: Optional[str] = Query(None),
    entity_id: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    user_id: Optional[UUID] = Query(None),
    limit: int = Query(100, ge=1, le=500),
):
    """Admin-only: inspect audit trail entries."""
    return await list_audit_logs(
        db,
        entity=entity,
        entity_id=entity_id,
        action=action,
        user_id=user_id,
        limit=limit,
    )


@router.get("/paginated", response_model=dict)
async def get_audit_logs_paginated(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin)),
    entity: Optional[str] = Query(None),
    entity_id: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    user_id: Optional[UUID] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
):
    """Admin-only: paginated audit explorer with actor names and date range filters."""
    conds = _build_audit_filters(
        entity=entity,
        entity_id=entity_id,
        action=action,
        user_id=user_id,
        start_date=start_date,
        end_date=end_date,
    )
    count_q = select(func.count()).select_from(AuditLog)
    data_q = select(AuditLog).order_by(AuditLog.timestamp.desc())
    if conds:
        count_q = count_q.where(*conds)
        data_q = data_q.where(*conds)

    total = int((await db.execute(count_q)).scalar_one())
    rows = (
        await db.execute(data_q.offset((page - 1) * page_size).limit(page_size))
    ).scalars().all()

    uids = {r.user_id for r in rows if r.user_id is not None}
    user_map: dict[UUID, dict[str, Any]] = {}
    if uids:
        urows = (await db.execute(select(User).where(User.id.in_(uids)))).scalars().all()
        user_map = {
            u.id: {
                "name": u.full_name or u.email,
                "email": u.email,
                "is_active": u.is_active,
            }
            for u in urows
        }

    items = []
    for r in rows:
        uinfo = user_map.get(r.user_id) if r.user_id else None
        actor_label = "System"
        if uinfo:
            actor_label = uinfo["name"] + (" (deactivated)" if not uinfo["is_active"] else "")
        items.append(
            {
                "id": str(r.id),
                "user_id": str(r.user_id) if r.user_id else None,
                "actor_name": actor_label,
                "actor_email": uinfo["email"] if uinfo else None,
                "action": r.action,
                "entity": r.entity,
                "entity_id": r.entity_id,
                "metadata": r.details or {},
                "created_at": r.timestamp.isoformat(),
            }
        )

    pages = max(1, (total + page_size - 1) // page_size)
    return {"items": items, "total": total, "page": page, "page_size": page_size, "pages": pages}


@router.get("/export/csv")
async def export_audit_logs_csv(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
    entity: Optional[str] = Query(None),
    entity_id: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    user_id: Optional[UUID] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
):
    """Admin-only: export filtered audit logs as CSV (the export itself is audit-logged)."""
    conds = _build_audit_filters(
        entity=entity,
        entity_id=entity_id,
        action=action,
        user_id=user_id,
        start_date=start_date,
        end_date=end_date,
    )
    q = select(AuditLog).order_by(AuditLog.timestamp.desc()).limit(5000)
    if conds:
        q = q.where(*conds)
    rows = (await db.execute(q)).scalars().all()

    uids = {r.user_id for r in rows if r.user_id is not None}
    user_map: dict[UUID, str] = {}
    if uids:
        urows = (await db.execute(select(User).where(User.id.in_(uids)))).scalars().all()
        user_map = {
            u.id: (u.full_name or u.email) + (" (deactivated)" if not u.is_active else "")
            for u in urows
        }

    await record_audit(
        db,
        user_id=current_user.id,
        action="export_csv",
        entity="audit_log",
        entity_id=None,
        metadata={
            "row_count": len(rows),
            "filters": {k: str(v) for k, v in [("entity", entity), ("action", action)] if v},
        },
    )

    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(["timestamp", "actor", "action", "entity", "entity_id", "metadata"])
    for r in rows:
        writer.writerow(
            [
                r.timestamp.isoformat(),
                user_map.get(r.user_id, "System") if r.user_id else "System",
                r.action,
                r.entity,
                r.entity_id or "",
                json.dumps(r.details or {}, sort_keys=True),
            ]
        )

    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="hrms-audit-logs.csv"'},
    )
