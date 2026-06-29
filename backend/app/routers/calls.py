from __future__ import annotations
import logging
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import select

from ..auth import require_token
from ..config import settings
from ..db import get_db
from ..history import record_transition
from ..models import Call, Lead
from ..schemas import CallTrigger, CallOut
from ..services.voice_provider import get_provider
from ..workflows.engine import transition

log = logging.getLogger("pulsesales.calls")


class LiveKitSessionStart(BaseModel):
    """Body for starting a browser LiveKit call."""
    lead_id: uuid.UUID
    script_hint: str | None = None
    voice: str | None = None   # per-call voice override (applies to Realtime tier)
    tier: str | None = None    # per-call tier override (free|budget|balanced|premium|flagship)


class LiveKitSessionOut(BaseModel):
    """Everything the browser needs to join the room and talk to the agent."""
    call_id: uuid.UUID
    room: str
    url: str       # public ws URL the browser connects to
    token: str     # short-lived join token for THIS participant


class TranscriptSave(BaseModel):
    """Body for the direct transcript-save endpoint.

    Used by the browser test-call page as a guaranteed-to-work alternative to
    the webhook flow. The webhook depends on matching provider_call_id, which
    has been fragile — this endpoint takes the call's database UUID directly,
    so there's no matching to fail.
    """
    transcript: str | None = None
    summary:    str | None = None
    status:     str | None = None    # "completed" | "failed" | "in_progress"
    outcome:    str | None = None
    end_call:   bool       = False   # if True, sets ended_at = now
    # Voice metrics from the LiveKit worker (all optional; omitted by Studio calls).
    ttfa_ms:         int | None  = None
    avg_response_ms: int | None  = None
    turn_count:      int | None  = None
    metrics:         dict | None = None


router = APIRouter(prefix="/v1/calls", tags=["calls"], dependencies=[Depends(require_token)])


@router.get("", response_model=list[CallOut])
def list_calls(db: Session = Depends(get_db)):
    return db.scalars(select(Call).order_by(Call.created_at.desc())).all()


@router.get("/{call_id}", response_model=CallOut)
def get_call(call_id: uuid.UUID, db: Session = Depends(get_db)):
    call = db.get(Call, call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    return call


@router.post("/{call_id}/transcript", response_model=CallOut)
def save_transcript(
    call_id: uuid.UUID,
    payload: TranscriptSave,
    db: Session = Depends(get_db),
):
    """Save a transcript directly onto a call by its DB id.

    This bypasses the webhook flow entirely. Browser test calls use this as
    the primary save path — it can't fail to match because we're identifying
    the call by its primary key, not the provider's session id.
    """
    call = db.get(Call, call_id)
    if not call:
        log.warning("save_transcript: call %s not found", call_id)
        raise HTTPException(404, "Call not found")

    if payload.transcript is not None:
        call.transcript = payload.transcript
    if payload.summary is not None:
        call.summary = payload.summary
    if payload.status is not None:
        call.status = payload.status
    if payload.outcome is not None:
        call.outcome = payload.outcome
    if payload.ttfa_ms is not None:
        call.ttfa_ms = payload.ttfa_ms
    if payload.avg_response_ms is not None:
        call.avg_response_ms = payload.avg_response_ms
    if payload.turn_count is not None:
        call.turn_count = payload.turn_count
    if payload.metrics is not None:
        call.metrics = payload.metrics
    if payload.end_call:
        call.ended_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(call)
    log.info(
        "save_transcript: call=%s transcript_len=%d status=%s",
        call.id, len(call.transcript or ""), call.status,
    )
    return call


@router.delete("/{call_id}", status_code=204)
def delete_call(call_id: uuid.UUID, db: Session = Depends(get_db)):
    """Hard-delete a single call record. Lead is unaffected."""
    call = db.get(Call, call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    db.delete(call)
    db.commit()
    return None


@router.delete("", status_code=204)
def delete_all_calls(db: Session = Depends(get_db)):
    """Wipe ALL call records. Use sparingly — meant for clearing test data."""
    db.query(Call).delete()
    db.commit()
    return None


@router.post("/trigger", response_model=CallOut, status_code=201)
async def trigger_call(payload: CallTrigger, db: Session = Depends(get_db)):
    lead = db.get(Lead, payload.lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")

    provider = get_provider()
    call = Call(
        lead_id=lead.id,
        provider=provider.name,
        status="queued",
        started_at=datetime.now(timezone.utc),
    )
    db.add(call)
    db.commit()
    db.refresh(call)

    try:
        provider_call_id = await provider.place_call(lead, call, payload.script_hint)
        call.provider_call_id = provider_call_id
        call.status = "dialing"
        prev = lead.workflow_state
        lead.workflow_state = transition(prev, "call_started")
        record_transition(db, lead, prev, lead.workflow_state, trigger="call_started", source="call")
    except Exception as e:
        call.status = "failed"
        call.summary = f"place_call error: {e!r}"
    db.commit()
    db.refresh(call)
    return call


@router.post("/livekit_session", response_model=LiveKitSessionOut, status_code=201)
async def start_livekit_session(payload: LiveKitSessionStart, db: Session = Depends(get_db)):
    """Start a browser voice call through the LiveKit Agents pipeline.

    One round trip does it all: create the Call row, dispatch the sales-agent
    worker into a fresh room, and mint a join token for the browser. The browser
    then connects to `url` with `token` and is in the same room as the agent.

    Requires VOICE_PROVIDER=livekit (the worker + livekit server must be running:
    `docker compose --profile voice up --build`).
    """
    lead = db.get(Lead, payload.lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")

    provider = get_provider()
    if provider.name != "livekit":
        raise HTTPException(
            400,
            f"LiveKit calls require VOICE_PROVIDER=livekit (current: {provider.name})",
        )

    call = Call(
        lead_id=lead.id,
        provider=provider.name,
        status="dialing",
        started_at=datetime.now(timezone.utc),
    )
    db.add(call)
    db.commit()
    db.refresh(call)

    try:
        room = await provider.ensure_room_and_agent(lead, call, payload.script_hint, payload.voice, payload.tier)  # type: ignore[attr-defined]
        token = provider.browser_token(room, lead, call)  # type: ignore[attr-defined]
        call.provider_call_id = room
        prev = lead.workflow_state
        lead.workflow_state = transition(prev, "call_started")
        record_transition(db, lead, prev, lead.workflow_state, trigger="call_started", source="call")
        db.commit()
        db.refresh(call)
    except Exception as e:
        call.status = "failed"
        call.summary = f"livekit_session error: {e!r}"
        db.commit()
        raise HTTPException(502, f"Failed to start LiveKit session: {e!r}")

    return LiveKitSessionOut(
        call_id=call.id,
        room=room,
        url=settings.livekit_public_url,
        token=token,
    )


class ClientSecretBody(BaseModel):
    model: str | None = None  # optional Realtime model override for this session


@router.get("/realtime/models")
async def list_realtime_models():
    """OpenAI Realtime models, fetched live from the API (filtered), so the Studio
    can switch the speech-to-speech model per call without a redeploy."""
    from ..services.openai_realtime_provider import OpenAIRealtimeProvider
    return await OpenAIRealtimeProvider().list_realtime_models()


@router.post("/{call_id}/client_secret")
async def get_client_secret(
    call_id: uuid.UUID, payload: ClientSecretBody | None = None, db: Session = Depends(get_db)
):
    """Mint an ephemeral client secret so the browser can connect via WebRTC.

    Only works when VOICE_PROVIDER=openai_realtime. The dashboard's /test-call
    page calls this, then opens a WebRTC peer connection to the OpenAI Realtime
    endpoint using the returned token.
    """
    call = db.get(Call, call_id)
    if not call:
        raise HTTPException(404, "Call not found")
    lead = db.get(Lead, call.lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")

    # The Studio (/test-call) talks DIRECTLY to OpenAI Realtime over WebRTC, so it
    # works whenever an OpenAI key is present — independent of the active
    # VOICE_PROVIDER (which governs production calls / the LiveKit Live-call page).
    # This lets you keep VOICE_PROVIDER=livekit for Live call AND still use Studio.
    if not settings.openai_api_key:
        raise HTTPException(400, "Studio test calls need OPENAI_API_KEY set in .env.")
    from ..services.openai_realtime_provider import OpenAIRealtimeProvider
    provider = OpenAIRealtimeProvider()
    try:
        secret = await provider.mint_client_secret(lead, call, None, payload.model if payload else None)
        return secret
    except Exception as e:
        raise HTTPException(502, f"Failed to mint client secret: {e!r}")
