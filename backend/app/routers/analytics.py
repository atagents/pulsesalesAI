"""Analytics — aggregates over the data the product already captures.

Turns the lead funnel (workflow_state), call outcomes, and the voice metrics
(ttfa_ms / turn_count / usage, added in 0.12) into a single summary the dashboard
renders. Read-only; no fabricated numbers — token usage is summed straight from
what the LiveKit worker persisted.
"""
from __future__ import annotations
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from ..auth import require_token
from ..db import get_db
from ..models import Lead, Call

router = APIRouter(prefix="/v1/analytics", tags=["analytics"], dependencies=[Depends(require_token)])

# States at or past qualification — used for the conversion rate.
ADVANCED_STATES = {"qualified", "demo_scheduled", "demo_completed", "proposal_sent", "won"}


def _avg(vals: list[int]) -> int | None:
    return round(sum(vals) / len(vals)) if vals else None


@router.get("/summary")
def summary(db: Session = Depends(get_db)):
    # Funnel: how many leads sit in each workflow state right now.
    funnel = {s: c for s, c in db.execute(
        select(Lead.workflow_state, func.count()).group_by(Lead.workflow_state)
    ).all()}
    total_leads = sum(funnel.values())

    # Outcomes: calls grouped by their classified outcome.
    outcomes = {(o or "none"): c for o, c in db.execute(
        select(Call.outcome, func.count()).group_by(Call.outcome)
    ).all()}
    total_calls = db.scalar(select(func.count()).select_from(Call)) or 0

    # Voice metrics — only the calls that actually carry them (LiveKit calls).
    metric_calls = db.scalars(select(Call).where(Call.ttfa_ms.isnot(None))).all()
    ttfas = [c.ttfa_ms for c in metric_calls if c.ttfa_ms is not None]
    resps = [c.avg_response_ms for c in metric_calls if c.avg_response_ms is not None]
    turns = [c.turn_count for c in metric_calls if c.turn_count is not None]

    # Token / character usage summed straight from the persisted metric blobs.
    usage: dict[str, float] = {}
    for c in metric_calls:
        for k, v in (c.metrics or {}).items():
            if isinstance(v, (int, float)):
                usage[k] = usage.get(k, 0) + v

    qualified_plus = sum(c for s, c in funnel.items() if s in ADVANCED_STATES)
    won = funnel.get("won", 0)

    return {
        "leads": {
            "total": total_leads,
            "by_state": funnel,
            "qualified_plus": qualified_plus,
            "won": won,
            "qualified_rate": round(qualified_plus / total_leads, 3) if total_leads else None,
            "won_rate": round(won / total_leads, 3) if total_leads else None,
        },
        "calls": {"total": total_calls, "by_outcome": outcomes},
        "voice": {
            "calls_with_metrics": len(metric_calls),
            "ttfa_ms": {
                "avg": _avg(ttfas),
                "min": min(ttfas) if ttfas else None,
                "max": max(ttfas) if ttfas else None,
            },
            "avg_response_ms": _avg(resps),
            "avg_turns": _avg(turns),
        },
        "usage_totals": usage,
    }
