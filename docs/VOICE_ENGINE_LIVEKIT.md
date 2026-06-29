# Voice Engine — LiveKit Agents (June 2026)

The new voice layer. Replaces the hand-rolled browser↔OpenAI WebRTC path with
the **LiveKit Agents** framework. The CRM, dashboard, and workflow engine are
unchanged — we only swapped the voice layer, exactly as planned.

## Why LiveKit

| Problem with the old path | LiveKit fix |
|---|---|
| Closure-capture bugs, manual `dc.onmessage` | Framework manages the session |
| Interrupt couldn't be disabled in WebRTC mode | Framework-level adaptive turn-taking |
| Transcript fragmentation / not saving | Auto `lk.transcription` stream + direct DB save |
| Robotic voice ceiling | Swap TTS to Cartesia / ElevenLabs with one key |
| No real phone path | Same agent runs over SIP (PSTN) later — no rewrite |

One agent, two transports: **WebRTC** (browser) today, **SIP** (real phone) later.

## Architecture

```
Browser (dashboard /live-call)
   │  POST /v1/calls/livekit_session   → creates Call, dispatches worker, returns join token
   ▼
LiveKit server (self-hosted, --dev)  ◄──────────────┐
   │  WebRTC audio + lk.transcription text stream    │ dispatch (room metadata:
   ▼                                                 │  lead + call_id + voice_tier)
voice-agent worker (LiveKit Agents 1.x)              │
   │   build_session(tier) picks ONE of:             │
   ├─ Realtime : OpenAI gpt-realtime (speech↔speech) │  ← free/budget/balanced
   └─ Chained  : silero VAD → gpt-4o-transcribe →    │  ← premium / flagship
                 gpt-4o → Cartesia | ElevenLabs  ────┘     (only with a key)
   on hangup → POST transcript + webhook back to backend → CRM + workflow
```

We use OpenAI's **official LiveKit plugins** (`openai.realtime.RealtimeModel`,
`openai.STT/LLM/TTS`) — no reinvented WebRTC or custom session protocol.

## Run it

```bash
# .env
VOICE_PROVIDER=livekit
OPENAI_API_KEY=sk-...

# RECOMMENDED — LiveKit Cloud carries the media (free tier, no UDP headaches):
#   LIVEKIT_URL=LIVEKIT_PUBLIC_URL=wss://<project>.livekit.cloud + cloud keys
docker compose --profile voice up --build

# FULLY LOCAL (offline dev) — also start the local livekit container:
#   LIVEKIT_URL=ws://livekit:7880  LIVEKIT_PUBLIC_URL=ws://localhost:7880
docker compose --profile voice --profile voice-local up --build
```

Then open the dashboard → **Live call** → pick a lead → **Start call**.

> `--profile voice` starts the `voice-agent` worker; `--profile voice-local`
> additionally starts a local `livekit` server. Production setup (Hetzner +
> Caddy + LiveKit Cloud): see `docs/DEPLOY.md`.

### Testing from a phone
With LiveKit Cloud, it just works — the browser reaches the cloud directly.
(The old cloudflared-tunnel trick can't reliably carry WebRTC media — it's
HTTP/WS only; that's one of the reasons for the cloud-hybrid setup.)

## Premium voice (no code change)

Voice tier → architecture is decided in `voice-agent/agent.py :: build_session()`:

| Tier | Stack | Activates when |
|---|---|---|
| free / budget / balanced | **OpenAI Realtime** (gpt-realtime, speech↔speech) | always (your existing key) |
| premium | chained + **ElevenLabs Flash v2.5** | `ELEVENLABS_API_KEY` set |
| flagship | chained + **Cartesia Sonic** (~40ms) | `CARTESIA_API_KEY` set |

If a premium/flagship key isn't set, that tier gracefully falls back to the
Realtime model (never to plain chained-OpenAI TTS). Set the key in `.env`,
restart the `voice-agent` container — the tier upgrades automatically. Per-lead
`voice_tier` overrides the account default.

## Key files

| File | Role |
|---|---|
| `voice-agent/agent.py` | The agent worker (1.x API, TTS tiers, transcript, webhook) |
| `backend/app/services/livekit_provider.py` | Room create + agent dispatch + browser token |
| `backend/app/routers/calls.py` | `POST /v1/calls/livekit_session` |
| `dashboard/components/LiveKitCall.tsx` | Browser client (connect, mic, live transcript) |
| `dashboard/app/live-call/page.tsx` | Lead picker + the call UI |

## Roadmap (next phases)

1. **Real phone calls** — link a SIP trunk (Twilio/Telnyx) to LiveKit, call
   `create_sip_participant()` in the provider. Needs LiveKit Cloud + a number.
2. **Multi-agent handoffs** — qualifier → objection-handler → closer as separate
   agents (LiveKit + OpenAI Agents SDK handoff pattern).
3. **MCP tool calling** — let the agent query the CRM / calendar mid-call.
4. **Semantic turn detection** — add `livekit-plugins-turn-detector` for
   end-of-utterance prediction beyond raw VAD.
