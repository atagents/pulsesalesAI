# Deploy Runbook — always-on hybrid (~$9/mo)

> Companion to `docs/GROWTH_PLAN.md` (why this architecture won) and
> `docs/KEYS_AND_ACCOUNTS.md` (what to register). Target: kill the
> laptop-and-tunnel setup; get a real URL that never sleeps.

## Architecture

```
Prospect's browser ──HTTPS──▶ Caddy (443, auto-TLS) ──▶ dashboard:3000 ──/api──▶ backend:8000 ──▶ postgres
        │                                                                    │
        │  WebRTC media (audio)                                              │ create room + dispatch
        ▼                                                                    ▼
   LiveKit Cloud  ◀──────────── outbound WebSocket ────────────  voice-agent worker
   (free tier: ~2,500 call-min/mo, TURN/TLS included,           (+ OpenAI / Deepgram /
    1 free phone number + 1,000 SIP min — PSTN pre-staged)        Cartesia APIs)
```

Why hybrid: WebRTC media needs public UDP; cloudflared can't carry it and
Railway/Render have no UDP ingress. LiveKit Cloud takes the media plane
(zero inbound ports — the worker connects *outbound*), one cheap VPS takes
everything else. Self-host escape hatch stays one env var away.

## Step 0 — Security (BEFORE anything goes public)

- [ ] **Rotate ALL API keys** that were ever pasted into chat / shared screens:
      OpenAI, Deepgram, Cartesia, ElevenLabs. Old keys → delete in each console.
- [ ] In production `.env`: fresh random `AUTH_SECRET`, strong `ADMIN_PASSWORD` /
      `USER_PASSWORD` (not the dev ones — they were in chat too), fresh `API_TOKEN`.
- [ ] Never paste keys into chat again — put them straight into `.env` on the box.

## Step 1 — LiveKit Cloud (free, no card)

1. Sign up at https://cloud.livekit.io → create project (e.g. `callcoach`).
2. Settings → Keys → create an API key/secret pair.
3. Note the project URL: `wss://<project>-<id>.livekit.cloud`.
4. You get ~5,000 participant-min/mo (≈2,500 call-min since agent+caller = 2
   participants), 1 free phone number, 1,000 SIP minutes. It **fails closed**
   at the cap — no surprise bills.

In `.env`, all three LiveKit values change:

```env
LIVEKIT_URL=wss://<project>-<id>.livekit.cloud
LIVEKIT_PUBLIC_URL=wss://<project>-<id>.livekit.cloud   # same — browser + server use the cloud
LIVEKIT_API_KEY=<from console>
LIVEKIT_API_SECRET=<from console>
```

## Step 2 — Hetzner VPS (~$9/mo)

1. https://www.hetzner.com/cloud → sign up → new project.
2. Create server: **CPX22** (2 vCPU / 4 GB), location **Ashburn, US** (close to
   OpenAI + your customers), image **Ubuntu 24.04**, add your SSH key.
3. On the box:

```bash
ssh root@<server-ip>
# Docker (official convenience script) + compose plugin
curl -fsSL https://get.docker.com | sh
# Firewall: only SSH + web
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
# Get the code (use a GitHub deploy key or HTTPS token)
git clone https://github.com/atagents/pulsesalesAI.git /opt/pulsesales
cd /opt/pulsesales
cp .env.example .env && nano .env   # fill in everything (see KEYS_AND_ACCOUNTS.md)
```

## Step 3 — Domain + DNS

1. Buy `callcoach.live` (Porkbun/Namecheap/Cloudflare, ~$10–15/yr).
2. DNS: `A` record `@` → `<server-ip>` (and `A` `www` → same, optional).
3. Set in `.env` on the server: `DOMAIN=callcoach.live`.
4. Caddy handles the TLS certificate automatically on first request.

## Step 4 — Launch

```bash
cd /opt/pulsesales
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile voice up -d --build
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile voice logs -f voice-agent
# look for: "registered worker  agent_name=sales-agent  url=wss://…livekit.cloud"
```

Verify:
- [ ] `https://callcoach.live` → login page (padlock = TLS ok)
- [ ] Admin login → Live call → start a call → audio + transcript
- [ ] Customer login → portal works
- [ ] Phone test: open the site from your phone (no tunnel needed anymore!)

## Local dev after this change

| Mode | Command | LiveKit |
|---|---|---|
| **Cloud (recommended)** | `docker compose --profile voice up` | LiveKit Cloud (env URLs) |
| Fully local (offline) | `docker compose --profile voice --profile voice-local up` | local container — set `LIVEKIT_URL=ws://livekit:7880`, `LIVEKIT_PUBLIC_URL=ws://localhost:7880`, key `devkey`/secret `secret` |

## Scaling + escape hatch

- Approaching ~2,500 call-min/mo → either LiveKit Ship ($50/mo, zero migration)
  or self-host livekit + livekit-sip on this same box (UDP 7882 + TURN setup).
  Both are just a `LIVEKIT_URL` change — test the self-host path quarterly so
  the escape hatch stays real.
- Backups: `docker exec pulsesales-postgres-1 pg_dump -U voicesales voicesales > backup.sql`
  (cron it; copy off-box).

## Production hardening (after first demo works)

- [ ] Flip session cookie to `secure: true` (dashboard/app/auth/login/route.ts)
- [ ] `git pull` + rebuild flow documented for updates
- [ ] Uptime monitor (UptimeRobot free) on `https://callcoach.live/login`
- [ ] Postgres backup cron + off-box copy
