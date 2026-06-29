"""Lead state-transition history.

A single helper that every workflow_state mutation site calls so the per-lead
state path is captured instead of overwritten. Keeping it in one place is what
guarantees the audit log is complete — add a new transition site, call this, done.
"""
from __future__ import annotations
from sqlalchemy.orm import Session

from .models import Lead, LeadStateEvent


def record_transition(
    db: Session,
    lead: Lead,
    from_state: str | None,
    to_state: str,
    trigger: str | None = None,
    source: str = "system",
) -> None:
    """Append a LeadStateEvent for a lead's workflow_state change.

    No-op when the state didn't actually change, so call sites can invoke it
    unconditionally (e.g. a PATCH that didn't touch the state, or a trigger that
    wasn't valid from the current state). Does NOT commit — the caller owns the
    transaction; every transition site already commits right after mutating the lead.
    """
    if from_state == to_state:
        return
    db.add(
        LeadStateEvent(
            lead_id=lead.id,
            from_state=from_state,
            to_state=to_state,
            trigger=trigger,
            source=source,
        )
    )
