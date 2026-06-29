# Fork & Adjust Guide

This stack is built so a fork can be re-skinned for a new product or vertical in an
afternoon. Here's the path.

## 1. Fork & rename

```bash
git clone <this repo> my-voice-product
cd my-voice-product
git remote set-url origin git@github.com:<you>/my-voice-product.git
```

Search-and-replace `voicesales` → `<your-handle>` in:

- `docker-compose.yml` (db user/password/name)
- `backend/pyproject.toml` (package name)
- `dashboard/package.json` (package name)

Then:

```bash
cp .env.example .env
docker compose up --build
```

## 2. Pick a voice provider

Default is **OpenAI Realtime** (`gpt-realtime-2`, GA — no beta header required). To
switch, set `VOICE_PROVIDER` in `.env`:

| Value              | What you also need to set                           |
| ------------------ | --------------------------------------------------- |
| `openai_realtime`  | `OPENAI_API_KEY`. Browser test calls work immediately. PSTN dialing requires a Twilio SIP trunk (see `place_call_pstn()`). |
| `livekit`          | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. Run `docker compose --profile voice up` to start the LiveKit dev server + agent worker. |
| `vapi`             | `VAPI_API_KEY`. Configure your Vapi webhook to point to `https://<your-host>/v1/webhooks/vapi`. |
| `retell`           | Add `app/services/retell_provider.py`, register it in `voice_provider.py`, set `RETELL_API_KEY`. |

## 3. Adjust the workflow

Open `backend/app/workflows/engine.py`. The `WORKFLOW` dict is the entire state
machine. Add states, edit triggers, mark new terminals:

```python
WORKFLOW["nurture"] = {"call_started": "contacting", "drop": "lost"}
WORKFLOW["contacting"]["needs_demo"] = "demo_scheduled"
WORKFLOW["demo_scheduled"] = {"completed": "qualified"}
TERMINAL.add("demo_scheduled")
```

The dashboard re-renders the new graph automatically.

## 4. Adjust the CRM schema

Add fields to `backend/app/models.py`:

```python
class Lead(Base):
    ...
    deal_value: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source: Mapped[str | None] = mapped_column(String(40), nullable=True)
```

Then mirror in `schemas.py` and add columns in `dashboard/app/leads/page.tsx`.

For real environments switch from auto-create to Alembic:

```bash
cd backend
alembic init alembic
alembic revision --autogenerate -m "add deal_value and source"
alembic upgrade head
```

## 5. Adjust the prompt

The sales prompt lives in `voice-agent/agent.py` (`SYSTEM_PROMPT`). Personalize per
call by passing `script_hint` in the trigger payload — the agent appends it to the
system prompt for that single call.

## 6. Re-skin the dashboard

`dashboard/app/layout.tsx` has the brand name and nav. Tailwind utilities cover the
rest. Drop in a logo SVG in `dashboard/public/` and update the layout.

## 7. Deploy

The fastest path beyond local Docker:

- **Single VPS**: copy the repo, install Docker, `docker compose up -d`. Add Caddy or
  nginx in front for TLS.
- **Vercel + Railway**: push `dashboard/` to Vercel, push `backend/` and `voice-agent/`
  to Railway, point `DATABASE_URL` at Railway Postgres.
- **Kubernetes**: each service has a Dockerfile and is stateless except Postgres.
  Convert the compose file with kompose or hand-roll three Deployments.

## Common forks

- **Outbound dialer** — add a worker that polls leads in `state=new` and triggers calls
  in batches with rate limits.
- **Inbound** — add a `/v1/calls/inbound` endpoint and configure the provider to route
  incoming calls back to it.
- **Multi-tenant** — add `tenant_id` to all rows, swap `auth.py` for Clerk + JWT, scope
  every query.
