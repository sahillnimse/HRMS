"""Tests for Phase A backend additions: users.preferences persistence, validation, RBAC, and audit."""

import pytest
from sqlalchemy import select

from app.models.pipeline import AuditLog


async def _login(client, email: str, password: str) -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_user_preferences_update_persists_validates_and_audits(
    client, db_session_factory, seeded_users
):
    # Anonymous user rejected
    anon = await client.patch("/api/v1/auth/me/preferences", json={"theme": "dark"})
    assert anon.status_code == 401

    # Viewer can update their own UI preferences
    viewer_headers = await _login(
        client, seeded_users["viewer"]["email"], seeded_users["viewer"]["password"]
    )
    res = await client.patch(
        "/api/v1/auth/me/preferences",
        headers=viewer_headers,
        json={"theme": "dark", "density": "compact"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["preferences"]["theme"] == "dark"
    assert body["preferences"]["density"] == "compact"

    # Partial update preserves existing preference keys
    res2 = await client.patch(
        "/api/v1/auth/me/preferences",
        headers=viewer_headers,
        json={"theme": "system"},
    )
    assert res2.status_code == 200
    assert res2.json()["preferences"]["theme"] == "system"
    assert res2.json()["preferences"]["density"] == "compact"

    # Reflected on GET /auth/me
    me = await client.get("/api/v1/auth/me", headers=viewer_headers)
    assert me.status_code == 200
    assert me.json()["preferences"]["theme"] == "system"
    assert me.json()["preferences"]["density"] == "compact"

    # Invalid enum rejected with 422
    bad = await client.patch(
        "/api/v1/auth/me/preferences",
        headers=viewer_headers,
        json={"theme": "neon-purple"},
    )
    assert bad.status_code == 422

    # Audit log recorded
    async with db_session_factory() as db:
        logs = (
            await db.execute(
                select(AuditLog).where(
                    AuditLog.entity == "user_preferences",
                    AuditLog.entity_id == str(seeded_users["viewer"]["id"]),
                )
            )
        ).scalars().all()
        assert len(logs) >= 1
