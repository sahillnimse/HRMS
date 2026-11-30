"""Phase D growth modules: public careers flag, referrals, requisitions, JD drafts, offer letters, TOTP 2FA.

Revision ID: 0014_phase_d_growth
Revises: 0013_phase_c_views_notifs
Create Date: 2026-11-30
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0014_phase_d_growth"
down_revision: Union[str, None] = "0013_phase_c_views_notifs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _col_exists(inspector: sa.Inspector, table: str, column: str) -> bool:
    return any(c["name"] == column for c in inspector.get_columns(table))


def _table_exists(inspector: sa.Inspector, table: str) -> bool:
    return table in inspector.get_table_names()


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    if not _col_exists(insp, "jobs", "is_public"):
        op.add_column(
            "jobs",
            sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        )
        op.create_index("ix_jobs_is_public", "jobs", ["is_public"])

    if not _col_exists(insp, "candidates", "referrer_name"):
        op.add_column("candidates", sa.Column("referrer_name", sa.String(length=160), nullable=True))
        op.create_index("ix_candidates_referrer_name", "candidates", ["referrer_name"])

    if not _col_exists(insp, "candidates", "consent_notice_version"):
        op.add_column("candidates", sa.Column("consent_notice_version", sa.Integer(), nullable=True))

    if not _col_exists(insp, "users", "totp_secret"):
        op.add_column("users", sa.Column("totp_secret", sa.String(length=64), nullable=True))
    if not _col_exists(insp, "users", "totp_enabled"):
        op.add_column(
            "users",
            sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        )
    if not _col_exists(insp, "users", "totp_recovery_hashes"):
        op.add_column(
            "users",
            sa.Column(
                "totp_recovery_hashes",
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=False,
                server_default=sa.text("'[]'::jsonb"),
            ),
        )

    if not _table_exists(insp, "requisitions"):
        op.create_table(
            "requisitions",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("department", sa.String(length=120), nullable=False, server_default=""),
            sa.Column("location", sa.String(length=255), nullable=False, server_default=""),
            sa.Column("headcount", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("justification", sa.Text(), nullable=False, server_default=""),
            sa.Column("budget_range", sa.String(length=120), nullable=False, server_default=""),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("review_note", sa.Text(), nullable=True),
            sa.Column(
                "requested_by",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "reviewed_by",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "created_job_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("jobs.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_requisitions_title", "requisitions", ["title"])
        op.create_index("ix_requisitions_status", "requisitions", ["status"])
        op.create_index("ix_requisitions_requested_by", "requisitions", ["requested_by"])

    if not _table_exists(insp, "jd_drafts"):
        op.create_table(
            "jd_drafts",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "job_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("jobs.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("draft_text", sa.Text(), nullable=False),
            sa.Column(
                "inclusive_flags",
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=False,
                server_default=sa.text("'[]'::jsonb"),
            ),
            sa.Column(
                "created_by",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_jd_drafts_job_id", "jd_drafts", ["job_id"])
        op.create_index("ix_jd_drafts_created_by", "jd_drafts", ["created_by"])

    if not _table_exists(insp, "offer_letter_templates"):
        op.create_table(
            "offer_letter_templates",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("name", sa.String(length=160), nullable=False, unique=True),
            sa.Column("body_template", sa.Text(), nullable=False),
            sa.Column(
                "created_by",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_offer_letter_templates_name", "offer_letter_templates", ["name"])

    if not _table_exists(insp, "offer_letters"):
        op.create_table(
            "offer_letters",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                "offer_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("offers.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "template_id",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("offer_letter_templates.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("rendered_body", sa.Text(), nullable=False),
            sa.Column(
                "snapshot_json",
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=False,
                server_default=sa.text("'{}'::jsonb"),
            ),
            sa.Column(
                "created_by",
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_offer_letters_offer_id", "offer_letters", ["offer_id"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    for tbl in ("offer_letters", "offer_letter_templates", "jd_drafts", "requisitions"):
        if _table_exists(insp, tbl):
            op.drop_table(tbl)

    for col in ("totp_recovery_hashes", "totp_enabled", "totp_secret"):
        if _col_exists(insp, "users", col):
            op.drop_column("users", col)

    if _col_exists(insp, "candidates", "consent_notice_version"):
        op.drop_column("candidates", "consent_notice_version")
    if _col_exists(insp, "candidates", "referrer_name"):
        op.drop_index("ix_candidates_referrer_name", table_name="candidates")
        op.drop_column("candidates", "referrer_name")

    if _col_exists(insp, "jobs", "is_public"):
        op.drop_index("ix_jobs_is_public", table_name="jobs")
        op.drop_column("jobs", "is_public")
