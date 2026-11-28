"""Phase A: add users.preferences JSONB column for per-user theme, density, and notification settings.

Revision ID: 0011_user_preferences
Revises: 0010_backlog_pools_dpdp
Create Date: 2026-11-28 17:20:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0011_user_preferences"
down_revision: Union[str, None] = "0010_backlog_pools_dpdp"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    columns = {col["name"] for col in insp.get_columns("users")}
    if "preferences" not in columns:
        op.add_column(
            "users",
            sa.Column(
                "preferences",
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=False,
                server_default=sa.text("'{}'::jsonb"),
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    columns = {col["name"] for col in insp.get_columns("users")}
    if "preferences" in columns:
        op.drop_column("users", "preferences")
