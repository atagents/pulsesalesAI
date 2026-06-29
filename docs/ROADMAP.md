# PulseSales — Product Roadmap

> Companion to `docs/PRICING_STRATEGY.md` (the *why*) and
> `docs/VOICE_ENGINE_LIVEKIT.md` (the *how*). This is the *what-next*, sequenced.

**Vision:** the deeply-integrated, done-for-you AI sales caller for ONE vertical —
it doesn't just talk, it books the meeting into the client's CRM and gets smarter
with every call.

---

## Guiding principles (read before adding anything)

1. **Validate before you build infrastructure.** Talk to real prospects in one
   vertical first. Don't build billing/multi-tenant before a paying "yes".
2. **Voice quality is table stakes, not a moat.** You rent the same models as
   Vapi/Retell. Never compete there. Win on workflow + data + compliance.
3. **The moats are three:** (a) deep vertical CRM/workflow ownership,
   (b) the **data flywheel** (calls → playbook → smarter calls), (c) compliance +
   white-label the funded players can't easily match.
4. **Buy to validate, self-host to scale.** Below ~10k min/mo, a bought platform
   is cheaper. Your self-hosted engine is the margin play at volume.

Legend: **Effort** S (≤1d) · M (a few days) · L (1–2wk+) · **Moat 🛡️** = defensible.

---

## ✅ Done (this build cycle)

- LiveKit Agents voice engine (browser + phone-ready, one codebase)
- Tier-aware voice: Balanced (OpenAI Realtime), Premium (ElevenLabs), Flagship
  (Cartesia), Budget (Deepgram cascade) — 3/4 live, ElevenLabs needs a paid plan
- Live-call voice controls (voice/tone/pace/language/opener) wired to the agent
- Cost cut (gpt-4o-mini for the budget cascade)
- Honest tier metadata + competitive/pricing strategy doc
- Dual-engine UX: **Studio** (advanced) vs **Live call** (simple), fixed Studio 400
- **Auth + roles**: login gate, Admin dashboard vs clean **Customer Portal**,
  API proxy protected (keys safe to expose)

---

## Horizon 1 — Demoable & safe to show  *(now → ~2 weeks)*
Goal: a polished, always-on demo you can put in front of a real prospect.

| Item | Why | Effort | Moat |
|---|---|---|---|
| **Always-on deploy** (Railway/Fly/$6 VPS) + custom domain (`pulsesales.live`) | Stop depending on your laptop + tunnel. Real URL for demos. | M | |
| **Provider voice picker** (Cartesia/Deepgram/ElevenLabs voices in the UI) | Pick premium voices per call, not just via `.env`. | M | |
| **Per-lead memory** | Agent recalls prior calls with this lead ("last time you said…"). Cheap, big trust. Uses call history you already store. | S | 🛡️ |
| **CSV lead import + simple campaign** | Upload a list, queue calls. Core to real use. | M | |
| **Voicemail detection + voicemail drop** | Don't waste a live agent on machines; leave a clean message. | M | |
| **Post-call follow-up draft** (email/SMS) | Auto-draft the next touch from the transcript. | S | |
| **Tech-debt cleanup** | `RoomInputOptions`→`RoomOptions`, dedicated non-dispatching Studio endpoint (kills stray-agent waste), dedupe Studio/Live option lists | S | |

---

## Horizon 2 — Sellable & sticky: the moat  *(after first prospect conversations)*
Goal: the features that make buyers stay. Build once there's real usage/data.

| Item | Why | Effort | Moat |
|---|---|---|---|
| **🌟 Call Coach learning loop** | Nightly job: LLM reviews transcripts by outcome → distills a per-account **playbook** → injects into the next call's prompt → measure qualified-rate. The data flywheel. *(needs call volume to shine.)* | M | 🛡️🛡️ |
| **🌟 MCP tool-calling mid-call** | Agent **books the meeting** + looks up CRM/pricing live. Turns a call into a booked outcome — the Avoca pattern. | L | 🛡️🛡️ |
| **Calendar integration** (Google/Cal.com) | The "book on the call" payoff. | M | 🛡️ |
| **Voice cloning** ("sounds like your rep") | Clone the client's top rep → trust + a sellable upsell. Uses ElevenLabs as a *supplier*. | M | 🛡️ |
| **Analytics dashboard** | Qualified-rate over time, talk-time, objection heatmap, A/B results, cost per tier. Proves ROI to the buyer. | M | |
| **Auto-built objection library** | Mine common objections + winning responses from calls → feed the playbook. | M | 🛡️ |
| **Compliance guardrails** | Recording disclosure, do-not-call / opt-out handling, consent, call-time windows (TCPA). Required to sell to real businesses. | M | 🛡️ |
| **Knowledge base / RAG per account** | Agent answers product questions from the client's docs instead of "I'll follow up." | M | 🛡️ |
| **Warm transfer to a human** | Hand a hot lead to a live rep mid-call. | M | |

---

## Horizon 3 — Scale to a real SaaS  *(only after ~3–5 paying users)*
Goal: turn a validated product into a business. **Do not start here.**

| Item | Why | Effort | Moat |
|---|---|---|---|
| **Multi-tenant accounts** | Real orgs/users; each customer sees only their own leads/calls. | L | |
| **Stripe billing + usage metering** | Per-tier minutes → invoices. Start with a *payment link*, not this. | L | |
| **White-label** (sub-accounts, Stripe rebilling, your-brand) | Agencies resell under their brand — 70–85% margin. Vapi has none. | L | 🛡️🛡️ |
| **HIPAA-compliant cascaded pipeline** (self-hosted STT/LLM/TTS + BAA) | Serve healthcare/legal/finance — OpenAI Realtime *audio* is NOT HIPAA-eligible; only self-hosting can. | L | 🛡️🛡️ |
| **Real phone (SIP/PSTN)** at scale | Telnyx (~$0.005/min) default, BYO-SIP on Pro+. | M | |
| **Multi-agent handoffs** | Qualifier → objection-handler → closer as specialized agents. | L | |
| **Semantic turn detection** | `livekit-plugins-turn-detector` for natural end-of-turn. | S | |
| **Observability** | Call recordings store, error monitoring, per-call cost tracking, alerting. | M | |
| **Internationalization** | Multilingual campaigns (Cartesia/ElevenLabs/Realtime all multilingual). | M | |

---

## Parallel track — Founder productivity (separate from the product)

- **Hermes as your ops copilot** (MIT, ~2-min install): Telegram-accessible,
  MCP'd to your CRM — daily briefings, pipeline reviews, drafts outreach *for you*.
  Also a live blueprint for the Call Coach loop before you clone its ideas.

---

## Moat scorecard (where to spend your scarce time)

| Defensible (🛡️ — spend here) | Table stakes (match, don't over-invest) |
|---|---|
| Call Coach data flywheel | Voice quality / latency |
| MCP book-on-the-call + CRM depth | No-code builder (Vapi/Retell own it) |
| Per-lead + per-account memory | Generic "AI receptionist" |
| Compliance (HIPAA) + white-label | GoHighLevel integration (commoditized) |
| Vertical-specific playbook & KB | Another "better Vapi" |

---

## Recommended next 3 builds
1. **Always-on deploy + domain** (Horizon 1) — makes everything else demoable.
2. **Call Coach loop** (Horizon 2) — the flywheel; ~200 lines on data you already have.
3. **MCP book-on-the-call** (Horizon 2) — the single feature that turns "nice demo"
   into "businesses pay for this."

Everything above is sequenced so you never build infrastructure ahead of demand.
Revisit this doc whenever a shiny new idea shows up — does it serve a 🛡️ column?
