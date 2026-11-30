"""
Phase 6 Analytics endpoints (admin / recruiter / viewer read-only).

All metrics are derived directly from existing ApplicationEvent stage history,
Application, Job, and Candidate.source without duplicating data.

GET /api/v1/analytics/funnel
GET /api/v1/analytics/time-in-stage
GET /api/v1/analytics/time-to-hire
GET /api/v1/analytics/sources
GET /api/v1/analytics/stuck
"""

from datetime import date
from typing import Dict, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.models.user import User, UserRole
from app.schemas.analytics import (
    FunnelAnalyticsResponse,
    SourcesAnalyticsResponse,
    StuckCandidatesResponse,
    TimeInStageResponse,
    TimeToHireResponse,
)
from app.services.analytics import (
    get_funnel_analytics,
    get_source_analytics,
    get_stuck_applications,
    get_time_in_stage_analytics,
    get_time_to_hire_analytics,
)
from app.services.app_settings import ensure_settings_loaded, get_effective_setting

router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)


@router.get("/dashboard-summary", response_model=dict)
async def analytics_dashboard_summary(
    blind: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    """Phase C Bento Dashboard summary: KPIs, 14-day sparklines, and Needs Attention counts."""
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import func, select
    from app.models.backlog import ErasureRequest
    from app.models.candidate import Candidate, ParseJob, ParseJobStatus
    from app.models.pipeline import Job, JobStatus
    from app.models.workflow import Interview, InterviewStatus, Offer, OfferStatus, Scorecard

    await ensure_settings_loaded(db)
    now = datetime.now(timezone.utc)
    week_end = now + timedelta(days=7)

    open_jobs = int(
        (await db.execute(select(func.count()).select_from(Job).where(Job.status == JobStatus.open.value))).scalar_one()
    )
    interviews_this_week = int(
        (
            await db.execute(
                select(func.count())
                .select_from(Interview)
                .where(
                    Interview.status == InterviewStatus.scheduled.value,
                    Interview.scheduled_at >= now,
                    Interview.scheduled_at <= week_end,
                )
            )
        ).scalar_one()
    )
    offers_pending = int(
        (
            await db.execute(
                select(func.count())
                .select_from(Offer)
                .where(Offer.status.in_([OfferStatus.draft.value, OfferStatus.extended.value]))
            )
        ).scalar_one()
    )
    failed_parses = int(
        (
            await db.execute(
                select(func.count()).select_from(ParseJob).where(ParseJob.status == ParseJobStatus.failed.value)
            )
        ).scalar_one()
    )
    pending_erasures = int(
        (
            await db.execute(
                select(func.count()).select_from(ErasureRequest).where(ErasureRequest.status == "pending")
            )
        ).scalar_one()
    )

    # Completed interviews without any submitted scorecard
    completed_ivs = (
        await db.execute(select(Interview.id).where(Interview.status == InterviewStatus.completed.value))
    ).scalars().all()
    scored_ids = set(
        (await db.execute(select(Scorecard.interview_id).distinct())).scalars().all()
    )
    pending_scorecards = sum(1 for iv_id in completed_ivs if iv_id not in scored_ids)

    # 14-day candidate creation sparkline
    since = now - timedelta(days=13)
    recent_dates = (
        await db.execute(select(Candidate.created_at).where(Candidate.created_at >= since))
    ).scalars().all()
    day_buckets: dict[str, int] = {}
    for i in range(14):
        day_buckets[(since + timedelta(days=i)).strftime("%Y-%m-%d")] = 0
    for dt in recent_dates:
        k = dt.astimezone(timezone.utc).strftime("%Y-%m-%d")
        if k in day_buckets:
            day_buckets[k] += 1

    stuck = await get_stuck_applications(db, blind=blind)
    tth = await get_time_to_hire_analytics(db)

    return {
        "open_jobs": open_jobs,
        "interviews_this_week": interviews_this_week,
        "offers_pending": offers_pending,
        "avg_time_to_hire_days": tth.avg_days,
        "candidates_sparkline": list(day_buckets.values()),
        "needs_attention": {
            "stuck_candidates": stuck.total_stuck,
            "pending_scorecards": pending_scorecards,
            "failed_parses": failed_parses,
            "pending_erasures": pending_erasures,
        },
    }


@router.get("/funnel", response_model=FunnelAnalyticsResponse)
async def analytics_funnel(
    job_id: Optional[UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_role(*READ_ROLES)),
):
    return await get_funnel_analytics(
        db, job_id=job_id, start_date=start_date, end_date=end_date
    )


@router.get("/time-in-stage", response_model=TimeInStageResponse)
async def analytics_time_in_stage(
    job_id: Optional[UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_role(*READ_ROLES)),
):
    return await get_time_in_stage_analytics(
        db, job_id=job_id, start_date=start_date, end_date=end_date
    )


@router.get("/time-to-hire", response_model=TimeToHireResponse)
async def analytics_time_to_hire(
    job_id: Optional[UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_role(*READ_ROLES)),
):
    return await get_time_to_hire_analytics(
        db, job_id=job_id, start_date=start_date, end_date=end_date
    )


@router.get("/sources", response_model=SourcesAnalyticsResponse)
async def analytics_sources(
    job_id: Optional[UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_role(*READ_ROLES)),
):
    return await get_source_analytics(
        db, job_id=job_id, start_date=start_date, end_date=end_date
    )


@router.get("/stuck", response_model=StuckCandidatesResponse)
async def analytics_stuck(
    job_id: Optional[UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    applied_days: Optional[int] = Query(default=None, ge=1, le=365),
    screened_days: Optional[int] = Query(default=None, ge=1, le=365),
    interview_days: Optional[int] = Query(default=None, ge=1, le=365),
    offer_days: Optional[int] = Query(default=None, ge=1, le=365),
    blind: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_role(*READ_ROLES)),
):
    await ensure_settings_loaded(db)
    overrides: Dict[str, int] = {
        "applied": applied_days if applied_days is not None else int(get_effective_setting("stuck_applied_days")),
        "screened": screened_days if screened_days is not None else int(get_effective_setting("stuck_screened_days")),
        "interview": interview_days if interview_days is not None else int(get_effective_setting("stuck_interview_days")),
        "offer": offer_days if offer_days is not None else int(get_effective_setting("stuck_offer_days")),
    }

    return await get_stuck_applications(
        db,
        job_id=job_id,
        start_date=start_date,
        end_date=end_date,
        thresholds_override=overrides or None,
        blind=blind,
    )
