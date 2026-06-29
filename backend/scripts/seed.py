"""Seed the DB with demo leads + a couple of finished calls.

Run from the backend container:
    docker compose exec backend python scripts/seed.py
or via the start.ps1 wrapper:
    .\start.ps1 seed
"""
from __future__ import annotations
import sys, pathlib
from datetime import datetime, timedelta, timezone

# Allow `from app...` when run as a script.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.db import SessionLocal, Base, engine          # noqa: E402
from app.models import Lead, Call, LeadStateEvent       # noqa: E402


DEMO_LEADS = [
    {"name": "Jane Cooper",   "company": "Acme Robotics",   "phone": "+14155550114",
     "email": "jane@acmerobotics.io",
     "notes": "VP Eng. Saw our LinkedIn post about call automation.",
     "workflow_state": "new"},
    {"name": "Marcus Lee",    "company": "Northwind Bank",  "phone": "+14155550178",
     "email": "marcus.lee@northwind.com",
     "notes": "Compliance lead. Replied to outbound email.",
     "workflow_state": "contacting"},
    {"name": "Sofia Alvarez", "company": "Helix Logistics", "phone": "+14155550109",
     "email": "sofia@helix.co",
     "notes": "CEO. Inbound demo request.",
     "workflow_state": "qualified"},
    {"name": "Aiden Park",    "company": "Brightlane Health","phone": "+14155550141",
     "email": "aiden@brightlane.health",
     "notes": "Director of Ops. Said \"call back next quarter\".",
     "workflow_state": "callback"},
    {"name": "Priya Ramani",  "company": "Vertex Studio",   "phone": "+14155550195",
     "email": "priya@vertex.studio",
     "notes": "Founder. Cold list — high fit on company size.",
     "workflow_state": "new"},
]


SAMPLE_TRANSCRIPT_QUALIFIED = """\
Agent: Hi Sofia, do you have a quick minute?
User: Sure, what's this about?
Agent: I saw Helix Logistics is scaling fleet ops — we help teams cut dispatcher
       call volume by about 40% with AI voice. Worth a 15-minute look?
User: Honestly yes, we've been drowning in inbound. What's your availability Thursday?
Agent: I can do 10 AM or 2 PM Pacific.
User: 2 PM works. Send the invite to sofia@helix.co.
Agent: Done — talk Thursday."""

SAMPLE_SUMMARY_QUALIFIED = """\
- Sofia confirmed interest; Helix is overwhelmed with inbound dispatcher calls.
- Booked 15-min follow-up Thursday 2 PM Pacific.
- Action: send calendar invite to sofia@helix.co."""


SAMPLE_TRANSCRIPT_NOT_INTERESTED = """\
Agent: Hi Marcus, do you have a quick minute?
User: I'm in a meeting actually.
Agent: No problem — quick reason for the call: we automate outbound qualification
       calls for compliance teams. Want me to send a short email instead?
User: Sure but honestly we just signed with another vendor. Probably not a fit.
Agent: Understood, thanks for the candor. Have a good one."""

SAMPLE_SUMMARY_NOT_INTERESTED = """\
- Marcus declined; Northwind already signed with a competing vendor.
- No follow-up. Mark closed-lost and revisit in 12 months."""


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Lead).count() > 0:
            print("Leads already exist — skipping seed.")
            return

        leads: list[Lead] = []
        for data in DEMO_LEADS:
            lead = Lead(**data)
            db.add(lead)
            leads.append(lead)
        db.flush()  # populate ids

        # Sofia (qualified) — finished call
        sofia = next(l for l in leads if l.name == "Sofia Alvarez")
        now = datetime.now(timezone.utc)
        db.add(Call(
            lead_id=sofia.id,
            provider="dryrun",
            provider_call_id=f"demo-sofia-{int(now.timestamp())}",
            status="completed",
            outcome="qualified",
            transcript=SAMPLE_TRANSCRIPT_QUALIFIED,
            summary=SAMPLE_SUMMARY_QUALIFIED,
            started_at=now - timedelta(hours=2, minutes=12),
            ended_at=now - timedelta(hours=2, minutes=8),
        ))
        # Sofia's qualified call advanced her new -> contacting -> qualified.
        sofia.workflow_state = "qualified"

        # Marcus (not_interested) — finished call
        marcus = next(l for l in leads if l.name == "Marcus Lee")
        db.add(Call(
            lead_id=marcus.id,
            provider="dryrun",
            provider_call_id=f"demo-marcus-{int(now.timestamp())}",
            status="completed",
            outcome="not_interested",
            transcript=SAMPLE_TRANSCRIPT_NOT_INTERESTED,
            summary=SAMPLE_SUMMARY_NOT_INTERESTED,
            started_at=now - timedelta(days=1, minutes=14),
            ended_at=now - timedelta(days=1, minutes=12),
        ))
        # Marcus's not_interested call advanced him new -> contacting -> lost.
        marcus.workflow_state = "lost"

        # Seed the matching state-history so GET /v1/leads/{id}/history reflects the
        # path a real call would have produced (explicit timestamps = deterministic order).
        db.add_all([
            LeadStateEvent(lead_id=sofia.id, from_state="new", to_state="contacting",
                           trigger="call_started", source="call",
                           created_at=now - timedelta(hours=2, minutes=12)),
            LeadStateEvent(lead_id=sofia.id, from_state="contacting", to_state="qualified",
                           trigger="qualified", source="webhook",
                           created_at=now - timedelta(hours=2, minutes=8)),
            LeadStateEvent(lead_id=marcus.id, from_state="new", to_state="contacting",
                           trigger="call_started", source="call",
                           created_at=now - timedelta(days=1, minutes=14)),
            LeadStateEvent(lead_id=marcus.id, from_state="contacting", to_state="lost",
                           trigger="not_interested", source="webhook",
                           created_at=now - timedelta(days=1, minutes=12)),
        ])

        db.commit()
        print(f"Seeded {len(leads)} leads, 2 demo calls, and their state history.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
