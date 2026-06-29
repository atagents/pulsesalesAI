from __future__ import annotations
import random
import uuid
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select

from pydantic import BaseModel, ConfigDict

from ..auth import require_token
from ..db import get_db
from ..history import record_transition
from ..models import Lead, Call, LeadStateEvent
from ..schemas import LeadCreate, LeadUpdate, LeadOut
from ..workflows.engine import WORKFLOW, transition


router = APIRouter(prefix="/v1/leads", tags=["leads"], dependencies=[Depends(require_token)])


class AdvancePayload(BaseModel):
    trigger: str  # e.g. "book_demo", "demo_completed", "send_proposal", "signed", ...


class BookDemoPayload(BaseModel):
    when: str | None = None  # the day/time the prospect agreed to, in their own words


class NotePayload(BaseModel):
    note: str  # a fact learned about the lead, appended to notes by the agent


class EscalatePayload(BaseModel):
    reason: str | None = None  # why the agent flagged this lead for a human


class LeadContextOut(BaseModel):
    """Lightweight cross-call memory for the voice agent."""
    name: str
    company: str | None
    workflow_state: str
    notes: str | None
    last_call_summary: str | None
    last_call_outcome: str | None


class LeadStateEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    from_state: str | None
    to_state: str
    trigger: str | None
    source: str
    created_at: datetime


@router.get("", response_model=list[LeadOut])
def list_leads(db: Session = Depends(get_db)):
    return db.scalars(select(Lead).order_by(Lead.created_at.desc())).all()


@router.post("", response_model=LeadOut, status_code=201)
def create_lead(payload: LeadCreate, db: Session = Depends(get_db)):
    lead = Lead(**payload.model_dump())
    db.add(lead)
    db.commit()
    db.refresh(lead)
    return lead


# ── demo data generator ─────────────────────────────────────────────────────
# Populates a realistic-looking pipeline (varied funnel states + history + a
# few completed calls with metrics) so the demo portfolio doesn't show empty
# pages. Mutating, so it's gated by `edit` in the dashboard middleware.

_FIRST = ["Sofia", "Marcus", "Emma", "Liam", "Olivia", "Noah", "Ava", "Ethan", "Mia",
          "Lucas", "Isabella", "Mason", "Amelia", "James", "Harper", "Ben", "Chloe",
          "Daniel", "Grace", "Henry", "Zoe", "Leo", "Nora", "Adam"]
_LAST = ["Reyes", "Chen", "Patel", "Johnson", "Garcia", "Muller", "Rossi", "Kim",
         "Novak", "Silva", "Andersen", "Khan", "Costa", "Walker", "Brooks", "Hansen",
         "Lopez", "Ivanov", "Tan", "Murphy", "Schmidt", "Okoro", "Bauer", "Haas"]
_COMPANIES = ["Acme Robotics", "NorthPeak SaaS", "BlueOrbit", "Vertex Labs", "Cloudgrove",
              "Brightline", "Ironwood Capital", "Quanta Health", "Lumen Retail", "Skyforge",
              "Meridian Logistics", "Foundry AI", "Harbor Insurance", "Pulse Fitness",
              "Greenfield Agro", "Atlas Security", "Nimbus Telecom", "Orchard Bank"]
_NOTES = ["Uses HubSpot, 12 SDRs.", "Evaluating 3 vendors this quarter.",
          "Budget approved, wants a Q3 rollout.", "Asked about HIPAA compliance.",
          "Referred by a current customer.", "Price-sensitive, comparing to in-house."]

# Main funnel path (for building a believable history per lead).
_MAIN = ["new", "contacting", "qualified", "demo_scheduled", "demo_completed", "proposal_sent", "won"]
# Target state -> weight (what the pipeline looks like).
_TARGETS = [("new", 10), ("contacting", 18), ("qualified", 16), ("demo_scheduled", 12),
            ("demo_completed", 8), ("proposal_sent", 8), ("won", 8), ("lost", 8),
            ("no_answer", 6), ("callback", 6)]
_TRIGGER = {"contacting": "call_started", "qualified": "qualify", "demo_scheduled": "book_demo",
            "demo_completed": "demo_completed", "proposal_sent": "send_proposal", "won": "signed",
            "lost": "lost", "no_answer": "no_answer", "callback": "callback"}
_OUTCOME = {"won": "qualified", "demo_completed": "qualified", "proposal_sent": "qualified",
            "qualified": "qualified", "demo_scheduled": "qualified", "lost": "not_interested",
            "no_answer": "voicemail", "callback": "callback"}


def _domain(company: str) -> str:
    slug = "".join(c for c in company.lower() if c.isalnum())
    return f"{slug[:18]}.com"


class GeneratePayload(BaseModel):
    count: int = 12


@router.post("/generate")
def generate_demo_leads(payload: GeneratePayload, db: Session = Depends(get_db)):
    n = max(1, min(payload.count, 100))
    now = datetime.now(timezone.utc)
    states = [s for s, _ in _TARGETS]
    weights = [w for _, w in _TARGETS]
    created = 0

    for _ in range(n):
        first, last = random.choice(_FIRST), random.choice(_LAST)
        company = random.choice(_COMPANIES)
        target = random.choices(states, weights=weights)[0]
        base = now - timedelta(days=random.randint(1, 45), hours=random.randint(0, 23))

        lead = Lead(
            name=f"{first} {last}",
            company=company,
            phone=f"+1{random.randint(2000000000, 9999999999)}",
            email=f"{first.lower()}.{last.lower()}@{_domain(company)}",
            notes=random.choice(_NOTES) if random.random() < 0.5 else None,
            workflow_state=target,
            voice_tier=random.choice([None, "free", "budget", "balanced", "premium", "flagship"]),
            created_at=base,
        )
        db.add(lead)
        db.flush()  # assign lead.id

        # Believable state history along the funnel.
        path = _MAIN[: _MAIN.index(target) + 1] if target in _MAIN else ["new", "contacting", target]
        t, prev = base, None
        for st in path:
            if prev is not None:
                t = t + timedelta(hours=random.randint(2, 36))
                db.add(LeadStateEvent(lead_id=lead.id, from_state=prev, to_state=st,
                                      trigger=_TRIGGER.get(st, "advance"), source="demo", created_at=t))
            prev = st

        # A completed call (with metrics) for most mid/late-funnel leads.
        if target not in ("new", "contacting") and random.random() < 0.7:
            db.add(Call(
                lead_id=lead.id, provider="demo", status="completed",
                outcome=_OUTCOME.get(target, "qualified"),
                summary=f"Discovery call with {first} at {company}.",
                ttfa_ms=random.randint(380, 1300),
                avg_response_ms=random.randint(600, 1600),
                turn_count=random.randint(4, 22),
                metrics={
                    "llm_prompt_tokens": random.randint(400, 4000),
                    "llm_completion_tokens": random.randint(200, 2000),
                    "tts_characters": random.randint(500, 6000),
                    "stt_audio_seconds": random.randint(30, 400),
                },
                started_at=t, ended_at=t + timedelta(minutes=random.randint(2, 9)), created_at=t,
            ))
        created += 1

    db.commit()
    return {"created": created}


@router.get("/{lead_id}", response_model=LeadOut)
def get_lead(lead_id: uuid.UUID, db: Session = Depends(get_db)):
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    return lead


@router.patch("/{lead_id}", response_model=LeadOut)
def update_lead(lead_id: uuid.UUID, payload: LeadUpdate, db: Session = Depends(get_db)):
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    prev_state = lead.workflow_state
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(lead, k, v)
    record_transition(db, lead, prev_state, lead.workflow_state, trigger="manual_edit", source="manual_edit")
    db.commit()
    db.refresh(lead)
    return lead


@router.delete("/{lead_id}", status_code=204)
def delete_lead(lead_id: uuid.UUID, db: Session = Depends(get_db)):
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    db.delete(lead)
    db.commit()


@router.post("/{lead_id}/advance", response_model=LeadOut)
def advance_lead(lead_id: uuid.UUID, payload: AdvancePayload, db: Session = Depends(get_db)):
    """Manually advance a lead by firing a workflow trigger (e.g. book_demo)."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    valid_triggers = WORKFLOW.get(lead.workflow_state, {})
    if payload.trigger not in valid_triggers:
        raise HTTPException(
            400,
            f"Invalid trigger '{payload.trigger}' from state '{lead.workflow_state}'. "
            f"Valid: {list(valid_triggers.keys())}",
        )
    prev_state = lead.workflow_state
    lead.workflow_state = transition(prev_state, payload.trigger)
    record_transition(db, lead, prev_state, lead.workflow_state, trigger=payload.trigger, source="manual")
    db.commit()
    db.refresh(lead)
    return lead


@router.get("/{lead_id}/triggers", response_model=list[str])
def lead_triggers(lead_id: uuid.UUID, db: Session = Depends(get_db)):
    """Return the list of workflow triggers valid for this lead's current state."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    return list(WORKFLOW.get(lead.workflow_state, {}).keys())


@router.post("/{lead_id}/book_demo", response_model=LeadOut)
def book_demo(lead_id: uuid.UUID, payload: BookDemoPayload, db: Session = Depends(get_db)):
    """Book a follow-up demo MID-CALL — the voice agent's `book_demo` tool calls this.

    A live lead is in `contacting`, but the `book_demo` trigger is only valid from
    `qualified` (see engine.py), so we qualify it first and then fire `book_demo`,
    landing in `demo_scheduled`. Idempotent: re-calling on an already-scheduled lead
    just refreshes the requested time. The agreed time is stored on the lead's `extra`
    blob (no dedicated column / no calendar integration yet).
    """
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")

    prev_state = lead.workflow_state
    if lead.workflow_state == "contacting":
        lead.workflow_state = transition(lead.workflow_state, "qualified")
    if lead.workflow_state == "qualified":
        lead.workflow_state = transition(lead.workflow_state, "book_demo")
    if lead.workflow_state != "demo_scheduled":
        raise HTTPException(
            409, f"Cannot book a demo from state '{lead.workflow_state}'."
        )
    record_transition(db, lead, prev_state, lead.workflow_state, trigger="book_demo", source="agent")

    if payload.when:
        extra = dict(lead.extra or {})
        extra["demo_requested_at"] = payload.when
        lead.extra = extra

    db.commit()
    db.refresh(lead)
    return lead


@router.get("/{lead_id}/context", response_model=LeadContextOut)
def lead_context(lead_id: uuid.UUID, db: Session = Depends(get_db)):
    """Who the lead is, where they are in the funnel, and the summary/outcome of
    their most recent prior call — the voice agent's `lookup_lead` tool reads this
    to recall context (useful on callbacks)."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    last = db.scalars(
        select(Call).where(Call.lead_id == lead.id).order_by(Call.created_at.desc())
    ).first()
    return LeadContextOut(
        name=lead.name,
        company=lead.company,
        workflow_state=lead.workflow_state,
        notes=lead.notes,
        last_call_summary=last.summary if last else None,
        last_call_outcome=last.outcome if last else None,
    )


@router.get("/{lead_id}/history", response_model=list[LeadStateEventOut])
def lead_history(lead_id: uuid.UUID, db: Session = Depends(get_db)):
    """Append-only audit log of this lead's workflow_state transitions (oldest first)."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    return db.scalars(
        select(LeadStateEvent)
        .where(LeadStateEvent.lead_id == lead.id)
        .order_by(LeadStateEvent.created_at.asc())
    ).all()


@router.post("/{lead_id}/note", response_model=LeadOut)
def add_note(lead_id: uuid.UUID, payload: NotePayload, db: Session = Depends(get_db)):
    """Append a fact to the lead's notes MID-CALL — the agent's `update_crm` tool.
    Appends rather than overwrites so call-by-call context accumulates."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    note = payload.note.strip()
    if note:
        existing = (lead.notes or "").rstrip()
        lead.notes = (f"{existing}\n[call] {note}" if existing else f"[call] {note}")
        db.commit()
        db.refresh(lead)
    return lead


@router.post("/{lead_id}/escalate", response_model=LeadOut)
def escalate(lead_id: uuid.UUID, payload: EscalatePayload, db: Session = Depends(get_db)):
    """Flag the lead for human follow-up MID-CALL — the agent's `escalate` tool.
    Records the reason + timestamp on `extra.escalation` and drops a visible note.
    Does NOT change workflow_state (escalation is orthogonal to the funnel)."""
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    reason = (payload.reason or "agent-flagged").strip()
    extra = dict(lead.extra or {})
    extra["escalation"] = {"reason": reason, "at": datetime.now(timezone.utc).isoformat()}
    lead.extra = extra
    existing = (lead.notes or "").rstrip()
    lead.notes = (f"{existing}\n[escalated] {reason}" if existing else f"[escalated] {reason}")
    db.commit()
    db.refresh(lead)
    return lead
