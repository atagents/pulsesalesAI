from __future__ import annotations
import uuid
from datetime import datetime
from sqlalchemy import String, Text, DateTime, ForeignKey, JSON, Integer, Boolean, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def uuid_pk():
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class User(Base):
    """A dashboard login. The bootstrap admin still comes from env
    (ADMIN_PASSWORD) as a break-glass account; these are the named users an
    admin creates from Settings -> Users (demo accounts for prospects, extra
    admins). `permissions` is a list of capability keys (see routers/users.py
    ALL_PERMISSIONS); for role="admin" it's ignored (admins get everything)."""
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="demo")  # admin | demo
    permissions: Mapped[list] = mapped_column(JSON, default=list)
    disabled: Mapped[bool] = mapped_column(Boolean, default=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Lead(Base):
    __tablename__ = "leads"

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(200))
    company: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    workflow_state: Mapped[str] = mapped_column(String(40), default="new")
    # Per-lead voice tier override. NULL = inherit account default. Values:
    # "free" | "budget" | "balanced" | "premium" | "flagship". See
    # docs/VOICE_PROVIDER_LANDSCAPE.md for the cost/quality matrix.
    voice_tier: Mapped[str | None] = mapped_column(String(20), nullable=True)
    extra: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    calls: Mapped[list["Call"]] = relationship(back_populates="lead", cascade="all, delete-orphan")
    state_events: Mapped[list["LeadStateEvent"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan"
    )


class Call(Base):
    __tablename__ = "calls"

    id: Mapped[uuid.UUID] = uuid_pk()
    lead_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(40))
    provider_call_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="queued")
    # queued | dialing | in_progress | completed | failed | no_answer
    outcome: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # qualified | not_interested | callback | voicemail | error
    transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Voice-quality + usage metrics (best-effort, captured by the LiveKit worker).
    # NULL on browser Studio calls / pre-metrics calls. No audio is recorded.
    ttfa_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)          # time to first audio
    avg_response_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)  # mean per-turn first-audio latency
    turn_count: Mapped[int | None] = mapped_column(Integer, nullable=True)       # agent audio responses
    metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)            # usage blob (tokens, tts chars, stt audio)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    lead: Mapped["Lead"] = relationship(back_populates="calls")


class LeadStateEvent(Base):
    """Append-only audit log of a lead's workflow_state transitions.

    One row per ACTUAL state change, written at every transition site (call
    start, AI-outcome webhook, manual advance/edit, agent book_demo). This is the
    real per-lead state history the dashboard renders, and the substrate the Call
    Coach loop learns from. SQLAlchemy auto-creates the table on boot.
    """
    __tablename__ = "lead_state_events"

    id: Mapped[uuid.UUID] = uuid_pk()
    lead_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    from_state: Mapped[str | None] = mapped_column(String(40), nullable=True)
    to_state: Mapped[str] = mapped_column(String(40))
    trigger: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # who/what caused it: call | webhook | manual | manual_edit | agent | system
    source: Mapped[str] = mapped_column(String(20), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    lead: Mapped["Lead"] = relationship(back_populates="state_events")
