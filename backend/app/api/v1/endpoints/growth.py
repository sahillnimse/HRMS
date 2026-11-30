"""Phase D Growth module endpoints:
- D1: Public Careers Page (/api/v1/public/careers/*)
- D2: JD Writer & Inclusive-Language Checker (/api/v1/jd-writer/*)
- D3: Requisitions Approval Workflow (/api/v1/requisitions/*)
- D5: Offer Letter Templates & Immutable PDF Snapshots (/api/v1/offer-templates/*, /api/v1/offers/{id}/letter/*)
"""

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import time
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_role
from app.api.v1.endpoints.notifications import create_notification
from app.core.config import settings
from app.models.candidate import Candidate, ResumeFile, ResumeFileStatus
from app.models.growth import JDDraft, OfferLetter, OfferLetterTemplate, Requisition
from app.models.pipeline import Application, ApplicationStage, Job, JobStatus
from app.models.user import User, UserRole
from app.models.workflow import Offer
from app.services.app_settings import ensure_settings_loaded, get_effective_setting
from app.services.audit import record_audit
from app.services.email_sender import email_sender
from app.services.file_storage import storage
from app.services.jd_writer import build_deterministic_jd, check_inclusive_language
from app.services.normalization import normalize_email, normalize_phone

public_careers_router = APIRouter()
jd_writer_router = APIRouter()
requisitions_router = APIRouter()
offer_templates_router = APIRouter()
offer_letters_router = APIRouter()

READ_ROLES = (UserRole.admin, UserRole.recruiter, UserRole.viewer)
WRITE_ROLES = (UserRole.admin, UserRole.recruiter)

# Simple in-memory IP rate limit for public careers applications (5 per 15 min)
_careers_rate: Dict[str, List[float]] = {}
CAREERS_WINDOW_SECONDS = 900
CAREERS_MAX_APPLIES = 5

DEFAULT_OFFER_TEMPLATE = (
    "Dear {{candidate_name}},\n\n"
    "We are delighted to offer you the position of {{job_title}} in the {{department}} team ({{location}}).\n\n"
    "Compensation: {{currency}} {{offered_ctc}}\n"
    "Expected Joining Date: {{expected_joining_date}}\n\n"
    "Please reply to confirm your acceptance of this offer.\n\n"
    "Warm regards,\n"
    "Talent Acquisition Team"
)


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check_careers_rate(ip: str) -> None:
    now = time.time()
    recent = [ts for ts in _careers_rate.get(ip, []) if now - ts < CAREERS_WINDOW_SECONDS]
    if len(recent) >= CAREERS_MAX_APPLIES:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many applications submitted from this IP. Please try again later.",
        )
    recent.append(now)
    _careers_rate[ip] = recent


def _is_valid_cv_magic(filename: str, content: bytes) -> bool:
    ext = Path(filename or "").suffix.lower()
    if ext == ".pdf":
        return content.startswith(b"%PDF")
    if ext == ".docx":
        return content.startswith(b"PK\x03\x04")
    return False


# ===========================================================================
# D1: Public Careers Page
# ===========================================================================


async def _ensure_careers_enabled(db: AsyncSession) -> None:
    await ensure_settings_loaded(db)
    setting_enabled = bool(get_effective_setting("careers_page_enabled"))
    if not (settings.ENABLE_PUBLIC_CAREERS or setting_enabled):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Public careers portal is not enabled.",
        )


@public_careers_router.get("/jobs")
async def list_public_jobs(db: AsyncSession = Depends(get_db)):
    """Public unauthenticated listing of open, public-flagged roles (zero internal metadata)."""
    await _ensure_careers_enabled(db)
    rows = (
        await db.execute(
            select(Job)
            .where(Job.status == JobStatus.open, Job.is_public.is_(True))
            .order_by(Job.created_at.desc())
        )
    ).scalars().all()
    consent_text = str(get_effective_setting("consent_notice_text"))
    consent_version = int(get_effective_setting("consent_notice_version") or 1)
    return {
        "consent_text": consent_text,
        "consent_notice_version": consent_version,
        "jobs": [
            {
                "id": str(j.id),
                "title": j.title,
                "department": j.department,
                "location": j.location,
                "description": j.description,
                "required_skills": j.required_skills or [],
                "nice_to_have_skills": j.nice_to_have_skills or [],
                "min_years": j.min_years,
                "max_years": j.max_years,
                "posted_at": j.created_at.isoformat() if j.created_at else None,
            }
            for j in rows
        ],
    }


@public_careers_router.post("/jobs/{job_id}/apply", status_code=status.HTTP_201_CREATED)
async def apply_public_job(
    job_id: UUID,
    request: Request,
    full_name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(default=""),
    referrer_name: str = Form(default=""),
    consent_accepted: bool = Form(default=False),
    website: str = Form(default=""),  # Honeypot field: bots fill this
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    """Public job application with honeypot, rate limit, magic-byte validation, and DPDP consent."""
    await _ensure_careers_enabled(db)
    if website.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid submission")
    if not consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must accept the privacy consent notice to apply.",
        )

    _check_careers_rate(_client_ip(request))

    job = (
        await db.execute(
            select(Job).where(Job.id == job_id, Job.status == JobStatus.open, Job.is_public.is_(True))
        )
    ).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Public role not found")

    raw_bytes = await file.read()
    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    if not raw_bytes or len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Resume must be between 1 byte and {settings.MAX_FILE_SIZE_MB} MB.",
        )
    if not _is_valid_cv_magic(file.filename or "", raw_bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or invalid file format. Only valid PDF and DOCX files are accepted.",
        )

    orig_name = (file.filename or "resume.pdf")[:255]
    ctype = file.content_type or "application/octet-stream"
    saved = await storage.save_file(raw_bytes, orig_name, ctype)

    rf = ResumeFile(
        original_filename=orig_name,
        stored_filename=saved["stored_filename"],
        file_path=saved["file_path"],
        file_size=saved["file_size"],
        content_type=saved["content_type"],
        status=ResumeFileStatus.attached.value,
    )
    db.add(rf)
    await db.flush()

    consent_version = int(get_effective_setting("consent_notice_version") or 1)
    norm_email = normalize_email(email)
    norm_phone = normalize_phone(phone) if phone.strip() else None

    cand = Candidate(
        full_name=full_name.strip()[:255],
        email=norm_email,
        phone=phone.strip()[:50] or None,
        phone_normalized=norm_phone,
        profile_summary=f"Applied via public careers page for {job.title}.",
        years_experience=0.0,
        primary_domain=job.department or "General",
        resume_file_id=rf.id,
        consent_given_at=datetime.now(timezone.utc),
        consent_notice_version=consent_version,
        source="referral" if referrer_name.strip() else "careers_page",
        referrer_name=referrer_name.strip()[:160] or None,
        raw_parsed_data={"source_channel": "public_careers"},
    )
    db.add(cand)
    await db.flush()

    app_row = Application(
        candidate_id=cand.id,
        job_id=job.id,
        stage=ApplicationStage.applied,
    )
    db.add(app_row)
    await db.flush()

    # Notify active recruiters/admins
    staff = (
        await db.execute(
            select(User.id).where(
                User.is_active.is_(True),
                User.role.in_([UserRole.admin, UserRole.recruiter]),
            )
        )
    ).scalars().all()
    for uid in staff:
        await create_notification(
            db,
            user_id=uid,
            notif_type="careers_application",
            title=f"New public application for {job.title}",
            body=f"{cand.full_name} applied via the public careers portal.",
            link=f"/candidates/{cand.id}",
            dedup_key=f"careers:{app_row.id}:{uid}",
        )

    await record_audit(
        db,
        user_id=None,
        action="public_apply",
        entity="application",
        entity_id=app_row.id,
        metadata={
            "job_id": str(job.id),
            "source": cand.source,
            "consent_notice_version": consent_version,
        },
        commit=False,
    )
    await db.commit()

    if norm_email:
        try:
            await email_sender.send_email(
                to_email=norm_email,
                subject=f"Application received — {job.title}",
                body=(
                    f"Hi {cand.full_name},\n\n"
                    f"Thank you for applying for {job.title}. Our hiring team has received your resume and will review it shortly.\n"
                ),
            )
        except Exception:
            pass

    return {
        "application_id": str(app_row.id),
        "job_title": job.title,
        "consent_notice_version": consent_version,
        "message": "Application received! Thank you for applying.",
    }


# ===========================================================================
# D2: JD Writer & Inclusive-Language Checker
# ===========================================================================


class JDGenerateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    department: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=255)
    required_skills: List[str] = Field(default_factory=list)
    nice_to_have_skills: List[str] = Field(default_factory=list)
    existing_text: str = Field(default="")
    mode: str = Field(default="draft", pattern="^(draft|improve)$")
    job_id: Optional[UUID] = None


class InclusiveCheckRequest(BaseModel):
    text: str = Field(default="")


@jd_writer_router.post("/check-inclusive")
async def check_inclusive_endpoint(
    payload: InclusiveCheckRequest,
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_JD_WRITER:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="JD Writer is disabled (ENABLE_JD_WRITER=false).")
    flags = check_inclusive_language(payload.text)
    return {"flags": flags, "is_inclusive": len(flags) == 0}


@jd_writer_router.post("/generate")
async def generate_jd_endpoint(
    payload: JDGenerateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_JD_WRITER:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="JD Writer is disabled (ENABLE_JD_WRITER=false).")

    input_flags = check_inclusive_language(payload.existing_text) if payload.existing_text else []
    draft_text = build_deterministic_jd(
        title=payload.title.strip(),
        department=payload.department.strip(),
        location=payload.location.strip(),
        required_skills=payload.required_skills,
        nice_to_have_skills=payload.nice_to_have_skills,
        existing_text=payload.existing_text,
        mode=payload.mode,
    )
    output_flags = check_inclusive_language(draft_text)

    draft = JDDraft(
        job_id=payload.job_id,
        title=payload.title.strip(),
        draft_text=draft_text,
        inclusive_flags=output_flags,
        created_by=current_user.id,
    )
    db.add(draft)
    await db.flush()

    # Keep only last 5 drafts per user
    user_drafts = (
        await db.execute(
            select(JDDraft)
            .where(JDDraft.created_by == current_user.id)
            .order_by(desc(JDDraft.created_at))
        )
    ).scalars().all()
    for stale in user_drafts[5:]:
        await db.delete(stale)

    await record_audit(
        db,
        user_id=current_user.id,
        action="jd_draft_generate",
        entity="jd_draft",
        entity_id=draft.id,
        metadata={"mode": payload.mode, "input_flags": len(input_flags), "output_flags": len(output_flags)},
        commit=False,
    )
    await db.commit()
    await db.refresh(draft)

    return {
        "id": str(draft.id),
        "title": draft.title,
        "draft_text": draft.draft_text,
        "input_inclusive_flags": input_flags,
        "inclusive_flags": output_flags,
        "created_at": draft.created_at.isoformat(),
    }


@jd_writer_router.get("/drafts")
async def list_jd_drafts(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_JD_WRITER:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="JD Writer is disabled.")
    rows = (
        await db.execute(
            select(JDDraft)
            .where(JDDraft.created_by == current_user.id)
            .order_by(desc(JDDraft.created_at))
            .limit(5)
        )
    ).scalars().all()
    return [
        {
            "id": str(d.id),
            "job_id": str(d.job_id) if d.job_id else None,
            "title": d.title,
            "draft_text": d.draft_text,
            "inclusive_flags": d.inclusive_flags or [],
            "created_at": d.created_at.isoformat(),
        }
        for d in rows
    ]


# ===========================================================================
# D3: Requisitions Approval Workflow
# ===========================================================================


class RequisitionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    department: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=255)
    headcount: int = Field(default=1, ge=1, le=100)
    justification: str = Field(default="")
    budget_range: str = Field(default="", max_length=120)


class RequisitionDecision(BaseModel):
    decision: str = Field(..., pattern="^(approved|rejected)$")
    review_note: str = Field(default="")


def _serialize_req(r: Requisition) -> dict:
    return {
        "id": str(r.id),
        "title": r.title,
        "department": r.department,
        "location": r.location,
        "headcount": r.headcount,
        "justification": r.justification,
        "budget_range": r.budget_range,
        "status": r.status,
        "review_note": r.review_note,
        "requested_by": str(r.requested_by) if r.requested_by else None,
        "reviewed_by": str(r.reviewed_by) if r.reviewed_by else None,
        "created_job_id": str(r.created_job_id) if r.created_job_id else None,
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


@requisitions_router.get("/")
async def list_requisitions(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*READ_ROLES)),
):
    if not settings.ENABLE_REQUISITIONS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requisitions module is disabled.")
    rows = (await db.execute(select(Requisition).order_by(desc(Requisition.created_at)))).scalars().all()
    return [_serialize_req(r) for r in rows]


@requisitions_router.post("/", status_code=status.HTTP_201_CREATED)
async def create_requisition(
    payload: RequisitionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_REQUISITIONS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requisitions module is disabled.")
    req = Requisition(
        title=payload.title.strip(),
        department=payload.department.strip(),
        location=payload.location.strip(),
        headcount=payload.headcount,
        justification=payload.justification.strip(),
        budget_range=payload.budget_range.strip(),
        status="pending",
        requested_by=current_user.id,
    )
    db.add(req)
    await db.flush()
    await record_audit(
        db,
        user_id=current_user.id,
        action="create",
        entity="requisition",
        entity_id=req.id,
        metadata={"title": req.title, "headcount": req.headcount},
        commit=False,
    )
    await db.commit()
    await db.refresh(req)
    return _serialize_req(req)


@requisitions_router.post("/{req_id}/decision")
async def decide_requisition(
    req_id: UUID,
    payload: RequisitionDecision,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    if not settings.ENABLE_REQUISITIONS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requisitions module is disabled.")
    req = (await db.execute(select(Requisition).where(Requisition.id == req_id))).scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requisition not found")
    if req.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Requisition already decided")

    req.status = payload.decision
    req.review_note = payload.review_note.strip() or None
    req.reviewed_by = current_user.id

    if payload.decision == "approved":
        draft_job = Job(
            title=req.title,
            department=req.department,
            location=req.location,
            description=req.justification or f"Auto-created from approved requisition ({req.headcount} headcount).",
            status=JobStatus.draft,
            is_public=False,
            created_by=current_user.id,
        )
        db.add(draft_job)
        await db.flush()
        req.created_job_id = draft_job.id

    if req.requested_by:
        await create_notification(
            db,
            user_id=req.requested_by,
            notif_type="requisition_decision",
            title=f"Requisition {payload.decision}: {req.title}",
            body=payload.review_note.strip() or f"Your requisition for {req.title} was {payload.decision}.",
            link=f"/jobs/{req.created_job_id}" if req.created_job_id else "/requisitions",
            dedup_key=f"req:{req.id}:{payload.decision}",
        )

    await record_audit(
        db,
        user_id=current_user.id,
        action=f"requisition_{payload.decision}",
        entity="requisition",
        entity_id=req.id,
        metadata={
            "decision": payload.decision,
            "created_job_id": str(req.created_job_id) if req.created_job_id else None,
        },
        commit=False,
    )
    await db.commit()
    await db.refresh(req)
    return _serialize_req(req)


# ===========================================================================
# D5: Offer Letter Templates & Immutable PDF Snapshots (Admin/Recruiter ONLY)
# ===========================================================================


class OfferTemplateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    body_template: str = Field(..., min_length=10)


class GenerateOfferLetterIn(BaseModel):
    template_id: Optional[UUID] = None
    custom_body: Optional[str] = None


def _render_offer_pdf(title: str, body: str) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=22 * mm,
        rightMargin=22 * mm,
        topMargin=22 * mm,
        bottomMargin=22 * mm,
        title=title,
    )
    styles = getSampleStyleSheet()
    heading = ParagraphStyle(
        "OfferHeading",
        parent=styles["Heading1"],
        fontSize=16,
        spaceAfter=12,
    )
    body_style = ParagraphStyle(
        "OfferBody",
        parent=styles["Normal"],
        fontSize=11,
        leading=16,
        spaceAfter=8,
    )
    story = [Paragraph(title, heading), Spacer(1, 4 * mm)]
    for para in body.split("\n\n"):
        safe = (
            para.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\n", "<br/>")
        )
        story.append(Paragraph(safe, body_style))
    doc.build(story)
    return buf.getvalue()


@offer_templates_router.get("/")
async def list_offer_templates(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")
    rows = (
        await db.execute(select(OfferLetterTemplate).order_by(OfferLetterTemplate.name))
    ).scalars().all()
    return [
        {
            "id": str(t.id),
            "name": t.name,
            "body_template": t.body_template,
            "updated_at": t.updated_at.isoformat(),
        }
        for t in rows
    ]


@offer_templates_router.post("/", status_code=status.HTTP_201_CREATED)
async def create_offer_template(
    payload: OfferTemplateIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")
    tpl = OfferLetterTemplate(
        name=payload.name.strip(),
        body_template=payload.body_template,
        created_by=current_user.id,
    )
    db.add(tpl)
    await db.flush()
    await record_audit(
        db,
        user_id=current_user.id,
        action="create",
        entity="offer_letter_template",
        entity_id=tpl.id,
        metadata={"name": tpl.name},
        commit=False,
    )
    await db.commit()
    await db.refresh(tpl)
    return {"id": str(tpl.id), "name": tpl.name, "body_template": tpl.body_template}


@offer_templates_router.put("/{template_id}")
async def update_offer_template(
    template_id: UUID,
    payload: OfferTemplateIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")
    tpl = (
        await db.execute(select(OfferLetterTemplate).where(OfferLetterTemplate.id == template_id))
    ).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
    tpl.name = payload.name.strip()
    tpl.body_template = payload.body_template
    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="offer_letter_template",
        entity_id=tpl.id,
        metadata={"name": tpl.name},
        commit=False,
    )
    await db.commit()
    await db.refresh(tpl)
    return {"id": str(tpl.id), "name": tpl.name, "body_template": tpl.body_template}


@offer_letters_router.post("/{offer_id}/letter/generate", status_code=status.HTTP_201_CREATED)
async def generate_offer_letter(
    offer_id: UUID,
    payload: Optional[GenerateOfferLetterIn] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    """Generate an immutable offer letter snapshot for an Offer (Rule R6; admin/recruiter only)."""
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")

    offer = (await db.execute(select(Offer).where(Offer.id == offer_id))).scalar_one_or_none()
    if not offer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer not found")

    app_row = (
        await db.execute(select(Application).where(Application.id == offer.application_id))
    ).scalar_one_or_none()
    cand = (
        await db.execute(select(Candidate).where(Candidate.id == app_row.candidate_id))
    ).scalar_one_or_none() if app_row else None
    job = (
        await db.execute(select(Job).where(Job.id == app_row.job_id))
    ).scalar_one_or_none() if app_row else None

    template_body = DEFAULT_OFFER_TEMPLATE
    tpl_id: Optional[UUID] = None
    if payload and payload.custom_body:
        template_body = payload.custom_body
    elif payload and payload.template_id:
        tpl = (
            await db.execute(
                select(OfferLetterTemplate).where(OfferLetterTemplate.id == payload.template_id)
            )
        ).scalar_one_or_none()
        if not tpl:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer template not found")
        template_body = tpl.body_template
        tpl_id = tpl.id

    context: Dict[str, Any] = {
        "candidate_name": cand.full_name if cand else "Candidate",
        "job_title": job.title if job else "Role",
        "department": job.department if job else "",
        "location": job.location if job else "",
        "currency": offer.currency,
        "offered_ctc": str(offer.offered_ctc),
        "expected_joining_date": offer.expected_joining_date.isoformat() if offer.expected_joining_date else "TBD",
    }
    rendered = template_body
    for k, v in context.items():
        rendered = rendered.replace(f"{{{{{k}}}}}", str(v))

    letter = OfferLetter(
        offer_id=offer.id,
        template_id=tpl_id,
        rendered_body=rendered,
        snapshot_json=context,
        created_by=current_user.id,
    )
    db.add(letter)
    await db.flush()
    await record_audit(
        db,
        user_id=current_user.id,
        action="generate_offer_letter",
        entity="offer_letter",
        entity_id=letter.id,
        metadata={"offer_id": str(offer.id), "template_id": str(tpl_id) if tpl_id else None},
        commit=False,
    )
    await db.commit()
    await db.refresh(letter)
    return {
        "id": str(letter.id),
        "offer_id": str(letter.offer_id),
        "template_id": str(letter.template_id) if letter.template_id else None,
        "rendered_body": letter.rendered_body,
        "snapshot": letter.snapshot_json,
        "created_at": letter.created_at.isoformat(),
    }


@offer_letters_router.get("/{offer_id}/letters")
async def list_offer_letters(
    offer_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(*WRITE_ROLES)),
):
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")
    rows = (
        await db.execute(
            select(OfferLetter)
            .where(OfferLetter.offer_id == offer_id)
            .order_by(desc(OfferLetter.created_at))
        )
    ).scalars().all()
    return [
        {
            "id": str(l.id),
            "offer_id": str(l.offer_id),
            "template_id": str(l.template_id) if l.template_id else None,
            "rendered_body": l.rendered_body,
            "snapshot": l.snapshot_json,
            "created_at": l.created_at.isoformat(),
        }
        for l in rows
    ]


@offer_letters_router.get("/{offer_id}/letters/{letter_id}/pdf")
async def download_offer_letter_pdf(
    offer_id: UUID,
    letter_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(*WRITE_ROLES)),
):
    """Stream immutable offer letter snapshot as PDF (admin/recruiter only; audited)."""
    if not settings.ENABLE_OFFER_LETTERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letters module is disabled.")
    letter = (
        await db.execute(
            select(OfferLetter).where(OfferLetter.id == letter_id, OfferLetter.offer_id == offer_id)
        )
    ).scalar_one_or_none()
    if not letter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Offer letter not found")

    title = f"Offer Letter — {(letter.snapshot_json or {}).get('job_title', 'Position')}"
    pdf_bytes = _render_offer_pdf(title, letter.rendered_body)

    await record_audit(
        db,
        user_id=current_user.id,
        action="download_offer_letter_pdf",
        entity="offer_letter",
        entity_id=letter.id,
        metadata={"offer_id": str(offer_id)},
    )

    return StreamingResponse(
        BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="offer-letter-{str(letter.id)[:8]}.pdf"'},
    )
