"""Phase C: saved_views and notifications tables.

Revision ID: 0013_phase_c_views_notifs
Revises: 0012_phase_b_settings_auth
Create Date: 2026-11-30 13:25:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0013_phase_c_views_notifs"
down_revision: Union[str, None] = "0012_phase_b_settings_auth"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    existing = set(insp.get_table_names())

    if "saved_views" not in existing:
        op.create_table(
            "saved_views",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("entity", sa.String(length=32), nullable=False, server_default="candidates"),
            sa.Column("is_shared", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column(
                "filters",
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=False,
                server_default=sa.text("'{}'::jsonb"),
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_saved_views_user_id", "saved_views", ["user_id"])
        op.create_index("ix_saved_views_entity", "saved_views", ["entity"])

    if "notifications" not in existing:
        op.create_table(
            "notifications",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("type", sa.String(length=64), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("body", sa.Text(), nullable=False, server_default=""),
            sa.Column("link", sa.String(length=255), nullable=True),
            sa.Column("dedup_key", sa.String(length=160), nullable=True),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
        op.create_index("ix_notifications_read_at", "notifications", ["read_at"])
        op.create_index(
            "uq_notifications_user_dedup",
            "notifications",
            ["user_id", "dedup_key"],
            unique=True,
            postgresql_where=sa.text("dedup_key IS NOT NULL"),
        )


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    existing = set(insp.get_table_names())
    if "notifications" in existing:
        op.drop_table("notifications")
    if "saved_views" in existing:
        op.drop_table("saved_views")
