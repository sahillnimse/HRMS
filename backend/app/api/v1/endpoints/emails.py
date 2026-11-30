"""Phase 5.3 + Phase B1 endpoints: Email templates (with version history/restore) and preview/send."""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.crud.workflow import (
    build_email_preview,
    create_email_template,
    delete_email_template,
    list_email_templates,
    send_candidate_email,
    update_email_template,
)
from app.models.settings import EmailTemplateVersion
from app.models.user import User, UserRole
from app.models.workflow import EmailTemplate
from app.schemas.settings import EmailTemplateVersionResponse
from app.schemas.workflow import (
    EmailLogResponse,
    EmailPreviewRequest,
    EmailPreviewResponse,
    EmailSendRequest,
    EmailTemplateCreate,
    EmailTemplateResponse,
    EmailTemplateUpdate,
)
from app.services.audit import record_audit

email_templates_router = APIRouter()
emails_router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)
WRITE_ROLES = (UserRole.admin, UserRole.recruiter)


async def _snapshot_template_version(
    db: AsyncSession, template: EmailTemplate, *, edited_by: UUID
) -> EmailTemplateVersion:
    max_ver = (
        await db.execute(
            select(func.coalesce(func.max(EmailTemplateVersion.version), 0)).where(
                EmailTemplateVersion.template_id == template.id
            )
        )
    ).scalar_one()
    snap = EmailTemplateVersion(
        template_id=template.id,
        version=int(max_ver) + 1,
        subject=template.subject,
        body=template.body,
        edited_by=edited_by,
    )
    db.add(snap)
    await db.commit()
    await db.refresh(snap)
    return snap


@email_templates_router.get("/", response_model=List[EmailTemplateResponse])
async def list_email_templates_endpoint(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    return await list_email_templates(db)


@email_templates_router.post(
    "/",
    response_model=EmailTemplateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_email_template_endpoint(
    payload: EmailTemplateCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    try:
        created = await create_email_template(db, payload)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An email template with that key already exists",
        )
    tpl_row = (
        await db.execute(select(EmailTemplate).where(EmailTemplate.id == created.id))
    ).scalar_one_or_none()
    if tpl_row:
        await _snapshot_template_version(db, tpl_row, edited_by=current_user.id)
    await record_audit(
        db,
        user_id=current_user.id,
        action="create",
        entity="email_template",
        entity_id=created.id,
        metadata={"key": created.key},
    )
    return created


@email_templates_router.put("/{template_id}", response_model=EmailTemplateResponse)
async def update_email_template_endpoint(
    template_id: UUID,
    payload: EmailTemplateUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    # Save previous version snapshot if none exists yet so history is never lost
    before_row = (
        await db.execute(select(EmailTemplate).where(EmailTemplate.id == template_id))
    ).scalar_one_or_none()
    if before_row:
        existing_cnt = (
            await db.execute(
                select(func.count())
                .select_from(EmailTemplateVersion)
                .where(EmailTemplateVersion.template_id == template_id)
            )
        ).scalar_one()
        if existing_cnt == 0:
            await _snapshot_template_version(db, before_row, edited_by=current_user.id)

    updated = await update_email_template(db, template_id, payload)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email template not found")

    after_row = (
        await db.execute(select(EmailTemplate).where(EmailTemplate.id == template_id))
    ).scalar_one_or_none()
    if after_row:
        await _snapshot_template_version(db, after_row, edited_by=current_user.id)

    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="email_template",
        entity_id=template_id,
        metadata={"key": updated.key},
    )
    return updated


@email_templates_router.get(
    "/{template_id}/versions", response_model=List[EmailTemplateVersionResponse]
)
async def list_email_template_versions_endpoint(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin, UserRole.recruiter)),
):
    rows = (
        await db.execute(
            select(EmailTemplateVersion)
            .where(EmailTemplateVersion.template_id == template_id)
            .order_by(EmailTemplateVersion.version.desc())
            .limit(30)
        )
    ).scalars().all()
    return [EmailTemplateVersionResponse.model_validate(r) for r in rows]


@email_templates_router.post(
    "/{template_id}/restore/{version_id}", response_model=EmailTemplateResponse
)
async def restore_email_template_version_endpoint(
    template_id: UUID,
    version_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    snap = (
        await db.execute(
            select(EmailTemplateVersion).where(
                EmailTemplateVersion.id == version_id,
                EmailTemplateVersion.template_id == template_id,
            )
        )
    ).scalar_one_or_none()
    if not snap:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template version not found")

    updated = await update_email_template(
        db,
        template_id,
        EmailTemplateUpdate(subject=snap.subject, body=snap.body),
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email template not found")

    after_row = (
        await db.execute(select(EmailTemplate).where(EmailTemplate.id == template_id))
    ).scalar_one_or_none()
    if after_row:
        await _snapshot_template_version(db, after_row, edited_by=current_user.id)

    await record_audit(
        db,
        user_id=current_user.id,
        action="restore",
        entity="email_template",
        entity_id=template_id,
        metadata={"restored_version": snap.version},
    )
    return updated


@email_templates_router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_email_template_endpoint(
    template_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    ok = await delete_email_template(db, template_id)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email template not found")
    await record_audit(
        db,
        user_id=current_user.id,
        action="delete",
        entity="email_template",
        entity_id=template_id,
        metadata={},
    )
    return None


@emails_router.post("/preview", response_model=EmailPreviewResponse)
async def preview_email_endpoint(
    payload: EmailPreviewRequest,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    preview, err = await build_email_preview(
        db,
        candidate_id=payload.candidate_id,
        application_id=payload.application_id,
        template_key=payload.template_key,
        subject_override=payload.subject,
        body_override=payload.body,
        extra_vars=payload.extra_vars,
    )
    if err == "candidate_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")
    if err == "template_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email template not found")
    assert preview is not None
    return preview


@emails_router.post("/send", response_model=EmailLogResponse, status_code=status.HTTP_201_CREATED)
async def send_email_endpoint(
    payload: EmailSendRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    sent, err = await send_candidate_email(db, payload, actor_id=current_user.id)
    if err == "rejection_confirmation_required":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Rejection emails require explicit manual confirmation (`confirm_rejection: true`).",
        )
    if err == "candidate_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")
    if err == "template_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email template not found")
    if err in ("missing_recipient_email", "missing_subject"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err.replace("_", " "))
    assert sent is not None
    return sent
