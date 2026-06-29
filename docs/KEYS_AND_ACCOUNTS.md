# Accounts & API Keys — registration checklist

> What to sign up for, in priority order, and exactly which `.env` line each one
> fills. Free tiers unless noted. **Put keys straight into `.env` on the server —
> never into chat.** Full deploy steps: `docs/DEPLOY.md`.

## Phase 1 — needed for the always-on deploy (this week)

| # | Account | Where | Cost | Why |
|---|---|---|---|---|
| 1 | **LiveKit Cloud** | cloud.livekit.io | $0, no card | Media plane: ~2,500 call-min/mo, TURN/TLS, **1 free phone number + 1,000 SIP min** |
| 2 | **Hetzner Cloud** | hetzner.com/cloud | ~$9/mo (CPX22) | The always-on box (no API key — SSH access) |
| 3 | **Domain** `callcoach.live` | Porkbun / Namecheap / Cloudflare | ~$10–15/yr | The real URL (no API key — one DNS A record) |
| 4 | *(existing — ROTATE first)* OpenAI, Deepgram, Cartesia | their consoles | already have | Old keys were exposed in chat → regenerate before prod |

```env
# ── Phase 1: fill these on the server ─────────────────────────────────
LIVEKIT_URL=wss://<project>-<id>.livekit.cloud      # LiveKit Cloud console
LIVEKIT_PUBLIC_URL=wss://<project>-<id>.livekit.cloud
LIVEKIT_API_KEY=                                    # LiveKit Cloud → Settings → Keys
LIVEKIT_API_SECRET=
DOMAIN=callcoach.live

OPENAI_API_KEY=                                     # ROTATED key
DEEPGRAM_API_KEY=                                   # ROTATED key
CARTESIA_API_KEY=                                   # ROTATED key
ELEVENLABS_API_KEY=                                 # optional — needs paid plan (~$5/mo) to work at all

# fresh values for prod (the dev ones were in chat):
ADMIN_PASSWORD=
USER_PASSWORD=
AUTH_SECRET=                                        # any long random string
API_TOKEN=                                          # any long random string
```

## Phase 2 — product integrations (in this order, after deploy works)

| # | Account | Where | Cost | Unlocks |
|---|---|---|---|---|
| 5 | **Telnyx** | telnyx.com | PAYG ~$0.005/min, ~$1/mo per number | Real phone calls (SIP → LiveKit). Start with LiveKit Cloud's included 1,000 SIP min first |
| 6 | **Cal.com** | cal.com | free plan | Agent books meetings **mid-call** (the demo wow) |
| 7 | **Resend** | resend.com | free 3,000 emails/mo | Post-call recap/follow-up email |
| 8 | **HubSpot** | hubspot.com (free CRM → private app) | $0 | CRM sync — push calls/transcripts/outcomes |
| 9 | **Hunter.io** | hunter.io | free 50 credits/mo | Lead enrichment on CSV import |
| 10 | **Stripe** | stripe.com | 2.9% + 30¢ per charge | Payment links when the first customer says yes |

```env
# ── Phase 2: add as each integration lands ────────────────────────────
TELNYX_API_KEY=
CALCOM_API_KEY=
RESEND_API_KEY=
HUBSPOT_ACCESS_TOKEN=                               # HubSpot → Settings → Private apps
HUNTER_API_KEY=
STRIPE_SECRET_KEY=                                  # later; payment links need no key at first
STRIPE_WEBHOOK_SECRET=
```

## MCPs — honest answer

**None needed for this phase.** Everything above is a plain REST API key in
`.env` — the voice agent and backend call them directly; MCP adds nothing here.

MCP becomes relevant later, in exactly two places (both on the roadmap):
1. **Mid-call tool-calling** (Horizon 2) — the agent reaching the CRM/calendar
   live. Even then, LiveKit Agents' native function-tools calling those same
   REST APIs is the simpler first version; MCP is the standardized upgrade.
2. **Hermes ops copilot** (parallel track) — if you set it up, you'd point its
   MCP config at your CRM. Separate from the product.

## Order of operations for tomorrow

1. Rotate the 3 exposed keys (OpenAI / Deepgram / Cartesia) — 10 min
2. LiveKit Cloud account + project + keys — 10 min
3. Hetzner account + CPX22 (Ashburn) + SSH key — 15 min
4. Buy `callcoach.live` + point A record at the box — 10 min
5. Then say the word and we run `docs/DEPLOY.md` together — ~30 min to live
