"""Integration tests for the mid-call / analytics endpoints added in 0.12-0.13:
book_demo, state history, update_crm (note), escalate, and the analytics summary.

Runs the app in-process via FastAPI TestClient against the real Postgres. Each
test creates and deletes its own lead, so it's safe against a shared dev DB.

Run (pytest is a dev dep, not in the runtime image):
    docker compose exec backend sh -c "pip install -q pytest && python -m pytest tests/test_endpoints.py -q"
"""
from __future__ import annotations
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings

client = TestClient(app)
H = {"Authorization": f"Bearer {settings.api_token}"}


@pytest.fixture
def lead_id():
    r = client.post(
        "/v1/leads",
        json={"name": "Test Endpoint Lead", "phone": "+10000000000"},
        headers=H,
    )
    assert r.status_code == 201, r.text
    lid = r.json()["id"]
    yield lid
    client.delete(f"/v1/leads/{lid}", headers=H)


def _to_contacting(lid: str):
    """A fresh lead is 'new'; book_demo qualifies from 'contacting', so move it
    there the way a live call would (call_started)."""
    r = client.post(f"/v1/leads/{lid}/advance", json={"trigger": "call_started"}, headers=H)
    assert r.status_code == 200, r.text
    assert r.json()["workflow_state"] == "contacting"


def test_book_demo_walks_funnel_and_logs_one_event(lead_id):
    _to_contacting(lead_id)
    r = client.post(f"/v1/leads/{lead_id}/book_demo", json={"when": "Tuesday at 2pm"}, headers=H)
    assert r.status_code == 200, r.text
    assert r.json()["workflow_state"] == "demo_scheduled"

    # Idempotent: a second call keeps the state and adds NO new event.
    r2 = client.post(f"/v1/leads/{lead_id}/book_demo", json={"when": "Tuesday at 2pm"}, headers=H)
    assert r2.json()["workflow_state"] == "demo_scheduled"

    hist = client.get(f"/v1/leads/{lead_id}/history", headers=H).json()
    book = [e for e in hist if e["to_state"] == "demo_scheduled" and e["trigger"] == "book_demo"]
    assert len(book) == 1, hist
    assert book[0]["source"] == "agent"
    assert book[0]["from_state"] == "contacting"
    # History is ordered oldest-first.
    times = [e["created_at"] for e in hist]
    assert times == sorted(times)


def test_book_demo_rejects_from_terminal_state(lead_id):
    # 'new' can't book a demo (would need to qualify first, which needs contacting).
    r = client.post(f"/v1/leads/{lead_id}/book_demo", json={"when": "now"}, headers=H)
    assert r.status_code == 409, r.text


def test_update_crm_appends_notes(lead_id):
    r1 = client.post(f"/v1/leads/{lead_id}/note", json={"note": "Uses HubSpot"}, headers=H)
    assert r1.status_code == 200
    assert "[call] Uses HubSpot" in (r1.json()["notes"] or "")
    r2 = client.post(f"/v1/leads/{lead_id}/note", json={"note": "12 SDRs"}, headers=H)
    notes = r2.json()["notes"] or ""
    assert "HubSpot" in notes and "12 SDRs" in notes  # appended, not overwritten


def test_escalate_flags_without_moving_funnel(lead_id):
    _to_contacting(lead_id)
    r = client.post(f"/v1/leads/{lead_id}/escalate", json={"reason": "asked for a human"}, headers=H)
    assert r.status_code == 200
    assert "[escalated] asked for a human" in (r.json()["notes"] or "")
    # Escalation is orthogonal to the funnel — state is unchanged.
    assert client.get(f"/v1/leads/{lead_id}", headers=H).json()["workflow_state"] == "contacting"


def test_analytics_summary_shape():
    r = client.get("/v1/analytics/summary", headers=H)
    assert r.status_code == 200, r.text
    d = r.json()
    assert {"leads", "calls", "voice", "usage_totals"} <= set(d)
    assert {"total", "by_state", "qualified_rate"} <= set(d["leads"])
    assert "by_outcome" in d["calls"]
    assert "ttfa_ms" in d["voice"] and "avg" in d["voice"]["ttfa_ms"]
