<!-- Generated from a 13-agent fact-checked research workflow, June 2026.
     Companion to PRICING_STRATEGY.md (why) and ROADMAP.md (what). This is the HOW:
     run it, wire it, market it. Pricing/legal facts drift - re-verify before acting. -->

# CallCoach – Operating Memo (June 2026)

## 1. How to run it

**Winner: Hybrid – LiveKit Cloud Build (free) for media + one Hetzner VPS for everything else.**
**Runner-up: Full self-host on the same Hetzner box (re-add the livekit container, open UDP 7882).**

The UDP reality: WebRTC media needs public UDP (port 7882). Cloudflared tunnels are HTTP/WS-only and cannot carry it – your current demos work on lucky NAT hole-punching and die when the laptop sleeps. Railway (despite its restored free plan) and Render have no public UDP ingress at all. The hybrid sidesteps UDP entirely: LiveKit Cloud handles media with built-in TURN/TLS and global edge, and your Agents worker connects **outbound** via WebSocket – zero inbound ports, runs anywhere.

**(a) Demo stage – ~$9/mo total:**
- Hetzner CPX22 (US Ashburn, 2 vCPU/4GB, ~$9/mo) running Postgres + FastAPI + Next.js + Agents worker via your existing compose, minus the livekit service. US region matters – your verticals are US businesses and the worker round-trips to OpenAI US servers. Caddy on 443 for TLS.
- LiveKit Cloud Build: $0, no card. 5,000 participant min/mo = ~2,500 call-minutes (~40h talk) since agent + caller = 2 participants. Hard cap, fails closed – no surprise bills. Includes 1,000 SIP minutes + 1 free phone number, so PSTN is pre-staged.
- Retire cloudflared this week. A dead demo kills every marketing channel downstream.

**(b) First 5 customers – $9–60/mo:**
Same architecture until you approach the 2,500 call-min/mo cap. Then pick: LiveKit Ship at $50/mo (total ~$60/mo, zero migration, keeps edge/TURN/SIP) or self-host livekit + livekit-sip on the Hetzner box (total ~$9–15/mo, you own TURN/TLS, certs, and the 10–20% of corporate-network prospects that need it). The switch is a LIVEKIT_URL change either way – defer the decision for free. At this stage OpenAI Realtime/Deepgram per-minute spend dwarfs infra anyway.

## 2. APIs to connect, in order

1. **PSTN – Telnyx Elastic SIP into LiveKit SIP.** Browser-only calls are a demo, not an outbound sales product. Telnyx is ~30–50% cheaper than Twilio PAYG (~$0.005/min outbound, ~$1/mo per number; 1,000 dial-minutes ≈ $6/mo) and has a first-party LiveKit config guide. Start on LiveKit Cloud's included 1,000 SIP minutes. Note: `livekit-server --dev` does not include SIP – it's a separate service if you self-host later.
2. **Calendar – Cal.com API v2 (hosted free plan).** Two calls – GET /v2/slots, POST /v2/bookings – give the agent mid-call booking, the single biggest wow in a demo. Customers connect their own Google Calendar to Cal.com, so you skip Google's sensitive-scope OAuth review (weeks) and the 2026 Calendar API overage billing.
3. **Follow-up email – Resend (same sprint as #2).** 3,000 emails/mo free, permanent; SendGrid killed its free tier in 2025. One POST on call-end: "agent booked the meeting and the prospect had a recap email before hanging up" is the pitch that closes SMBs. Kick off Telnyx 10DLC paperwork now ($4.50 brand + ~$15 vetting + ~$10/mo campaign; surcharges now ~$0.0035–0.0045/SMS) – approval lags weeks, but don't block on SMS.
4. **CRM – HubSpot free CRM via private apps.** $0, 100 req/10s, best docs; push calls/transcripts/outcomes onto Contacts. CRM-less dental/HVAC offices get onboarded onto free HubSpot – your "deep CRM integration" moat, demoable at $0. GoHighLevel marketplace app is integration #2 here – it's distribution for your verticals, but budget for the announced 15% revenue share and OAuth review friction.
5. **Enrichment – Hunter.io free tier.** 50 credits/mo, API included, fills/verifies emails on CSV upload – enough for pilots dialing customer-provided lists. (Correction to earlier research: Apollo's free plan does include basic API access, but only 5 mobile credits/mo – it becomes the paid phone-number upgrade at $49–79/mo once a customer needs sourced dials, not before.)
6. **Payments – Stripe Payment Links.** 2.9% + 30¢, no monthly fee, one webhook (checkout.session.completed) flips the portal flag. Skip Stripe Billing (0.7% of volume) until metered per-minute pricing actually exists.

## 3. Marketing system

**The legal line first.** The FCC's Feb 2024 ruling makes AI voices "artificial" under the TCPA: any AI-voice call to a **cell phone** needs prior express consent – $500–1,500 per call, strict liability, no cap, and there is **no B2B exemption** for wireless numbers. State mini-TCPAs go further (Texas SB 140: up to $5,000/violation, AI disclosure within 30 seconds; Florida FTSA requires written consent referencing AI). So: **the AI never cold-calls unscreened lists. Ever.** The compliant dogfood plays are all inbound or consented:
- **Embedded browser demo** on the landing page – caller-initiated = consent by definition. This already works in your stack.
- **Dial-in demo line** ("call our AI") on the free LiveKit Cloud number – same logic, the RingCentral/Bland pattern.
- **Founder hand-dials** (human B2B cold calls are legal), then offers "want my AI to call you right now?" – invited transfer = consent, and the wow moment is the demo.
- **AI calls to warm signups only** – waitlist entries who explicitly opted into a call.
- If you ever automate outbound: verified business landlines only (line-type lookup ~$0.008/number, drop all wireless), DNC scrub, 8am–9pm, AI disclosure in sentence one, geo-fence away from TX/FL/WA/MD/OK.

**Week 1 (~$9 spend):** (1) Move to the hybrid architecture – always-on demo is the real week-1 marketing task. (2) Ship callcoach.live on Vercel Hobby (free) – Next.js you already write daily – with the browser demo embedded, no signup before the wow; waitlist captures straight into your own CRM. Demo runs OpenAI Realtime tier (ElevenLabs is broken – don't showcase it). (3) Pick HVAC/home services over dental: dental has 15+ AI-receptionist vendors and pitched-out owners; HVAC misses 30–40% of peak-season calls at $3–10k per lost job. (4) Join 5–10 HVAC Facebook groups/forums and lurk. (5) First LinkedIn post from your personal profile – sub-90-second captioned demo clip.

**Month 1 (<$15/mo):** Founder hand-dials 20–30 HVAC offices/day with the live-AI-demo close. Stand up the dial-in demo number. Recruit 3–5 free design partners for testimonials + call data (seeds the flywheel moat). 3 LinkedIn video posts/week. Batch-submit to free AI directories one afternoon (LLM-visibility play, not traffic).

**Month 3:** Product Hunt + Show HN same week, fed by the warmed audience – expect ~1,500 visits and a backlink, not customers; the HN angle is "solo dev, self-hosted LiveKit, compliance built in," and the inevitable TCPA thread becomes your pitch. Sign 2–3 GoHighLevel-ecosystem agencies on no-minimum white-label pilots (competitors demand 5–10 clients in 3–6 months) – but only after consent capture, line-type screening, DNC scrub, and disclosure scripts are in the product, because platform liability for customers' illegal calls is real. Publish case study #1 with pilot numbers and 10–20 hand-crafted data pages from real call data – no templated pSEO (Google's May 2026 update is deindexing it at −40–90%).

**Channels worth it in 2026:** vertical Facebook groups/trade forums (primary, where customers actually are), LinkedIn founder video (compounding, double-duty for agency scouting), GHL agency white-label (month 2–3 multiplier). PH/HN are credibility events, not channels.

## 4. Top 5 risks

1. **TCPA/state-law tail risk** – one bad outbound campaign (yours or an agency customer's) is $500–5,000 per call with an active plaintiff bar; compliance guardrails must ship before any agency onboarding.
2. **Demo reliability** – every channel funnels into a live call; until the laptop-and-tunnel setup is retired, a silent demo to a prospect behind corporate NAT torches the funnel.
3. **Vertical saturation/fatigue** – dental is pitched out; even HVAC has funded competitors with content teams, and GHL's native Voice AI ($0.026/min) sets a floor you must beat on quality.
4. **Platform dependence** – LiveKit Cloud free tier fails closed at 2,500 call-min/mo and its terms can change; keep the self-host path tested so the LIVEKIT_URL escape hatch stays real.
5. **Solo-builder timeline** – realistic 2026 data says 6–9 months from launch to stable revenue, not 90 days; per-minute AI costs on free pilots burn cash before Stripe links ever fire.
