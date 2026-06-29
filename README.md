# PulseSales — AI Voice Sales Agent

[![CI](https://github.com/atagents/pulsesalesAI/actions/workflows/ci.yml/badge.svg)](https://github.com/atagents/pulsesalesAI/actions/workflows/ci.yml)

An end-to-end **AI voice agent that makes outbound sales calls** — qualifies leads,
books follow-ups, and writes the transcript + outcome straight back into a built-in
CRM. Built on the **LiveKit Agents** framework, so the *same agent code* runs a
browser test call today and a real phone (SIP/PSTN) call tomorrow.

The voice layer is **tier-swappable**: a single config picks OpenAI's realtime
speech-to-speech model, or a cascaded pipeline with premium TTS (ElevenLabs /
Cartesia / Deepgram) — no code change. A Next.js dashboard gives a human rep full
visibility, manual override, and a separate clean **customer portal** behind login.

> **Why it exists:** a portfolio piece demonstrating real AI-automation
> engineering — real-time voice, a swappable provider architecture, a workflow
> state machine, full-stack TypeScript + Python, and Docker-first local dev — that
> also has a documented product/go-to-market strategy (see [docs](#project-docs)).

---

## Highlights

- 🎙️ **LiveKit Agents voice engine** — framework-level turn-taking & interruption;
  live transcripts stream to the browser automatically (no hand-rolled WebRTC).
- 🎚️ **4 swappable voice tiers** — OpenAI Realtime, ElevenLabs, Cartesia, Deepgram
  — chosen per-lead, with graceful fallback when a key is absent.
- 🔁 **Workflow state machine** — every lead moves `new → … → won/lost`; call
  outcomes auto-advance the state.
- 🔐 **Role-based auth** — one login, two faces: a full **admin dashboard** and a
  stripped-down **customer portal**; the API is gated so keys can't be drained.
- 🧩 **Provider-adapter pattern** — `livekit` (default) · `openai_realtime` · `vapi`
  behind one interface; switch with an env var.
- 🐳 **One-command local dev** — Docker Compose brings up Postgres + backend +
  dashboard + LiveKit + the voice worker.

---

## Quick start

```bash
git clone https://github.com/atagents/pulsesalesAI
cd pulsesales
cp .env.example .env          # add OPENAI_API_KEY; set ADMIN_PASSWORD / USER_PASSWORD

# bring up the full stack including the voice worker (local LiveKit server)
docker compose --profile voice --profile voice-local up --build
```

| Service | URL |
| --- | --- |
| Dashboard / CRM | http://localhost:3000 |
| API + Swagger | http://localhost:8000/docs |

Log in with your `ADMIN_PASSWORD` (full dashboard) or `USER_PASSWORD` (customer
portal), then **Live call → pick a lead → Start call**.

> Production / always-on deploy (LiveKit Cloud + a $9/mo VPS + auto-TLS) is
> documented in [`docs/DEPLOY.md`](docs/DEPLOY.md).

---

## Voice tiers

Picked per-lead (or account default) in the UI; resolved in
`voice-agent/agent.py :: build_session()`. Missing key → safe fallback to Balanced.

| Tier | Stack | Activates when |
| --- | --- | --- |
| **Balanced** *(default)* | OpenAI Realtime (`gpt-realtime`, speech-to-speech) | always (OpenAI key) |
| **Budget** | Deepgram STT + GPT-4o-mini + Deepgram Aura-2 TTS | `DEEPGRAM_API_KEY` |
| **Premium** | Silero VAD + gpt-4o-transcribe + GPT-4o + ElevenLabs Flash v2.5 | `ELEVENLABS_API_KEY` |
| **Flagship** | …same pipeline + Cartesia Sonic (~40ms TTS) | `CARTESIA_API_KEY` |

---

## Architecture

```mermaid
flowchart LR
    subgraph dash["Next.js Dashboard :3000"]
        UI["Admin CRM + Customer Portal"]
        MW["Auth middleware + /api proxy"]
    end

    subgraph back["FastAPI Backend :8000"]
        API["REST API"]
        WE["Workflow Engine"]
        VP["Voice Provider Adapter"]
    end

    LK["LiveKit Server / Cloud"]
    WK["voice-agent worker\n(LiveKit Agents 1.x)"]
    PG[("Postgres")]
    AI["OpenAI / Deepgram /\nCartesia / ElevenLabs"]

    UI --> MW --> API
    API <--> PG
    API --> WE
    API -->|"create room + dispatch"| LK
    WK -->|"outbound WS"| LK
    WK --> AI
    WK -->|"transcript + outcome webhook"| API
```

On **Start call**, the backend creates a LiveKit room, dispatches the `sales-agent`
worker with the lead's context, and mints a browser join token. The worker runs the
conversation, streams the live transcript, and on hang-up posts the transcript +
classified outcome back — which advances the lead's workflow state.

---

## Stack

| Layer | Technology |
| --- | --- |
| Dashboard | Next.js 15 (App Router, TypeScript, Tailwind) |
| Backend | FastAPI + SQLAlchemy 2 (Python 3.13) |
| Database | Postgres 16 |
| Voice engine | LiveKit Agents 1.x · OpenAI Realtime / ElevenLabs / Cartesia / Deepgram |
| Workflow | Custom state machine (`backend/app/workflows/engine.py`) |
| Auth | HMAC-signed cookie, role-based (admin / customer) |
| Container | Docker Compose |

---

## Project docs

This repo ships its *thinking*, not just code — useful context for the engineering:

- [`docs/VOICE_ENGINE_LIVEKIT.md`](docs/VOICE_ENGINE_LIVEKIT.md) — voice architecture
- [`docs/PRICING_STRATEGY.md`](docs/PRICING_STRATEGY.md) — fact-checked competitive analysis + pricing
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — horizons 1–3 + moat scorecard
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — always-on hybrid deploy runbook
- [`docs/GROWTH_PLAN.md`](docs/GROWTH_PLAN.md) — deployment / API / marketing plan

---

## Status & limitations (honest)

- ✅ **Browser voice calls work** end-to-end (audio + live transcript + CRM write-back).
- 🚧 **No PSTN dialing yet** — real phone calls need a SIP trunk (Telnyx/Twilio →
  LiveKit SIP). The architecture is ready; it's the next integration.
- 🚧 **Single-tenant** — auth gates access by role but isn't multi-org yet.
- 🚧 **Schema auto-creates on boot** (`Base.metadata.create_all`); Alembic migrations
  are not yet wired for production.
- ElevenLabs (Premium tier) needs a **paid** ElevenLabs plan; the other three tiers
  run on free/standard keys.

---

## License

MIT — see [`LICENSE`](LICENSE) if present; otherwise free to fork and adapt.
