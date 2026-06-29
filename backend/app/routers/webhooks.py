"""Voice provider webhooks. Each provider posts to /v1/webhooks/{provider}.

We normalize the payload via the provider adapter, update the Call + Lead, and run the
workflow transition. No auth here. Providers don't carry our bearer token; in production
verify provider signatures (X-Vapi-Signature, etc.) here.
"""
from __future__ import annotations
import logging
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from sqlalchemy import select, desc

from ..db import get_db
from ..history import record_transition
from ..models import Call, Lead
from ..services.voice_provider import get_provider
from ..workflows.engine import transition, trigger_for_outcome


router = APIRouter(prefix="/v1/webhooks", tags=["webhooks"])
log = logging.getLogger("pulsesales.webhooks")


@router.post("/{provider}")
async def receive_webhook(provider: str, request: Request, db: Session = Depends(get_db)):
    body = await request.json()
    headers = dict(request.headers)

    # Verbose logging makes browser-flushed test calls debuggable from `docker
    # compose logs backend`. Keys-only summary keeps output readable.
    log.info(
        "webhook[%s] received: keys=%s event=%s pcid=%s transcript_len=%s",
        provider,
        list(body.keys()),
        body.get("event") or body.get("type"),
        body.get("provider_call_id") or (body.get("data") or {}).get("call_id"),
        len((body.get("transcript") or (body.get("data") or {}).get("transcript") or "")),
    )

    adapter = get_provider()
    event = adapter.parse_webhook(headers, body)

    call = None
    if event.provider_call_id:
        call = db.scalar(select(Call).where(Call.provider_call_id == event.provider_call_id))

    # Fallback: if we couldn't match by provider_call_id (the browser sometimes
    # ends up with a stale id, or the id never propagated), match the most
    # recent in-flight call. Only safe in dev because it can't disambiguate
    # concurrent calls — the log line above flags when this path triggers.
    if not call:
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=10)
        call = db.scalar(
            select(Call)
            .where(Call.status.in_(["dialing", "queued", "in_progress"]))
            .where(Call.created_at >= cutoff)
            .order_by(desc(Call.created_at))
            .limit(1)
        )
        if call:
            log.warning(
                "webhook[%s] no exact pcid match — fell back to most recent in-flight call %s",
                provider, call.id,
            )

    if not call:
        log.warning("webhook[%s] no call matched, dropping payload", provider)
        return {"ok": True, "matched": False, "reason": "no call matched"}

    if event.transcript:
        call.transcript = event.transcript
    if event.summary:
        call.summary = event.summary
    if event.status:
        call.status = event.status

    if event.event in {"call.ended", "call.failed"}:
        call.ended_at = datetime.now(timezone.utc)
        call.status = "completed" if event.event == "call.ended" else "failed"
        if event.outcome:
            call.outcome = event.outcome

        # Only auto-advance the workflow when the provider gives us an explicit
        # outcome. For browser test calls (no outcome) we leave the lead in
        # "contacting" so the user can tag the result themselves via the Advance
        # dropdown on the Leads page.
        if event.outcome:
            lead = db.get(Lead, call.lead_id)
            if lead:
                prev = lead.workflow_state
                trig = trigger_for_outcome(event.outcome)
                lead.workflow_state = transition(prev, trig)
                record_transition(db, lead, prev, lead.workflow_state, trigger=trig, source="webhook")

    db.commit()
    log.info(
        "webhook[%s] saved call %s (transcript=%s chars, status=%s)",
        provider, call.id, len(call.transcript or ""), call.status,
    )
    return {
        "ok": True,
        "matched": True,
        "call_id": str(call.id),
        "transcript_len": len(call.transcript or ""),
    }
