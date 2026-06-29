"""Pytest suite for the PulseSales workflow engine.

Tests cover:
- Full happy path: new -> won
- All branches out of `contacting`
- Retry loops back to `contacting`
- no_show re-engagement from `demo_scheduled`
- Reopen from terminal states
- Snooze / unsnooze
- trigger_for_outcome edge cases
- Unknown trigger is a no-op
- proposal self-loop while negotiating
"""
import pytest
from app.workflows.engine import WORKFLOW, TERMINAL, transition, trigger_for_outcome


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------

def test_happy_path_new_to_won():
    """Full funnel: new -> contacting -> qualified -> demo_scheduled ->
    demo_completed -> proposal_sent -> won."""
    path = [
        ("new",           "call_started",   "contacting"),
        ("contacting",    "qualified",      "qualified"),
        ("qualified",     "book_demo",      "demo_scheduled"),
        ("demo_scheduled","demo_completed", "demo_completed"),
        ("demo_completed","send_proposal",  "proposal_sent"),
        ("proposal_sent", "signed",         "won"),
    ]
    for state, trigger, expected in path:
        assert transition(state, trigger) == expected, (
            f"transition({state!r}, {trigger!r}) should be {expected!r}"
        )


# ---------------------------------------------------------------------------
# Branches from `contacting`
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("trigger,expected", [
    ("qualified",      "qualified"),
    ("not_interested", "lost"),
    ("callback",       "callback"),
    ("voicemail",      "voicemail"),
    ("no_answer",      "no_answer"),
    ("error",          "error"),
])
def test_contacting_branches(trigger, expected):
    assert transition("contacting", trigger) == expected


# ---------------------------------------------------------------------------
# Retry loops — all temporary states return to `contacting` on call_started
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("state", ["no_answer", "voicemail", "callback", "error"])
def test_retry_loop_back_to_contacting(state):
    assert transition(state, "call_started") == "contacting"


# ---------------------------------------------------------------------------
# Mid-funnel branches
# ---------------------------------------------------------------------------

def test_demo_scheduled_no_show_reengages():
    """no_show from demo_scheduled drops back to contacting for re-engagement."""
    assert transition("demo_scheduled", "no_show") == "contacting"


def test_demo_scheduled_cancel_loses():
    assert transition("demo_scheduled", "cancel") == "lost"


def test_qualified_not_interested_loses():
    assert transition("qualified", "not_interested") == "lost"


def test_proposal_negotiating_self_loop():
    """A lead can stay in proposal_sent across multiple negotiation rounds."""
    state = "proposal_sent"
    for _ in range(3):
        state = transition(state, "negotiating")
    assert state == "proposal_sent"


# ---------------------------------------------------------------------------
# Terminal states — reopen
# ---------------------------------------------------------------------------

def test_reopen_from_won():
    """Won leads can be reopened to qualified for upsell / expansion."""
    assert transition("won", "reopen") == "qualified"


def test_reopen_from_lost():
    """Lost leads can be reopened to new to restart the funnel."""
    assert transition("lost", "reopen") == "new"


def test_won_and_lost_are_terminals():
    assert "won" in TERMINAL
    assert "lost" in TERMINAL


# ---------------------------------------------------------------------------
# Snooze / unsnooze
# ---------------------------------------------------------------------------

def test_snooze_from_new():
    assert transition("new", "skip") == "snoozed"


def test_unsnooze_returns_to_new():
    assert transition("snoozed", "unsnooze") == "new"


# ---------------------------------------------------------------------------
# Unknown / invalid triggers are no-ops
# ---------------------------------------------------------------------------

def test_unknown_trigger_is_noop():
    """An unrecognised trigger must not move the lead — same state returned."""
    assert transition("contacting", "banana") == "contacting"


def test_unknown_state_is_noop():
    """A completely unknown state should also be handled gracefully."""
    assert transition("does_not_exist", "call_started") == "does_not_exist"


# ---------------------------------------------------------------------------
# trigger_for_outcome
# ---------------------------------------------------------------------------

def test_trigger_for_outcome_none():
    """None outcome defaults to no_answer."""
    assert trigger_for_outcome(None) == "no_answer"


def test_trigger_for_outcome_empty_string():
    assert trigger_for_outcome("") == "no_answer"


def test_trigger_for_outcome_gibberish():
    assert trigger_for_outcome("gobbledygook") == "no_answer"


@pytest.mark.parametrize("outcome", [
    "qualified", "not_interested", "callback", "voicemail", "no_answer", "error"
])
def test_trigger_for_outcome_valid_values(outcome):
    assert trigger_for_outcome(outcome) == outcome


def test_trigger_for_outcome_case_insensitive():
    """Provider may return mixed-case strings — normalise to lower."""
    assert trigger_for_outcome("Qualified") == "qualified"
    assert trigger_for_outcome("NOT_INTERESTED") == "not_interested"


def test_trigger_for_outcome_strips_whitespace():
    assert trigger_for_outcome("  voicemail  ") == "voicemail"


# ---------------------------------------------------------------------------
# WORKFLOW dict completeness
# ---------------------------------------------------------------------------

def test_all_next_states_are_defined():
    """Every state that appears as a transition target must exist as a key
    in WORKFLOW or be a declared terminal."""
    all_keys = set(WORKFLOW.keys())
    for state, transitions in WORKFLOW.items():
        for trigger, next_state in transitions.items():
            assert next_state in all_keys, (
                f"State {next_state!r} (reached via {state!r} + {trigger!r}) "
                f"is not defined in WORKFLOW"
            )
