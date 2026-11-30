"""Phase D Growth models: Requisitions, JD Drafts, Offer Letter Templates, and immutable Offer Letters."""

from uuid import UUID as PyUUID

from sqlalchemy import ForeignKey, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Requisition(Base):
    """Hiring requisition submitted by a recruiter and approved/rejected by an admin."""

    __tablename__ = "requisitions"

    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    department: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    location: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    headcount: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    justification: Mapped[str] = mapped_column(Text, nullable=False, default="")
    budget_range: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="pending",
        server_default="pending",
        index=True,
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    requested_by: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    reviewed_by: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_job_id: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="SET NULL"),
        nullable=True,
    )

    requester: Mapped["User | None"] = relationship("User", foreign_keys=[requested_by])
    reviewer: Mapped["User | None"] = relationship("User", foreign_keys=[reviewed_by])


class JDDraft(Base):
    """Saved JD writer / improver drafts (last 5 kept per user)."""

    __tablename__ = "jd_drafts"

    job_id: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    draft_text: Mapped[str] = mapped_column(Text, nullable=False)
    inclusive_flags: Mapped[list[dict]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )
    created_by: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )


class OfferLetterTemplate(Base):
    """Reusable offer letter template with placeholder tokens."""

    __tablename__ = "offer_letter_templates"

    name: Mapped[str] = mapped_column(String(160), nullable=False, unique=True, index=True)
    body_template: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class OfferLetter(Base):
    """Immutable generated offer letter snapshot linked to an Offer (Rule R6)."""

    __tablename__ = "offer_letters"

    offer_id: Mapped[PyUUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("offers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    template_id: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("offer_letter_templates.id", ondelete="SET NULL"),
        nullable=True,
    )
    rendered_body: Mapped[str] = mapped_column(Text, nullable=False)
    snapshot_json: Mapped[dict] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_by: Mapped[PyUUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


from app.models.user import User  # noqa: E402, F401
