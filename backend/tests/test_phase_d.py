"""Phase D tests:
- D1: Public Careers (flag gating, honeypot, magic-byte check, public apply, no internal data leak)
- D2: JD Writer & Inclusive-Language Checker (flags, draft cap of 5)
- D3: Requisitions approval -> auto-created draft Job + RBAC (recruiter cannot approve)
- D4: Referral tracking (referrer_name)
- D5: Offer Letter Templates & immutable PDF snapshots (viewer 403, template edit doesn't rewrite past letter)
- D7: TOTP 2FA (setup -> verify-enable -> login 2FA_REQUIRED -> TOTP code -> recovery code -> admin reset)
"""

from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password
from app.models.candidate import Candidate, ResumeFile
from app.models.growth import JDDraft, OfferLetter, OfferLetterTemplate, Requisition
from app.models.pipeline import Application, Job, JobStatus
from app.models.user import User, UserRole
from app.models.workflow import Offer
from app.services.totp import totp_code


async def _make_user(db: AsyncSession, role: UserRole) -> tuple[User, str]:
    email = f"phase_d_{role.value}_{uuid4().hex[:8]}@example.com"
    pwd = "PhaseDPassword123!"
    u = User(
        email=email,
        full_name=f"Phase D {role.value.title()}",
        password_hash=hash_password(pwd),
        role=role,
        is_active=True,
    )
    db.add(u)
    await db.commit()
    await db.refresh(u)
    return u, pwd


async def _login(client: AsyncClient, email: str, password: str, totp: str | None = None) -> dict:
    body = {"email": email, "password": password}
    if totp:
        body["totp_code"] = totp
    r = await client.post("/api/v1/auth/login", json=body)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_phase_d_growth_modules(client: AsyncClient, db_session_factory, monkeypatch):
    # Ensure all Phase D flags are enabled for this test
    monkeypatch.setattr(settings, "ENABLE_PUBLIC_CAREERS", True)
    monkeypatch.setattr(settings, "ENABLE_JD_WRITER", True)
    monkeypatch.setattr(settings, "ENABLE_REQUISITIONS", True)
    monkeypatch.setattr(settings, "ENABLE_OFFER_LETTERS", True)
    monkeypatch.setattr(settings, "ENABLE_TOTP_2FA", True)

    async with db_session_factory() as db_session:
        admin, admin_pwd = await _make_user(db_session, UserRole.admin)
        rec, rec_pwd = await _make_user(db_session, UserRole.recruiter)
        viewer, viewer_pwd = await _make_user(db_session, UserRole.viewer)

    created_job_ids = []
    created_cand_ids = []
    created_req_ids = []
    created_tpl_ids = []
    created_rf_ids = []

    try:
        admin_h = await _login(client, admin.email, admin_pwd)
        rec_h = await _login(client, rec.email, rec_pwd)
        viewer_h = await _login(client, viewer.email, viewer_pwd)

        # --- D1: Public Careers ---
        r_pub = await client.post(
            "/api/v1/jobs/",
            headers=admin_h,
            json={
                "title": "Public Platform Engineer",
                "department": "Engineering",
                "location": "Bengaluru",
                "status": "open",
                "is_public": True,
                "required_skills": ["Python", "PostgreSQL"],
            },
        )
        assert r_pub.status_code == 201, r_pub.text
        pub_job_id = r_pub.json()["id"]
        created_job_ids.append(pub_job_id)

        r_priv = await client.post(
            "/api/v1/jobs/",
            headers=admin_h,
            json={
                "title": "Internal Stealth Role",
                "department": "Exec",
                "location": "Remote",
                "status": "open",
                "is_public": False,
            },
        )
        assert r_priv.status_code == 201
        priv_job_id = r_priv.json()["id"]
        created_job_ids.append(priv_job_id)

        r_list = await client.get("/api/v1/public/careers/jobs")
        assert r_list.status_code == 200
        jobs_data = r_list.json()["jobs"]
        pub_ids = {j["id"] for j in jobs_data}
        assert pub_job_id in pub_ids
        assert priv_job_id not in pub_ids
        # Verify no internal metadata leaks
        sample = next(j for j in jobs_data if j["id"] == pub_job_id)
        assert "created_by" not in sample
        assert "application_count" not in sample

        # Honeypot rejected
        r_bot = await client.post(
            f"/api/v1/public/careers/jobs/{pub_job_id}/apply",
            data={
                "full_name": "Bot User",
                "email": "bot@example.com",
                "consent_accepted": "true",
                "website": "http://spam.example.com",
            },
            files={"file": ("cv.pdf", b"%PDF-1.4 fake pdf content", "application/pdf")},
        )
        assert r_bot.status_code == 400

        # Invalid magic bytes rejected
        r_bad_file = await client.post(
            f"/api/v1/public/careers/jobs/{pub_job_id}/apply",
            data={
                "full_name": "Bad File",
                "email": "bad@example.com",
                "consent_accepted": "true",
            },
            files={"file": ("cv.pdf", b"NOT_A_PDF_HEADER", "application/pdf")},
        )
        assert r_bad_file.status_code == 400

        # Valid public application with referrer_name (D4)
        app_email = f"careers_{uuid4().hex[:8]}@example.com"
        r_apply = await client.post(
            f"/api/v1/public/careers/jobs/{pub_job_id}/apply",
            data={
                "full_name": "Priya Applicant",
                "email": app_email,
                "phone": "+91 9876543210",
                "referrer_name": "Ananya Sharma",
                "consent_accepted": "true",
            },
            files={"file": ("priya.pdf", b"%PDF-1.4\n%Valid header\n", "application/pdf")},
        )
        assert r_apply.status_code == 201, r_apply.text
        async with db_session_factory() as db_session:
            cand_row = (
                await db_session.execute(select(Candidate).where(Candidate.email == app_email))
            ).scalar_one()
            cand_id = cand_row.id
            created_cand_ids.append(cand_id)
            if cand_row.resume_file_id:
                created_rf_ids.append(cand_row.resume_file_id)
            assert cand_row.source == "referral"
            assert cand_row.referrer_name == "Ananya Sharma"
            assert cand_row.consent_given_at is not None

        # --- D2: JD Writer & Inclusive-Language Checker ---
        r_inc = await client.post(
            "/api/v1/jd-writer/check-inclusive",
            headers=rec_h,
            json={"text": "We want a rockstar ninja who is a digital native and fits cultural fit."},
        )
        assert r_inc.status_code == 200
        flagged_terms = {f["term"].lower() for f in r_inc.json()["flags"]}
        assert "rockstar" in flagged_terms
        assert "ninja" in flagged_terms
        assert "digital native" in flagged_terms

        for i in range(6):
            r_gen = await client.post(
                "/api/v1/jd-writer/generate",
                headers=rec_h,
                json={
                    "title": f"Backend Engineer {i}",
                    "department": "Engineering",
                    "required_skills": ["Python"],
                    "existing_text": "Seeking a rockstar engineer.",
                    "mode": "improve",
                },
            )
            assert r_gen.status_code == 200, r_gen.text
            assert "rockstar" not in r_gen.json()["draft_text"].lower()

        r_drafts = await client.get("/api/v1/jd-writer/drafts", headers=rec_h)
        assert r_drafts.status_code == 200
        assert len(r_drafts.json()) == 5  # Capped at last 5 per user

        # --- D3: Requisitions workflow ---
        r_req = await client.post(
            "/api/v1/requisitions/",
            headers=rec_h,
            json={
                "title": "Senior Data Engineer",
                "department": "Data",
                "location": "Hyderabad",
                "headcount": 2,
                "justification": "Scaling warehouse pipelines",
            },
        )
        assert r_req.status_code == 201, r_req.text
        req_id = r_req.json()["id"]
        created_req_ids.append(req_id)

        # Recruiter cannot approve
        r_forbid = await client.post(
            f"/api/v1/requisitions/{req_id}/decision",
            headers=rec_h,
            json={"decision": "approved", "review_note": "Self approve"},
        )
        assert r_forbid.status_code == 403

        # Admin approves -> auto-creates draft Job
        r_appr = await client.post(
            f"/api/v1/requisitions/{req_id}/decision",
            headers=admin_h,
            json={"decision": "approved", "review_note": "Budget signed off"},
        )
        assert r_appr.status_code == 200, r_appr.text
        assert r_appr.json()["status"] == "approved"
        auto_job_id = r_appr.json()["created_job_id"]
        assert auto_job_id is not None
        created_job_ids.append(auto_job_id)

        # --- D5: Offer Letter Templates & Immutable PDF ---
        async with db_session_factory() as db_session:
            app_row = (
                await db_session.execute(
                    select(Application).where(Application.candidate_id == cand_id)
                )
            ).scalar_one()
            app_id = app_row.id
        r_offer = await client.post(
            f"/api/v1/applications/{app_id}/offers",
            headers=rec_h,
            json={"offered_ctc": 2800000, "currency": "INR", "status": "draft"},
        )
        assert r_offer.status_code == 201, r_offer.text
        offer_id = r_offer.json()["id"]

        tpl_name = f"Standard Offer {uuid4().hex[:6]}"
        r_tpl = await client.post(
            "/api/v1/offer-templates/",
            headers=admin_h,
            json={
                "name": tpl_name,
                "body_template": "Hello {{candidate_name}}, welcome to {{job_title}} at {{currency}} {{offered_ctc}}.",
            },
        )
        assert r_tpl.status_code == 201, r_tpl.text
        tpl_id = r_tpl.json()["id"]
        created_tpl_ids.append(tpl_id)

        r_let = await client.post(
            f"/api/v1/offers/{offer_id}/letter/generate",
            headers=rec_h,
            json={"template_id": tpl_id},
        )
        assert r_let.status_code == 201, r_let.text
        letter_id = r_let.json()["id"]
        original_body = r_let.json()["rendered_body"]
        assert "Priya Applicant" in original_body
        assert "2800000" in original_body

        # Edit template -> existing generated letter MUST remain immutable (Rule R6)
        r_tpl_upd = await client.put(
            f"/api/v1/offer-templates/{tpl_id}",
            headers=admin_h,
            json={"name": tpl_name, "body_template": "COMPLETELY CHANGED TEMPLATE {{candidate_name}}"},
        )
        assert r_tpl_upd.status_code == 200
        r_lets = await client.get(f"/api/v1/offers/{offer_id}/letters", headers=rec_h)
        assert r_lets.status_code == 200
        assert r_lets.json()[0]["rendered_body"] == original_body

        # Viewer gets 403 on offer PDF (CTC protected)
        r_v_pdf = await client.get(
            f"/api/v1/offers/{offer_id}/letters/{letter_id}/pdf",
            headers=viewer_h,
        )
        assert r_v_pdf.status_code == 403

        # Recruiter downloads valid PDF
        r_pdf = await client.get(
            f"/api/v1/offers/{offer_id}/letters/{letter_id}/pdf",
            headers=rec_h,
        )
        assert r_pdf.status_code == 200
        assert r_pdf.content.startswith(b"%PDF")

        # --- D7: TOTP 2FA ---
        r_setup = await client.post("/api/v1/auth/2fa/setup", headers=rec_h)
        assert r_setup.status_code == 200, r_setup.text
        secret = r_setup.json()["secret"]
        recovery_codes = r_setup.json()["recovery_codes"]
        assert len(recovery_codes) == 8
        assert r_setup.json()["otpauth_uri"].startswith("otpauth://totp/")

        valid_code = totp_code(secret)
        r_en = await client.post(
            "/api/v1/auth/2fa/verify-enable",
            headers=rec_h,
            json={"code": valid_code},
        )
        assert r_en.status_code == 200
        assert r_en.json()["totp_enabled"] is True

        # Login without code -> 403 2FA_REQUIRED
        r_need = await client.post("/api/v1/auth/login", json={"email": rec.email, "password": rec_pwd})
        assert r_need.status_code == 403
        assert r_need.json()["detail"] == "2FA_REQUIRED"

        # Login with TOTP code -> 200
        await _login(client, rec.email, rec_pwd, totp=totp_code(secret))

        # Login with single-use recovery code -> 200, reusing same recovery code -> 401
        await _login(client, rec.email, rec_pwd, totp=recovery_codes[0])
        r_reuse = await client.post(
            "/api/v1/auth/login",
            json={"email": rec.email, "password": rec_pwd, "totp_code": recovery_codes[0]},
        )
        assert r_reuse.status_code == 401

        # Admin resets 2FA -> login without code succeeds again
        r_rst = await client.post(f"/api/v1/auth/users/{rec.id}/reset-2fa", headers=admin_h)
        assert r_rst.status_code == 200
        await _login(client, rec.email, rec_pwd)

    finally:
        # Clean up test records
        async with db_session_factory() as db_session:
            for tid in created_tpl_ids:
                obj = await db_session.get(OfferLetterTemplate, tid)
                if obj:
                    await db_session.delete(obj)
            for rid in created_req_ids:
                obj = await db_session.get(Requisition, rid)
                if obj:
                    await db_session.delete(obj)
            for cid in created_cand_ids:
                obj = await db_session.get(Candidate, cid)
                if obj:
                    await db_session.delete(obj)
            for rfid in created_rf_ids:
                obj = await db_session.get(ResumeFile, rfid)
                if obj:
                    await db_session.delete(obj)
            for jid in created_job_ids:
                obj = await db_session.get(Job, jid)
                if obj:
                    await db_session.delete(obj)
            drafts = (
                await db_session.execute(select(JDDraft).where(JDDraft.created_by == rec.id))
            ).scalars().all()
            for d in drafts:
                await db_session.delete(d)
            for u in (admin, rec, viewer):
                fresh = await db_session.get(User, u.id)
                if fresh:
                    await db_session.delete(fresh)
            await db_session.commit()
