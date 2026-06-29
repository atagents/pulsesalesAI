from __future__ import annotations
import uuid
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class LeadCreate(BaseModel):
    name: str
    phone: str
    company: str | None = None
    email: str | None = None
    notes: str | None = None
    voice_tier: str | None = None


class LeadUpdate(BaseModel):
    name: str | None = None
    phone: str | None = None
    company: str | None = None
    email: str | None = None
    notes: str | None = None
    workflow_state: str | None = None
    voice_tier: str | None = None


class LeadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    company: str | None
    phone: str
    email: str | None
    notes: str | None
    workflow_state: str
    voice_tier: str | None
    created_at: datetime
    updated_at: datetime


class CallTrigger(BaseModel):
    lead_id: uuid.UUID
    script_hint: str | None = None  # extra prompt context for this specific call


class CallOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    lead_id: uuid.UUID
    provider: str
    provider_call_id: str | None
    status: str
    outcome: str | None
    transcript: str | None
    summary: str | None
    ttfa_ms: int | None = None
    avg_response_ms: int | None = None
    turn_count: int | None = None
    metrics: dict | None = None
    started_at: datetime | None
    ended_at: datetime | None
    created_at: datetime


class WebhookEvent(BaseModel):
    """Generic webhook payload from voice providers."""
    provider: str
    provider_call_id: str
    event: str            # call.started | call.ended | call.failed | transcript.partial
    status: str | None = None
    outcome: str | None = None
    transcript: str | None = None
    summary: str | None = None
    raw: dict | None = None
