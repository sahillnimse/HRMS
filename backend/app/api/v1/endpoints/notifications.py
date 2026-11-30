"""Phase C: Persisted Notifications & idempotent reminder/digest generator (`/api/v1/notifications`)."""

from datetime import datetime, timedelta, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_role
from app.models.backlog import ErasureRequest
from app.models.productivity import Notification
from app.models.user import User, UserRole
from app.models.workflow import Interview, InterviewParticipant, InterviewStatus
from app.services.analytics import get_stuck_applications

router = APIRouter()


class NotificationResponse(BaseModel):
    id: UUID
    user_id: UUID
    type: str
    title: str
    body: str
    link: Optional[str] = None
    read_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class NotificationsListResponse(BaseModel):
    unread_count: int
    items: List[NotificationResponse]


async def create_notification(
    db: AsyncSession,
    *,
    user_id: UUID,
    notif_type: str,
    title: str,
    body: str = "",
    link: Optional[str] = None,
    dedup_key: Optional[str] = None,
) -> None:
    """Insert an in-app notification idempotently (ignoring duplicate user_id+dedup_key)."""
    if dedup_key:
        stmt = (
            pg_insert(Notification)
            .values(
                user_id=user_id,
                type=notif_type,
                title=title[:200],
                body=body[:2000],
                link=link[:255] if link else None,
                dedup_key=dedup_key[:160],
            )
            .on_conflict_do_nothing()
        )
        await db.execute(stmt)
    else:
        db.add(
            Notification(
                user_id=user_id,
                type=notif_type,
                title=title[:200],
                body=body[:2000],
                link=link[:255] if link else None,
            )
        )


async def generate_scheduled_notifications(db: AsyncSession) -> int:
    """Idempotently generate interview reminders (24h/1h), DPDP erasure alerts, and daily stuck digests."""
    now = datetime.now(timezone.utc)
    today_tag = now.strftime("%Y-%m-%d")
    created = 0

    # 1. Upcoming interviews within 24h
    soon_end = now + timedelta(hours=24)
    ivs = (
        await db.execute(
            select(Interview, InterviewParticipant.user_id)
            .join(InterviewParticipant, InterviewParticipant.interview_id == Interview.id)
            .where(
                Interview.status == InterviewStatus.scheduled.value,
                Interview.scheduled_at >= now,
                Interview.scheduled_at <= soon_end,
            )
        )
    ).all()
    for iv, uid in ivs:
        hours_left = max(1, int((iv.scheduled_at - now).total_seconds() // 3600))
        bucket = "1h" if hours_left <= 1 else "24h"
        await create_notification(
            db,
            user_id=uid,
            notif_type="interview_reminder",
            title=f"Upcoming Interview: {iv.round_name}",
            body=f"Scheduled in ~{hours_left}h ({iv.mode}). Open Interviews to review candidate dossier.",
            link="/interviews",
            dedup_key=f"iv:{iv.id}:{bucket}",
        )
        created += 1

    # 2. Daily stuck-candidates digest for active admins & recruiters
    stuck = await get_stuck_applications(db, blind=True)
    if stuck.total_stuck > 0:
        staff = (
            await db.execute(
                select(User).where(
                    User.is_active.is_(True),
                    User.role.in_([UserRole.admin, UserRole.recruiter]),
                )
            )
        ).scalars().all()
        for u in staff:
            if (u.preferences or {}).get("notifications", {}).get("stuck_digest") is False:
                continue
            await create_notification(
                db,
                user_id=u.id,
                notif_type="stuck_digest",
                title=f"{stuck.total_stuck} candidate(s) past stage SLA",
                body="Review stalled applications in Hiring Analytics to keep your hiring velocity on track.",
                link="/analytics",
                dedup_key=f"stuck_digest:{today_tag}",
            )
            created += 1

    # 3. Pending DPDP erasure requests alert for admins
    pending_dpdp = int(
        (
            await db.execute(
                select(func.count()).select_from(ErasureRequest).where(ErasureRequest.status == "pending")
            )
        ).scalar_one()
    )
    if pending_dpdp > 0:
        admins = (
            await db.execute(
                select(User).where(User.is_active.is_(True), User.role == UserRole.admin)
            )
        ).scalars().all()
        for adm in admins:
            await create_notification(
                db,
                user_id=adm.id,
                notif_type="erasure_due",
                title=f"{pending_dpdp} pending DPDP erasure request(s)",
                body="Open Privacy & DPDP to review and execute pending data erasure requests.",
                link="/privacy",
                dedup_key=f"dpdp_due:{today_tag}",
            )
            created += 1

    await db.commit()
    return created


@router.get("/", response_model=NotificationsListResponse)
async def list_my_notifications(
    unread_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        q = q.where(Notification.read_at.is_(None))
    rows = (await db.execute(q.order_by(Notification.created_at.desc()).limit(limit))).scalars().all()

    unread_count = int(
        (
            await db.execute(
                select(func.count())
                .select_from(Notification)
                .where(Notification.user_id == current_user.id, Notification.read_at.is_(None))
            )
        ).scalar_one()
    )
    return NotificationsListResponse(
        unread_count=unread_count,
        items=[NotificationResponse.model_validate(r) for r in rows],
    )


@router.post("/{notification_id}/read", response_model=NotificationResponse)
async def mark_notification_read(
    notification_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if row.read_at is None:
        row.read_at = datetime.now(timezone.utc)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return NotificationResponse.model_validate(row)


@router.post("/read-all", response_model=dict)
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    res = await db.execute(
        update(Notification)
        .where(Notification.user_id == current_user.id, Notification.read_at.is_(None))
        .values(read_at=now)
    )
    await db.commit()
    return {"marked_read": res.rowcount or 0}


@router.post("/generate-reminders", response_model=dict)
async def trigger_reminders_endpoint(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin, UserRole.recruiter)),
):
    """Trigger idempotent generation of interview reminders, stuck digests, and DPDP alerts."""
    processed = await generate_scheduled_notifications(db)
    return {"processed": processed}
