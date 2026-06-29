# Changelog

All notable changes to PulseSales are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Added

**Voice agent — mid-call actions**
- The agent can now ACT during a call via LiveKit function tools: `book_demo(day_and_time)` books the follow-up (qualifies the lead, then schedules the demo) and `lookup_lead()` recalls the lead's status + last-call summary. Previously the agent could only talk — every booking / CRM move was human-only.

**Workflow state history (audit log)**
- New `LeadStateEvent` model + `lead_state_events` table — an append-only log of every `workflow_state` transition, written at all six runtime mutation sites (call start, AI-outcome webhook, manual advance, PATCH edit, agent `book_demo`).
- `GET /v1/leads/{id}/history` returns a lead's full state path (oldest first).
- Leads tab: expand a lead to see its **State history** (from → to, trigger, source, timestamp) next to its call history.

### Fixed
- The `0.1.0` entry below wrongly claimed "Workflows tab: per-lead state history" — that tab only ever rendered the static state-machine graph. Per-lead history now genuinely exists (above) and lives in the Leads tab; the stale line is corrected.

---

## [0.1.0] — 2026-05-09

### Added

**Voice agent**
- OpenAI Realtime API integration with `gpt-realtime-2` (GA, not beta)
- Browser WebRTC test-call page (`dashboard/app/test-call/`) — opens a peer connection to `https://api.openai.com/v1/realtime/calls`, attaches mic, plays agent audio, captures transcripts via RTCDataChannel
- `OpenAIRealtimeProvider` — mints ephemeral client secrets via `POST /v1/realtime/client_secrets` (no `OpenAI-Beta` header); correct `session.audio.output.voice` payload shape for gpt-realtime-2
- `DryRunProvider` — zero-key local dev; logs calls to DB without placing them
- Provider adapter pattern — swap providers via `VOICE_PROVIDER` env var; adapters for `openai_realtime` (default), `livekit`, `vapi`

**Workflow engine**
- 13-state outbound B2B sales workflow: `new → contacting → qualified → demo_scheduled → demo_completed → proposal_sent → won`
- Branches: `not_interested → lost`, `callback / voicemail / no_answer / error → contacting` (retry), `no_show → contacting`, `negotiating` self-loop on `proposal_sent`
- Terminal reopen: `won → qualified`, `lost → new`
- Snooze / unsnooze holding pen
- `trigger_for_outcome()` maps raw voice agent outcomes to workflow triggers

**Backend**
- FastAPI (Python 3.12) REST API — `/v1/leads`, `/v1/calls`, `/v1/workflows`, `/v1/webhooks`
- SQLAlchemy 2 ORM; `leads` and `calls` tables auto-created on boot
- Webhook handler for OpenAI Realtime outcomes — resolves transcript, advances workflow
- `GET /v1/calls/{id}/client_secret` endpoint for browser WebRTC handshake
- Bearer token auth (`API_TOKEN` env var)
- Seed script: `backend/scripts/seed.py` — inserts demo leads and sample completed calls

**Dashboard**
- Next.js 15 (App Router, TypeScript, Tailwind CSS)
- Leads tab: list, create, delete, trigger call, manual workflow advance via dropdown (valid next-triggers only)
- Calls tab: call log with transcript viewer
- Workflows tab: the workflow state-machine graph (states + transitions)
- Same-origin `/api/*` proxy to backend (works locally and through cloudflared tunnels)

**Infrastructure**
- `docker compose up` brings up dashboard (:3000), backend (:8000), Postgres (:5432)
- Backend hot-reload via volume mount in dev
- `.env.example` with all configurable env vars
- `cloudflared` tunnel path documented for phone testing on Windows

**CI / Testing**
- GitHub Actions workflow: Python syntax check + pytest, Next.js build
- pytest suite: 20 tests covering happy path, all contacting branches, retry loops, no_show, reopen, snooze, `trigger_for_outcome` edge cases, WORKFLOW dict completeness

### Known limitations

- PSTN outbound dialing stubbed — requires Twilio Elastic SIP Trunking bridge
- Auth is a single shared bearer token; multi-tenant + SSO is roadmap
- Alembic migrations stubbed but not wired (`alembic.ini` not present)
