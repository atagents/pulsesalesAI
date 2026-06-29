# Architecture

## Component map

```
dashboard (Next.js 15)
  └── lib/api.ts          ── single API client
backend (FastAPI)
  ├── app/main.py         ── app composition + table bootstrap
  ├── app/auth.py         ── single-tenant bearer-token auth
  ├── app/models.py       ── SQLAlchemy models (Lead, Call)
  ├── app/schemas.py      ── pydantic v2 schemas
  ├── app/routers/
  │   ├── leads.py        ── CRUD
  │   ├── calls.py        ── trigger + list
  │   ├── webhooks.py     ── /v1/webhooks/{provider}
  │   └── workflows.py    ── workflow definition endpoint
  ├── app/services/
  │   ├── voice_provider.py   ── interface + DryRun fallback
  │   ├── livekit_provider.py ── creates room + dispatches agent
  │   └── vapi_provider.py    ── cloud call via /call/phone
  └── app/workflows/engine.py ── editable state machine
voice-agent (LiveKit Agents)
  └── agent.py            ── joins room, runs convo, posts webhook
infra/
  └── postgres/init.sql   ── ensure uuid-ossp; Alembic owns the schema
```

## Request flows

### Trigger an AI call
1. Dashboard POSTs `/v1/calls/trigger` with `lead_id`.
2. `calls.py` resolves the active provider via `get_provider()`.
3. Provider's `place_call` is invoked. For LiveKit, this creates a room and dispatches
   the `sales-agent` worker with lead context in `metadata`. For Vapi, it calls the
   Vapi REST API.
4. A `Call` row is written with `provider_call_id` and `status=dialing`. The lead's
   workflow state advances via `transition(state, "call_started")`.

### Conclude an AI call
1. Worker (LiveKit) or provider (Vapi) posts to `/v1/webhooks/{provider}`.
2. The provider adapter's `parse_webhook` normalizes the payload into a `WebhookEvent`.
3. The matching `Call` is updated; `transition(state, trigger_for_outcome(...))`
   advances the lead's workflow state.

## Extension points (the "fork & adjust" surface)

- **Voice provider** — add `app/services/<name>_provider.py`, register it in
  `voice_provider.py:get_provider()`, set `VOICE_PROVIDER=<name>`.
- **Workflow** — edit `app/workflows/engine.py`. The `WORKFLOW` dict is the source of
  truth and the dashboard renders it directly.
- **CRM model** — extend `app/models.py`, run `alembic revision --autogenerate -m "..."`
  and `alembic upgrade head`. Add fields to `schemas.py`.
- **LLM/voice/TTS swap** — in `voice-agent/agent.py`, replace the `livekit.plugins.openai`
  plugins with Anthropic, Deepgram, ElevenLabs, etc.
- **Auth** — replace `app/auth.py` with Clerk, Auth.js, or Keycloak. The router
  decorators stay the same.

## What's deliberately not here yet

- Multi-tenant isolation (everything is single-org)
- Background scheduler / campaign batches
- Migrations are auto-create-on-boot for fast iteration; switch to Alembic before any
  shared deploy
- Webhook signature verification (add per provider in `routers/webhooks.py`)
