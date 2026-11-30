"""Tests for Phase B: Settings Registry & Live Reflection, Account, Team RBAC/Guards, Audit CSV, Skills, Templates, Password Reset."""

import uuid
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import delete, select

from app.core.config import settings as env_settings
from app.models.pipeline import AuditLog
from app.models.settings import AppSetting, EmailTemplateVersion, PasswordResetToken
from app.services.app_settings import invalidate_settings_cache


async def _login(client, email: str, password: str) -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_settings_registry_rbac_validation_preview_reflection_and_reset(
    client, db_session_factory, seeded_users, cleanup_records, monkeypatch
):
    monkeypatch.setattr(env_settings, "ENABLE_CANDIDATE_BRIEF", False)
    invalidate_settings_cache()

    admin_h = await _login(client, seeded_users["admin"]["email"], seeded_users["admin"]["password"])
    rec_h = await _login(client, seeded_users["recruiter"]["email"], seeded_users["recruiter"]["password"])
    viewer_h = await _login(client, seeded_users["viewer"]["email"], seeded_users["viewer"]["password"])

    tag = uuid.uuid4().hex[:6]
    try:
        # Anonymous & viewer blocked from /settings/registry
        assert (await client.get("/api/v1/settings/registry")).status_code == 401
        assert (await client.get("/api/v1/settings/registry", headers=viewer_h)).status_code == 403

        # Recruiter can read registry, cannot write
        reg_rec = await client.get("/api/v1/settings/registry", headers=rec_h)
        assert reg_rec.status_code == 200, reg_rec.text
        reg_body = reg_rec.json()
        assert len(reg_body["items"]) >= 15
        assert len(reg_body["integrations"]) >= 5
        # Ensure no secret values leak
        assert env_settings.SECRET_KEY not in reg_rec.text

        rec_put = await client.put(
            "/api/v1/settings/timeline_gap_threshold_months",
            headers=rec_h,
            json={"value": 6},
        )
        assert rec_put.status_code == 403

        # Validation error on out-of-range value
        bad_put = await client.put(
            "/api/v1/settings/timeline_gap_threshold_months",
            headers=admin_h,
            json={"value": 999},
        )
        assert bad_put.status_code == 422

        # Create candidate with a 5-month gap between two full-time roles
        c_resp = await client.post(
            "/api/v1/candidates/",
            headers=rec_h,
            json={
                "full_name": f"Gap Test {tag}",
                "email": f"gap-{tag}@example.com",
                "primary_domain": "Software Engineering",
                "profile_summary": "Backend engineer with Python and PostgreSQL.",
                "years_experience": 2.5,
                "technical_skills": ["Python", "PostgreSQL"],
                "work_experience": [
                    {
                        "company": "Alpha Corp",
                        "job_title": "Software Engineer",
                        "employment_type": "full_time",
                        "start_date": "2022-01",
                        "end_date": "2022-12",
                        "bullets": ["Built Python and PostgreSQL APIs."],
                    },
                    {
                        "company": "Beta Corp",
                        "job_title": "Software Engineer",
                        "employment_type": "full_time",
                        "start_date": "2023-06",
                        "end_date": "2024-12",
                        "bullets": ["Scaled Python services."],
                    },
                ],
                "allow_duplicate": True,
            },
        )
        assert c_resp.status_code == 201, c_resp.text
        cand_id = c_resp.json()["id"]
        cleanup_records["candidates"].append(uuid.UUID(cand_id))

        # With default gap threshold (3 months), 5-month gap IS flagged on timeline & brief
        tl1 = await client.get(f"/api/v1/candidates/{cand_id}/timeline", headers=rec_h)
        assert tl1.status_code == 200
        assert len(tl1.json()["gaps"]) == 1

        br1 = await client.get(f"/api/v1/candidates/{cand_id}/brief", headers=rec_h)
        assert br1.status_code == 200
        hash1 = br1.json()["source_hash"]
        assert any(v["code"] == "employment_gap" for v in br1.json()["verify_items"])

        # Preview raising gap threshold to 8 months
        prev = await client.post(
            "/api/v1/settings/timeline_gap_threshold_months/preview",
            headers=admin_h,
            json={"value": 8},
        )
        assert prev.status_code == 200, prev.text
        assert prev.json()["affected_count"] >= 1

        # Save gap threshold = 8 months -> reflection: gap disappears & brief source_hash invalidates!
        put_ok = await client.put(
            "/api/v1/settings/timeline_gap_threshold_months",
            headers=admin_h,
            json={"value": 8},
        )
        assert put_ok.status_code == 200
        assert put_ok.json()["value"] == 8

        tl2 = await client.get(f"/api/v1/candidates/{cand_id}/timeline", headers=rec_h)
        assert tl2.status_code == 200
        assert len(tl2.json()["gaps"]) == 0

        br2 = await client.get(f"/api/v1/candidates/{cand_id}/brief", headers=rec_h)
        assert br2.status_code == 200
        assert br2.json()["source_hash"] != hash1
        assert br2.json()["cached"] is False
        assert not any(v["code"] == "employment_gap" for v in br2.json()["verify_items"])

        # Consent notice text update automatically bumps consent_notice_version
        c_put = await client.put(
            "/api/v1/settings/consent_notice_text",
            headers=admin_h,
            json={"value": f"Updated DPDP consent text v2 {tag}"},
        )
        assert c_put.status_code == 200
        reg_after = await client.get("/api/v1/settings/registry", headers=admin_h)
        ver_item = next(i for i in reg_after.json()["items"] if i["key"] == "consent_notice_version")
        assert int(ver_item["value"]) >= 2

        # Reset returns default value
        reset_res = await client.post(
            "/api/v1/settings/timeline_gap_threshold_months/reset",
            headers=admin_h,
        )
        assert reset_res.status_code == 200
        assert reset_res.json()["value"] == env_settings.TIMELINE_GAP_THRESHOLD_MONTHS
        assert reset_res.json()["is_overridden"] is False

        # Integration health check & test email
        health = await client.get("/api/v1/settings/integrations/health", headers=admin_h)
        assert health.status_code == 200
        assert any(i["key"] == "database" and i["status"] == "healthy" for i in health.json())

        with patch("app.api.v1.endpoints.settings.email_sender.send_email", new_callable=AsyncMock) as m_mail:
            m_mail.return_value = (True, None)
            t_mail = await client.post("/api/v1/settings/integrations/test-email", headers=admin_h)
            assert t_mail.status_code == 200
            assert t_mail.json()["sent"] is True
    finally:
        async with db_session_factory() as db:
            await db.execute(
                delete(AppSetting).where(
                    AppSetting.key.in_(
                        [
                            "timeline_gap_threshold_months",
                            "consent_notice_text",
                            "consent_notice_version",
                        ]
                    )
                )
            )
            await db.execute(delete(AuditLog).where(AuditLog.entity.in_(["app_setting", "integration"])))
            await db.commit()
        invalidate_settings_cache()


@pytest.mark.asyncio
async def test_account_team_guards_token_revocation_and_password_reset(
    client, db_session_factory, seeded_users
):
    admin_h = await _login(client, seeded_users["admin"]["email"], seeded_users["admin"]["password"])
    rec_email = seeded_users["recruiter"]["email"]
    rec_pass = seeded_users["recruiter"]["password"]

    # Recruiter logs in (cookie + bearer)
    login_rec = await client.post("/api/v1/auth/login", json={"email": rec_email, "password": rec_pass})
    assert login_rec.status_code == 200
    assert login_rec.json()["user"]["last_login_at"] is not None
    rec_h = {"Authorization": f"Bearer {login_rec.json()['access_token']}"}
    rec_cookie = login_rec.cookies.get(env_settings.REFRESH_COOKIE_NAME)
    assert rec_cookie

    # B2: self update name & active sessions list
    upd = await client.patch("/api/v1/auth/me", headers=rec_h, json={"full_name": "Updated Recruiter"})
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Updated Recruiter"

    sess = await client.get("/api/v1/auth/me/sessions", headers=rec_h)
    assert sess.status_code == 200
    assert len(sess.json()) >= 1

    # B3: Admin cannot self-demote or self-deactivate
    self_demote = await client.patch(
        f"/api/v1/auth/users/{seeded_users['admin']['id']}",
        headers=admin_h,
        json={"role": "recruiter"},
    )
    assert self_demote.status_code == 400

    # Admin changes recruiter's role -> refresh tokens MUST be revoked (R7)
    role_chg = await client.patch(
        f"/api/v1/auth/users/{seeded_users['recruiter']['id']}",
        headers=admin_h,
        json={"role": "viewer"},
    )
    assert role_chg.status_code == 200
    assert role_chg.json()["tokens_revoked"] is True

    # Old refresh cookie is now rejected
    client.cookies.set(env_settings.REFRESH_COOKIE_NAME, rec_cookie)
    ref_try = await client.post("/api/v1/auth/refresh")
    assert ref_try.status_code == 401
    client.cookies.clear()

    # B6: Forgot password returns identical message for unknown vs known email
    with patch("app.api.v1.endpoints.auth.email_sender.send_email", new_callable=AsyncMock) as m_send:
        m_send.return_value = (True, None)
        f_unknown = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "nobody-here-999@example.com"},
        )
        f_known = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": rec_email},
        )
        assert f_unknown.status_code == 200
        assert f_known.status_code == 200
        assert f_unknown.json() == f_known.json()
        assert m_send.await_count == 1

        # Extract token from emailed URL and consume it via /reset-password
        sent_body = m_send.call_args.kwargs["body"]
        raw_token = sent_body.split("reset_token=")[1].splitlines()[0].strip()

    rst = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "BrandNewPassword99!"},
    )
    assert rst.status_code == 200

    # Reusing the same token fails (single-use)
    rst_again = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherPassword99!"},
    )
    assert rst_again.status_code == 400

    # New password works for login
    new_login = await client.post(
        "/api/v1/auth/login",
        json={"email": rec_email, "password": "BrandNewPassword99!"},
    )
    assert new_login.status_code == 200

    # Cleanup tokens
    async with db_session_factory() as db:
        await db.execute(
            delete(PasswordResetToken).where(
                PasswordResetToken.user_id == seeded_users["recruiter"]["id"]
            )
        )
        await db.commit()


@pytest.mark.asyncio
async def test_audit_paginated_csv_and_skills_templates_endpoints(
    client, db_session_factory, seeded_users
):
    admin_h = await _login(client, seeded_users["admin"]["email"], seeded_users["admin"]["password"])
    rec_h = await _login(client, seeded_users["recruiter"]["email"], seeded_users["recruiter"]["password"])

    # B4: Audit paginated + CSV export (admin only, export itself audited)
    assert (await client.get("/api/v1/audit-logs/paginated", headers=rec_h)).status_code == 403
    pag = await client.get("/api/v1/audit-logs/paginated", headers=admin_h, params={"page": 1, "page_size": 10})
    assert pag.status_code == 200
    assert "items" in pag.json() and "total" in pag.json()

    csv_res = await client.get("/api/v1/audit-logs/export/csv", headers=admin_h)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "timestamp,actor,action,entity" in csv_res.text

    # B1: Skills CSV import + preview + delete + unmapped endpoint
    tag = uuid.uuid4().hex[:6]
    imp = await client.post(
        "/api/v1/skills/normalizations/import-csv",
        headers=admin_h,
        json={"csv_text": f"alias,canonical_name\npy_test_{tag},TestLang_{tag}\n"},
    )
    assert imp.status_code == 200
    assert imp.json()["imported"] == 1

    unmapped = await client.get("/api/v1/settings/skills/unmapped", headers=rec_h)
    assert unmapped.status_code == 200

    norms = (await client.get("/api/v1/skills/normalizations", headers=admin_h)).json()
    created_norm = next(n for n in norms if n["canonical_name"] == f"TestLang_{tag}")
    assert f"py_test_{tag}" in created_norm["aliases"]
    del_n = await client.delete(f"/api/v1/skills/normalizations/{created_norm['id']}", headers=admin_h)
    assert del_n.status_code == 204

    # B1: Email template version history + restore
    tpl_create = await client.post(
        "/api/v1/email-templates/",
        headers=admin_h,
        json={
            "key": f"test_tpl_{tag}",
            "subject": "Original Subject",
            "body": "Original Body",
        },
    )
    assert tpl_create.status_code == 201
    tpl_id = tpl_create.json()["id"]
    try:
        tpl_upd = await client.put(
            f"/api/v1/email-templates/{tpl_id}",
            headers=admin_h,
            json={"subject": "Updated Subject", "body": "Updated Body"},
        )
        assert tpl_upd.status_code == 200

        vers = await client.get(f"/api/v1/email-templates/{tpl_id}/versions", headers=admin_h)
        assert vers.status_code == 200
        ver_list = vers.json()
        assert len(ver_list) >= 2
        orig_ver = min(ver_list, key=lambda v: v["version"])

        restored = await client.post(
            f"/api/v1/email-templates/{tpl_id}/restore/{orig_ver['id']}",
            headers=admin_h,
        )
        assert restored.status_code == 200
        assert restored.json()["subject"] == "Original Subject"
    finally:
        await client.delete(f"/api/v1/email-templates/{tpl_id}", headers=admin_h)
        async with db_session_factory() as db:
            await db.execute(delete(EmailTemplateVersion).where(EmailTemplateVersion.template_id == uuid.UUID(tpl_id)))
            await db.commit()
