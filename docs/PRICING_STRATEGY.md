# PulseSales — Pricing & Growth Strategy (June 2026)

> Source: fact-checked competitive analysis (17-agent research workflow, 9
> load-bearing claims independently verified). Current as of June 2026 — pricing
> and model availability drift fast; re-verify before quoting a customer.

---

## TL;DR — the 5 decisions

1. **Don't compete with Agora. Don't stack it.** Agora and LiveKit are competing
   transport layers — pick one. You already own self-hosted LiveKit ($0/min
   platform fee, Apache-2.0). Agora's managed engine is $0.10/min and not
   self-hostable. Your fight is one layer up: **Vapi / Retell / Bland.**
2. **You have no technology moat.** Your voice is byte-identical to every
   competitor — you all rent the same OpenAI / ElevenLabs / Cartesia models.
   Never pitch on voice quality or latency. They're table stakes you must match.
3. **Win on vertical workflow depth + compliance + white-label.** Those are the
   only things a solo builder can defend (details in §3).
4. **Validate on a *bought* platform first (Retell), self-host at scale.** Below
   ~10k min/mo, buying is cheaper than self-hosting once you price your own time.
   Self-hosting only wins at ~50k+ min/mo. Your engine is the margin play, not
   the PMF-discovery tool.
5. **Price OpenAI Realtime as a premium add-on, never the default** — its
   ~$0.24/min output audio is a margin killer at volume.

---

## 1. Build vs Buy — the Agora question

The "infra" layer is really two stacked sub-layers people conflate:

- **Transport / media (the SFU):** LiveKit server, Agora SD-RTN, Daily WebRTC,
  Twilio Media Streams/PSTN. Carries the audio.
- **Agent orchestration (VAD → STT → LLM → TTS + turn-taking):** LiveKit Agents,
  Pipecat, Agora's TEN framework. Runs the conversation.

**Agora and LiveKit are competing transport layers** — both have an agent join a
"Room" as a headless participant and subscribe to the mic track. Mutually
exclusive for the media path. "Use Agora's API on top of LiveKit?" is a category
error — you pick one transport, not two.

| | Self-hosted LiveKit (you) | Agora Conversational AI |
|---|---|---|
| Platform fee | **$0/min** | **$0.10/min** (priciest in field) |
| Self-hostable | ✅ Apache-2.0 | ❌ proprietary SD-RTN |
| Data ownership | ✅ full | ❌ |
| Edge | — | global scale on bad mobile networks |

Agora's only edge (emerging-market mobile call quality) is irrelevant for
US outbound sales. **Verdict: stay on self-hosted LiveKit, ignore Agora.**

---

## 2. Competitive landscape (June 2026, fact-checked)

### Infra layer — *your toolbox, not your competitor*

| Player | Role | AI/agent pricing | Self-host? |
|---|---|---|---|
| **LiveKit** (your stack) | WebRTC SFU + Agents + SIP | $0.01/min Cloud; **$0 self-hosted** | ✅ Apache-2.0 |
| Agora | Proprietary SD-RTN + TEN | $0.10/min | Transport ❌ / TEN ✅ |
| Twilio | PSTN on-ramp (stacks under LiveKit) | Voice ~$0.014/min; ConversationRelay ~$0.07/min+ | ❌ |
| Daily / Pipecat | Managed WebRTC + open orchestration | $0.01–0.03/min | Framework ✅ |
| Telnyx | Cheaper SIP | ~$0.005/min (≈3× cheaper than Twilio) | ❌ |

### Platform layer — *your actual competitors*

| Player | Positioning | Headline | Realistic all-in | Notes |
|---|---|---|---|---|
| **Vapi** | Dev-first, BYO | $0.05/min platform + pass-through | **$0.14–0.33/min** | $500M val; Amazon Ring uses it. HIPAA +$2k/mo, ZDR +$1k/mo. **No native white-label.** |
| **Retell** | Managed, low latency | $0.055/min infra (no platform fee) | **$0.07 → $0.13–0.31/min** | Best latency ~500–700ms. SOC2/HIPAA bundled. Native GoHighLevel. |
| **Bland** | All-inclusive, high-volume | $0.14 free / $0.12 ($299/mo) / $0.11 ($499/mo) | same (bundled) | Closed stack. Raised prices Dec 2025. ~800ms latency. |
| **Synthflow** | No-code + agency | PAYG ~$0.09/min engine + LLM + telephony | **~$0.15–0.24/min** | Strongest white-label (sub-accounts, Stripe rebilling). Old named tiers are legacy-only. |
| **Vocode** | OSS library | Free self-host; hosted from $25/mo | your provider costs | Dev stalled — deprecation risk. |

### Voice-model layer — *table stakes, shared by everyone*

| Model | Strength | Cost | Latency (TTFB) |
|---|---|---|---|
| **OpenAI gpt-realtime-2** (your default) | speech-to-speech, reasoning + tools in one model | ~$0.06 in + $0.24 out ≈ **$0.30/min** (cached far less) | 280–450ms |
| **ElevenLabs Flash v2.5** | quality/cloning benchmark | ~$0.015/min | ~75ms |
| **Cartesia Sonic 3/3.5** | latency king; ~1/5 ElevenLabs cost | ~$0.006–0.03/min | 40–90ms |
| **Deepgram Aura-2** | cheapest premium TTS | ~$0.0135/min | ~90ms |
| **Rime Mist v2** | cheap, on-prem, pronunciation control | ~$0.012–0.024/min | <200ms |

> Eleven **v3** is the most human model but is NOT for realtime — for agents use
> Flash v2.5. PlayHT/PlayAI is a deprecation risk (Meta acquisition) — avoid.

### Vertical-app layer — *where the money & moats are (enterprise-gated)*

| Player | Vertical | Pricing | Floor |
|---|---|---|---|
| Sierra | CX, F500 | outcome-based | $150K–350K+/yr; $15.8B val |
| Decagon | support | ~$0.99/convo or per-resolution | ~$95K–400K |
| PolyAI | hospitality/banking voice | per-minute custom | ~$100K–150K+/yr |
| Parloa | EU insurance/banking | custom | ~$300K+/yr |
| Regal AI | sales + human handoff | per-minute | custom (closest analog to us) |
| ~~Air.ai~~ | *(cautionary tale)* | $25K–100K + $0.11/min | **defunct** — FTC settlement, $18M judgment |

---

## 3. Where a solo builder can actually win

**Brutal truth:** zero technology moat. Don't compete on voice realism or
latency-ms — that's a treadmill against $500M-funded teams. In order of strength:

1. **Deep vertical CRM/workflow ownership.** Not "answer the call" — *answer it
   AND book the meeting into their CRM AND fire the follow-up.* Switching cost
   lives in the embedded workflow. (Voice-AI resellers churn 15–25%/mo; ~83% of
   churn is controllable via sticky integration.)
2. **Compliance edge you structurally have.** 🔑 OpenAI's Realtime **audio**
   modality is **NOT HIPAA-eligible** in 2026. A self-hosted STT→LLM→TTS pipeline
   with a BAA chain serves healthcare/legal/finance voice agents that Vapi and
   Bland *cannot easily match for audio PHI*. Only self-hosting makes this clean.
3. **Cost arbitrage via tier-switching.** Route cheap cascaded (~$0.03/min) for
   volume, reserve Realtime for premium concierge. You make it a config flag.
4. **White-label with no vendor floor.** Your product, your brand, no per-minute
   reseller rate capping margin. Vapi has no native white-label — that's your gap.
5. **Being unfundably small + specific.** Funded platforms are moving upmarket;
   narrow verticals + SMB-with-deep-integration are wide open.

**Do NOT build here:** voice quality, latency-ms, generic "AI receptionist,"
no-code builders (Vapi/Retell own these), the GoHighLevel wedge (Retell ships it
natively). A horizontal "better Vapi" is suicide.

---

## 4. Pricing tiers — mapped to the engine tiers in code

True marginal cost on a lean cascaded LiveKit stack ≈ **$0.07/min** (agent $0.01
+ telephony $0.01 + LLM $0.0077 + STT $0.0092 + TTS $0.03 + observability $0.01).
OpenAI Realtime ≈ **$0.25–0.30/min** blended — an upcharge, never the default.

### Commercial plans

| Plan | Price | Engine tier (code) | Your cost | Target |
|---|---|---|---|---|
| **Free Trial** | $0, 30–60 min, no card | cascaded (Aura-2 / Rime) | ~$0.07 (you eat it) | prove quality |
| **Starter** | **$99/mo**, 500 min incl, $0.18/min over | `budget` | ~$0.07 | solo / SMB |
| **Pro** | **$399/mo**, 2,500 min incl, $0.15/min over | `premium` (ElevenLabs) | ~$0.08–0.14 | sales teams |
| **Scale / Agency** | **$1,499/mo**, 12,000 min incl, $0.12/min over | `flagship` (Cartesia) + white-label | ~$0.09–0.12 | agencies reselling |
| **Enterprise** | custom annual, $0.09–0.11/min committed | `flagship` + HIPAA/BAA | varies | regulated |
| **Premium Voice add-on** | **+$0.10–0.15/min** on any plan | `balanced` (OpenAI Realtime) | ~$0.30 | concierge calls |

### How the code tiers map (see `dashboard/lib/voiceTiers.ts`)

| Engine tier | Stack (as built in agent.py) | Status |
|---|---|---|
| `free` | Whisper + Llama (Ollama) + Piper | roadmap — not wired |
| `budget` | Deepgram + GPT-4o-mini + Aura-2 | roadmap — not wired |
| `balanced` | OpenAI Realtime (gpt-realtime) | ✅ live (default) |
| `premium` | Silero VAD + gpt-4o-transcribe + gpt-4o + ElevenLabs Flash v2.5 | wired — needs `ELEVENLABS_API_KEY` |
| `flagship` | Silero VAD + gpt-4o-transcribe + gpt-4o + Cartesia Sonic | wired — needs `CARTESIA_API_KEY` |

### Margin math

- Budget/premium retail $0.15–0.20/min on ~$0.07–0.14 cost → **~50–65% gross**.
- Bundled-minute plans ($99–$1,499) → **60–75% blended**.
- Premium Voice add-on works *only* as an upcharge (+$0.10–0.15 over ~$0.30 cost).
- **Agency white-label stacks to 70–85%+** — break-even ~9 clients; ~50 clients
  ≈ $14,850/mo at ~83% margin. This is where the real money is.
- **Telephony lever:** default Twilio; offer BYO-SIP/Telnyx (~$0.005 vs $0.014/min)
  on Pro+ to protect margin.
- **Outcome SKU (later):** $15–30 per booked meeting / $5–15 per qualified lead.
  Highest economics but transfers delivery risk to you — only when you control
  list quality.

---

## 5. Growth roadmap — prioritized

### Move 1 — Pick ONE vertical, own the end-to-end workflow
Choose a phone-heavy SMB niche where outbound is painful and CRM integration is
hard (dental, HVAC, law, real-estate brokerage, solar). The agent must *book into
their CRM and fire the follow-up*, not just talk. This is the only available moat.

### Move 2 — Validate on Retell, migrate to self-hosted at scale
Below ~10k min/mo, buying beats self-hosting once you price your own time.
Self-hosting wins at ~50k+ min/mo (then 30–50% cheaper). Use Retell to find the
vertical in *hours*, then port the validated workflow to your LiveKit engine.

### Move 3 — Build the compliance + white-label wedge
(a) HIPAA-compliant cascaded pipeline (self-hosted STT-LLM-TTS + BAA chain —
possible *because* you self-host, impossible on OpenAI Realtime audio); charge
$1–2k/mo compliance upcharge. (b) Native white-label: sub-accounts + Stripe
rebilling so agencies resell under their brand with no per-minute floor.

---

## Technical gaps to close (engineering backlog)

These are the concrete code items that unlock the strategy above:

1. **Live-call voice controls pass-through.** Today the rich voice/tone/VAD panel
   only exists on `/test-call` (direct OpenAI). The LiveKit `/live-call` page has
   no controls — settings must travel browser → `/livekit_session` → room
   metadata → agent `build_session()`. Wire this so the new engine is tunable.
2. **Activate premium/flagship.** Drop in `ELEVENLABS_API_KEY` / `CARTESIA_API_KEY`
   to light up the wired-but-dormant tiers. ~5-min change once you have keys.
3. **Cut cascaded LLM cost.** agent.py cascaded tiers use `gpt-4o`; switch the
   budget/premium pipelines to `gpt-4o-mini` to hit the ~$0.07/min target.
4. **Wire the budget tier.** Implement the Deepgram + GPT-4o-mini + Aura-2 cascade
   so high-volume outbound has a genuinely cheap path (not a Balanced fallback).
5. **CRM/calendar tool-calling mid-call.** MCP tools so the agent books meetings
   live — the core of the Move-1 moat.
6. **Real phone (SIP/PSTN).** Telnyx or Twilio trunk + `create_sip_participant()`
   so the same agent dials real numbers. Default Twilio, offer BYO-SIP on Pro+.
7. **Usage metering + billing.** Per-minute metering by tier → Stripe. Required
   before any plan above can be sold.
