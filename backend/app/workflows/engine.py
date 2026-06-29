"""PulseSales — outbound B2B workflow with demo + proposal.

Edit the WORKFLOW dict to redesign the flow. The dashboard reads this directly,
so any change here is reflected in the UI on the next request.

Happy path:
  new -> contacting -> qualified -> demo_scheduled -> demo_completed -> proposal_sent -> won
Branches:
  contacting -> no_answer | voicemail | callback (all loop back to contacting)
  contacting -> not_interested -> lost
  demo_scheduled -> no_show -> contacting       (re-engage)
  proposal_sent -> lost                          (declined)
"""
from __future__ import annotations

# State machine: { current_state: { trigger: next_state } }
WORKFLOW: dict[str, dict[str, str]] = {
    # Top of funnel
    "new":             {"call_started": "contacting", "skip": "snoozed"},

    # Live conversation outcomes (the AI agent emits these via webhook)
    "contacting":      {"qualified": "qualified",
                        "not_interested": "lost",
                        "callback": "callback",
                        "voicemail": "voicemail",
                        "no_answer": "no_answer",
                        "error": "error"},

    # Retry branches all return to contacting on the next attempt
    "no_answer":       {"call_started": "contacting"},
    "voicemail":       {"call_started": "contacting"},
    "callback":        {"call_started": "contacting"},
    "error":           {"call_started": "contacting"},

    # Mid-funnel — qualified leads move through demo + proposal
    "qualified":       {"book_demo": "demo_scheduled",
                        "not_interested": "lost"},

    "demo_scheduled":  {"demo_completed": "demo_completed",
                        "no_show": "contacting",
                        "cancel": "lost"},

    "demo_completed":  {"send_proposal": "proposal_sent",
                        "not_interested": "lost"},

    "proposal_sent":   {"signed": "won",
                        "declined": "lost",
                        "negotiating": "proposal_sent"},   # self-loop while iterating

    # Terminals
    "won":             {"reopen": "qualified"},
    "lost":            {"reopen": "new"},

    # Holding pen
    "snoozed":         {"unsnooze": "new"},
}

TERMINAL = {"won", "lost"}


def transition(state: str, trigger: str) -> str:
    """Return the next state, or the same state if the trigger isn't valid."""
    return WORKFLOW.get(state, {}).get(trigger, state)


def trigger_for_outcome(outcome: str | None) -> str:
    """Map a voice agent's call outcome to a workflow trigger.

    The agent emits one of:
      qualified | not_interested | callback | voicemail | no_answer | error
    These map 1:1 to triggers on the `contacting` state.
    """
    if not outcome:
        return "no_answer"
    o = outcome.lower().strip()
    if o in {"qualified", "not_interested", "callback", "voicemail", "no_answer", "error"}:
        return o
    return "no_answer"
