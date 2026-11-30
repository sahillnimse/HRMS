"""Tests for Phase C: Saved Views, Persisted Notifications, Bulk Actions, Talent Pool Rename/Merge, Dashboard Summary."""

import uuid

import pytest
from sqlalchemy import delete

from app.models.backlog import TalentPool, TalentPoolMember
from app.models.productivity import Notification, SavedView


async def _login(client, email: str, password: str) -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_phase_c_saved_views_notifications_bulk_actions_and_pool_merge(
    client, db_session_factory, seeded_users, cleanup_records
):
    rec_h = await _login(client, seeded_users["recruiter"]["email"], seeded_users["recruiter"]["password"])
    viewer_h = await _login(client, seeded_users["viewer"]["email"], seeded_users["viewer"]["password"])

    tag = uuid.uuid4().hex[:6]
    pool_a_id = None
    pool_b_id = None
    view_id = None
    try:
        # 1. Saved Views: recruiter creates shared view, viewer sees it but cannot delete it
        sv = await client.post(
            "/api/v1/saved-views/",
            headers=rec_h,
            json={
                "name": f"Senior Python {tag}",
                "entity": "candidates",
                "is_shared": True,
                "filters": {"skills": ["Python"], "min_years": 3},
            },
        )
        assert sv.status_code == 201, sv.text
        view_id = sv.json()["id"]

        v_list = await client.get("/api/v1/saved-views/", headers=viewer_h)
        assert v_list.status_code == 200
        assert any(v["id"] == view_id for v in v_list.json())

        assert (await client.delete(f"/api/v1/saved-views/{view_id}", headers=viewer_h)).status_code == 403
        assert (await client.delete(f"/api/v1/saved-views/{view_id}", headers=rec_h)).status_code == 204
        view_id = None

        # 2. Candidates + Bulk Action (add_to_pool) + Pool Rename & Merge
        c1 = await client.post(
            "/api/v1/candidates/",
            headers=rec_h,
            json={
                "full_name": f"Bulk One {tag}",
                "email": f"b1-{tag}@example.com",
                "primary_domain": "Software Engineering",
                "profile_summary": "Python developer.",
                "years_experience": 3.0,
                "technical_skills": ["Python"],
                "allow_duplicate": True,
            },
        )
        assert c1.status_code == 201
        c1_id = c1.json()["id"]
        cleanup_records["candidates"].append(uuid.UUID(c1_id))

        pa = await client.post("/api/v1/talent-pools/", headers=rec_h, json={"name": f"Pool A {tag}"})
        pb = await client.post("/api/v1/talent-pools/", headers=rec_h, json={"name": f"Pool B {tag}"})
        assert pa.status_code == 201 and pb.status_code == 201
        pool_a_id = pa.json()["id"]
        pool_b_id = pb.json()["id"]

        # Bulk add candidate to Pool A (viewer blocked)
        assert (
            await client.post(
                "/api/v1/candidates/bulk-action",
                headers=viewer_h,
                json={"action": "add_to_pool", "pool_id": pool_a_id, "candidate_ids": [c1_id]},
            )
        ).status_code == 403

        bulk = await client.post(
            "/api/v1/candidates/bulk-action",
            headers=rec_h,
            json={"action": "add_to_pool", "pool_id": pool_a_id, "candidate_ids": [c1_id]},
        )
        assert bulk.status_code == 200, bulk.text
        assert bulk.json()["succeeded"] == 1

        # Rename Pool A
        ren = await client.patch(
            f"/api/v1/talent-pools/{pool_a_id}",
            headers=rec_h,
            json={"name": f"Pool A Renamed {tag}"},
        )
        assert ren.status_code == 200
        assert ren.json()["name"] == f"Pool A Renamed {tag}"

        # Merge Pool A into Pool B -> Pool A deleted, candidate moved to Pool B, candidate still exists!
        mrg = await client.post(
            f"/api/v1/talent-pools/{pool_a_id}/merge",
            headers=rec_h,
            json={"target_pool_id": pool_b_id},
        )
        assert mrg.status_code == 200, mrg.text
        assert mrg.json()["moved_members"] == 1
        pool_a_id = None

        c1_pools = (await client.get(f"/api/v1/candidates/{c1_id}/talent-pools", headers=viewer_h)).json()
        assert any(p["id"] == pool_b_id for p in c1_pools)

        # 3. Dashboard Bento Summary + Notifications + Mark All Read
        dash = await client.get("/api/v1/analytics/dashboard-summary", headers=viewer_h)
        assert dash.status_code == 200, dash.text
        assert len(dash.json()["candidates_sparkline"]) == 14
        assert "needs_attention" in dash.json()

        gen = await client.post("/api/v1/notifications/generate-reminders", headers=rec_h)
        assert gen.status_code == 200

        n_list = await client.get("/api/v1/notifications/", headers=rec_h)
        assert n_list.status_code == 200
        assert "unread_count" in n_list.json()

        mark_all = await client.post("/api/v1/notifications/read-all", headers=rec_h)
        assert mark_all.status_code == 200
    finally:
        async with db_session_factory() as db:
            if view_id:
                await db.execute(delete(SavedView).where(SavedView.id == uuid.UUID(view_id)))
            for pid in (pool_a_id, pool_b_id):
                if pid:
                    await db.execute(delete(TalentPoolMember).where(TalentPoolMember.pool_id == uuid.UUID(pid)))
                    await db.execute(delete(TalentPool).where(TalentPool.id == uuid.UUID(pid)))
            await db.execute(
                delete(Notification).where(
                    Notification.user_id.in_([seeded_users["recruiter"]["id"], seeded_users["admin"]["id"]])
                )
            )
            await db.commit()
