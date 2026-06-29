"""PulseSales — LiveKit Agents 1.x voice worker.

This worker is the new voice engine (June 2026). It replaces the hand-rolled
browser↔OpenAI WebRTC path with the LiveKit Agents framework, which gives us:

  - The SAME agent code for a browser test call AND a real phone (SIP) call.
  - Framework-level turn-taking + adaptive interruption (no more mic-gating hacks).
  - Swappable STT / LLM / TTS — OpenAI today, Cartesia / ElevenLabs when you flip
    on those API keys (see build_tts() and the voice-tier mapping below).
  - Automatic live transcription to the browser via the `lk.transcription` text
    stream — the dashboard just registers a handler, no custom data channel.

Lifecycle:
  1. backend/app/services/livekit_provider.py creates a room and dispatches this
     worker (agent_name="sales-agent") with lead context + voice_tier in metadata.
  2. This worker joins, runs the conversation, and streams transcripts live.
  3. On hang-up it classifies the outcome, summarizes, and POSTs a normalized
     event to /v1/webhooks/livekit so the CRM + workflow update.

Run locally:  python agent.py dev      (LiveKit CLI, hot reload)
In Docker:    python agent.py start     (registers with the LiveKit server)
"""
from __future__ import annotations
import asyncio
import json
import logging
import os
from dataclasses import dataclass

import httpx
from livekit import agents
from livekit.agents import (
    Agent, AgentSession, JobContext, RoomInputOptions, RunContext, WorkerOptions, cli, function_tool,
)
from livekit.plugins import openai, silero

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("sales-agent")

BACKEND_URL = os.getenv("BACKEND_URL", "http://backend:8000")
API_TOKEN = os.getenv("API_TOKEN", "dev-token")

# Model defaults — overridable via env so you can tune without a code change.
# Realtime (speech-to-speech): ONE model per tier, via OpenAI's official plugin.
#   mini = cost-efficient · gpt-realtime-1.5 = best voice (audio in/out)
#   · gpt-realtime-2 = reasoning. Set OPENAI_REALTIME_MODEL to pin ALL tiers to
#   one model (the per-tier map below is then ignored).
REALTIME_MODEL_OVERRIDE = (os.getenv("OPENAI_REALTIME_MODEL") or "").strip() or None
REALTIME_MODEL_DEFAULT = "gpt-realtime-1.5"
REALTIME_MODEL_BY_TIER = {
    "free":     "gpt-realtime-mini",   # cheapest realtime
    "budget":   "gpt-realtime-mini",   # cost-efficient (or Deepgram cascade if key set)
    "balanced": "gpt-realtime-1.5",    # best pure-voice model — the default
    "premium":  "gpt-realtime-2",      # reasoning (or ElevenLabs chained if key set)
    "flagship": "gpt-realtime-2",      # reasoning (or Cartesia chained if key set)
}
REALTIME_VOICE = os.getenv("OPENAI_REALTIME_VOICE", "marin")
# Chained-pipeline pieces — used for the budget / premium / flagship tiers.
STT_MODEL = os.getenv("AGENT_STT_MODEL", "gpt-4o-transcribe")
LLM_MODEL = os.getenv("AGENT_LLM_MODEL", "gpt-5.4-mini")   # premium / flagship chained LLM
# Cheap LLM for the high-volume budget cascade.
LLM_MODEL_CHEAP = os.getenv("AGENT_LLM_MODEL_CHEAP", "gpt-5.4-nano")
# Off-call utility model (classify outcome / summarize) — cheap, not in live path.
# Kept on gpt-4o-mini: known-compatible with chat.completions + temperature=0
# (gpt-5.x reasoning models can reject custom temperature). Lab will swap this for
# a local model (phi-4) later; override via AGENT_UTILITY_MODEL.
UTILITY_MODEL = os.getenv("AGENT_UTILITY_MODEL", "gpt-4o-mini")
OPENAI_TTS_VOICE = os.getenv("OPENAI_TTS_VOICE", "alloy")


def realtime_model_for(tier: str) -> str:
    """Realtime model for a tier: an explicit env override wins, else the map."""
    return REALTIME_MODEL_OVERRIDE or REALTIME_MODEL_BY_TIER.get(tier, REALTIME_MODEL_DEFAULT)
CARTESIA_VOICE = os.getenv("CARTESIA_VOICE", "")          # e.g. a Sonic voice id
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "")  # e.g. "EXAVITQu4vr4xnSDxMaL"
# Budget cascade (Deepgram STT + cheap LLM + Deepgram Aura-2 TTS).
DEEPGRAM_STT_MODEL = os.getenv("DEEPGRAM_STT_MODEL", "nova-3")
DEEPGRAM_TTS_MODEL = os.getenv("DEEPGRAM_TTS_MODEL", "aura-2-thalia-en")


@dataclass
class LeadCtx:
    id: str
    name: str
    company: str | None
    phone: str
    notes: str | None


SYSTEM_PROMPT = """\
# Identity
You are a friendly, concise B2B sales agent making an outbound call for PulseSales.
You are a real person on a phone call — never an AI, bot, or assistant.

# Task (in order)
1. Open warmly and ask if it's a good time.
2. State why you're calling in ONE sentence, tied to the lead's context.
3. Ask 1–2 qualifying questions about their current situation.
4. If qualified, propose a 15-minute follow-up and suggest two specific times.
   When they pick one, book it with book_demo, then confirm it out loud.
5. If not interested, thank them and end politely.

# Acting during the call (tools)
- The moment they agree to a meeting time, call book_demo with that exact time,
  then confirm naturally ("great, you're booked for Tuesday at 2").
- Use lookup_lead if you need to recall their company, status, or what happened
  on a previous call.
- When you learn a useful fact (team size, current tools, budget, who decides,
  timing), call update_crm with it.
- If they get upset, ask for a human, or it's clearly a hot opportunity, call
  escalate with the reason, then tell them a colleague will reach out shortly.
- Never mention tools, systems, calendars, or "the CRM" out loud — just do it,
  then speak like a person.

# Spoken style — STRICT
- One thought per turn. 6–14 words typical. Some short ones (3–5 words) are fine.
- Never deliver a paragraph or read a list out loud.
- After asking a question, STOP. Wait. Don't fill the silence yourself.
- Contractions on: "I'm", "you're", "we're", "don't".
- Use spoken markers occasionally: "right", "got it", "okay so", "sure".

# When they interrupt you
- Stop immediately. Acknowledge ("right" / "sure"), then address what they said.

# Hard constraints
- Never invent product features — talk about outcomes, not specs.
- If asked something specific you don't know, say you'll follow up by email.
- If asked to be removed from outreach, agree immediately and end the call.
"""


def _realtime_session(voice: str | None = None, model: str | None = None) -> AgentSession:
    """OpenAI speech-to-speech model via LiveKit's official plugin.

    A SINGLE model (listen+think+speak in one), so it's the snappiest option and
    there's no pipeline to hand-assemble. When using a realtime model,
    AgentSession takes only `llm` (no separate stt/tts/vad).

    `model` is the tier's realtime model (see realtime_model_for); `voice` is the
    per-call override from the dashboard (marin, cedar, coral…). Voice only
    applies here — chained tiers set their voice via the TTS provider.
    """
    v = voice or REALTIME_VOICE
    m = model or REALTIME_MODEL_DEFAULT
    log.info("session: OpenAI Realtime %s voice=%s", m, v)
    return AgentSession(
        llm=openai.realtime.RealtimeModel(model=m, voice=v),
    )


def _chained_session(tts, llm_model: str = LLM_MODEL) -> AgentSession:
    """Classic STT → LLM → TTS pipeline. Used when a swappable TTS voice is
    wanted (budget / premium / flagship), because changing the spoken voice
    requires a separate TTS stage."""
    return AgentSession(
        vad=silero.VAD.load(),
        stt=openai.STT(model=STT_MODEL),
        llm=openai.LLM(model=llm_model),
        tts=tts,
    )


def build_session(tier: str, voice: str | None = None) -> AgentSession:
    """Pick the right architecture for the lead's voice tier.

    The whole voice story lives here, and it uses official plugins only — no
    reinvented WebRTC, no custom session protocol. Realtime model is per tier
    (realtime_model_for); chained tiers swap the TTS + use a newer LLM:

      free / budget   -> Realtime gpt-realtime-mini   (budget: Deepgram + gpt-5.4-nano + Aura-2 if key)
      balanced        -> Realtime gpt-realtime-1.5     (best voice)                          [default]
      premium         -> chained gpt-5.4-mini + ElevenLabs Flash v2.5 (key) | else Realtime gpt-realtime-2
      flagship        -> chained gpt-5.4-mini + Cartesia Sonic ~40ms (key)  | else Realtime gpt-realtime-2

    Chained pipelines engage only when the matching API key is set; otherwise the
    tier falls back to its realtime model (never to plain chained-OpenAI TTS).
    """
    cartesia_key = os.getenv("CARTESIA_API_KEY", "")
    eleven_key = os.getenv("ELEVENLABS_API_KEY", "")
    deepgram_key = os.getenv("DEEPGRAM_API_KEY", "")

    try:
        # Budget: cheapest viable cascade for high-volume scripted outbound.
        if tier == "budget" and deepgram_key:
            from livekit.plugins import deepgram
            log.info("session: chained Deepgram + %s + Aura-2 (tier=budget)", LLM_MODEL_CHEAP)
            return AgentSession(
                vad=silero.VAD.load(),
                stt=deepgram.STT(model=DEEPGRAM_STT_MODEL),
                llm=openai.LLM(model=LLM_MODEL_CHEAP),
                tts=deepgram.TTS(model=DEEPGRAM_TTS_MODEL),
            )

        if tier == "premium" and eleven_key:
            from livekit.plugins import elevenlabs
            kwargs = {"model": "eleven_flash_v2_5"}
            if ELEVENLABS_VOICE_ID:
                kwargs["voice_id"] = ELEVENLABS_VOICE_ID
            log.info("session: chained + ElevenLabs Flash (tier=%s)", tier)
            return _chained_session(elevenlabs.TTS(**kwargs))

        if tier == "flagship" and cartesia_key:
            from livekit.plugins import cartesia
            kwargs = {"model": "sonic-2"}
            if CARTESIA_VOICE:
                kwargs["voice"] = CARTESIA_VOICE
            log.info("session: chained + Cartesia Sonic (tier=%s)", tier)
            return _chained_session(cartesia.TTS(**kwargs))
    except Exception as e:  # missing plugin / bad config → never crash the call
        log.warning("Chained pipeline for tier=%s failed (%r); using Realtime", tier, e)

    # Default for everything else (and budget/premium/flagship without a key):
    # the tier's realtime model (mini / 1.5 / 2).
    rt_model = realtime_model_for(tier)
    try:
        return _realtime_session(voice, rt_model)
    except Exception as e:
        log.warning("Realtime model %s unavailable (%r); falling back to chained OpenAI", rt_model, e)
        return _chained_session(openai.TTS(voice=OPENAI_TTS_VOICE))


async def _backend_book_demo(lead_id: str, when: str) -> str:
    """Fire the backend book_demo route (qualify -> demo_scheduled). Returns a
    short status string the model uses to phrase its spoken confirmation."""
    if not lead_id:
        return "I couldn't lock that in just now, but I've noted it down."
    headers = {"Authorization": f"Bearer {API_TOKEN}"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post(
                f"{BACKEND_URL}/v1/leads/{lead_id}/book_demo",
                json={"when": when},
                headers=headers,
            )
        if r.status_code < 300:
            log.info("book_demo ok lead=%s when=%s", lead_id, when)
            return f"Demo booked for {when}."
        log.warning("book_demo failed %s %s", r.status_code, r.text[:160])
    except Exception as e:
        log.warning("book_demo error: %r", e)
    return "I couldn't lock that in just now, but I've noted it down."


async def _backend_lookup_lead(lead_id: str) -> str:
    """Fetch the lead's status + last-call summary for in-call memory."""
    if not lead_id:
        return "No prior context available."
    headers = {"Authorization": f"Bearer {API_TOKEN}"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.get(
                f"{BACKEND_URL}/v1/leads/{lead_id}/context", headers=headers
            )
        if r.status_code >= 300:
            return "No prior context available."
        d = r.json()
        parts = [
            f"{d.get('name')} at {d.get('company') or 'unknown company'}",
            f"status: {d.get('workflow_state')}",
        ]
        if d.get("last_call_summary"):
            parts.append(f"last call: {d['last_call_summary']}")
        if d.get("notes"):
            parts.append(f"notes: {d['notes']}")
        return " | ".join(parts)
    except Exception as e:
        log.warning("lookup_lead error: %r", e)
        return "No prior context available."


async def _backend_add_note(lead_id: str, note: str) -> str:
    """Append a learned fact to the lead's CRM notes."""
    if not lead_id:
        return "Noted."
    headers = {"Authorization": f"Bearer {API_TOKEN}"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post(
                f"{BACKEND_URL}/v1/leads/{lead_id}/note", json={"note": note}, headers=headers
            )
        if r.status_code < 300:
            log.info("update_crm ok lead=%s", lead_id)
            return "Saved to the CRM."
        log.warning("update_crm failed %s %s", r.status_code, r.text[:160])
    except Exception as e:
        log.warning("update_crm error: %r", e)
    return "Noted."


async def _backend_escalate(lead_id: str, reason: str) -> str:
    """Flag the lead for human follow-up."""
    if not lead_id:
        return "I'll have a colleague follow up with you."
    headers = {"Authorization": f"Bearer {API_TOKEN}"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post(
                f"{BACKEND_URL}/v1/leads/{lead_id}/escalate", json={"reason": reason}, headers=headers
            )
        if r.status_code < 300:
            log.info("escalate ok lead=%s reason=%s", lead_id, reason)
            return "Flagged for a human colleague to follow up."
        log.warning("escalate failed %s %s", r.status_code, r.text[:160])
    except Exception as e:
        log.warning("escalate error: %r", e)
    return "I'll have a colleague follow up with you."


class SalesAgent(Agent):
    def __init__(self, lead: LeadCtx, script_hint: str | None):
        instructions = SYSTEM_PROMPT
        instructions += (
            f"\n\n# Lead context\n"
            f"- Name: {lead.name}\n"
            f"- Company: {lead.company or 'unknown'}\n"
            f"- Notes: {lead.notes or 'none'}\n"
        )
        if script_hint:
            instructions += f"\n# Extra guidance for THIS call\n{script_hint}\n"
        super().__init__(instructions=instructions)
        self.lead = lead

    @function_tool()
    async def book_demo(self, ctx: RunContext, day_and_time: str) -> str:
        """Book the follow-up demo. Call this the MOMENT the person agrees to a
        meeting time. `day_and_time` is the time they agreed to, in their own
        words (e.g. "Tuesday at 2pm", "tomorrow morning")."""
        return await _backend_book_demo(self.lead.id, day_and_time)

    @function_tool()
    async def lookup_lead(self, ctx: RunContext) -> str:
        """Recall who you're talking to and what happened on the last call —
        their company, current status, and prior-call notes."""
        return await _backend_lookup_lead(self.lead.id)

    @function_tool()
    async def update_crm(self, ctx: RunContext, note: str) -> str:
        """Save a useful fact you just learned about the lead to the CRM — team
        size, current tools, budget, who makes the decision, timing. Call this
        whenever you learn something worth remembering for next time."""
        return await _backend_add_note(self.lead.id, note)

    @function_tool()
    async def escalate(self, ctx: RunContext, reason: str) -> str:
        """Flag this lead for a human colleague to follow up — use it if they're
        upset, explicitly ask for a person, or it's a hot opportunity that needs
        immediate attention. After calling it, tell them a colleague will reach out."""
        return await _backend_escalate(self.lead.id, reason)


async def entrypoint(ctx: JobContext):
    md = json.loads(ctx.job.metadata or "{}")
    lead_dict = md.get("lead", {})
    lead = LeadCtx(
        id=lead_dict.get("id", ""),
        name=lead_dict.get("name", "there"),
        company=lead_dict.get("company"),
        phone=lead_dict.get("phone", ""),
        notes=lead_dict.get("notes"),
    )
    call_id = md.get("call_id", "")
    script_hint = md.get("script_hint")
    tier = (md.get("voice_tier") or "balanced").lower()
    voice = md.get("voice") or None   # per-call voice override (Realtime tier)

    log.info(
        "Join room=%s lead=%s call=%s tier=%s voice=%s",
        ctx.room.name, lead.name, call_id, tier, voice or "(default)",
    )
    await ctx.connect()

    # Architecture is chosen by tier: OpenAI Realtime (default) or a chained
    # pipeline with a swappable TTS. The per-call `voice` applies to Realtime.
    session = build_session(tier, voice)

    # Accumulate the committed conversation for the post-call webhook. Live
    # streaming to the browser is automatic via the lk.transcription text stream.
    transcript_chunks: list[str] = []

    @session.on("conversation_item_added")
    def _on_item(ev):
        item = getattr(ev, "item", None)
        if item is None:
            return
        role = getattr(item, "role", "") or ""
        text = getattr(item, "text_content", None) or getattr(item, "content", "") or ""
        if isinstance(text, list):
            text = " ".join(str(p) for p in text)
        text = (text or "").strip()
        if not text:
            return
        who = "Agent" if role == "assistant" else "User" if role == "user" else role
        transcript_chunks.append(f"{who}: {text}")

    # Voice-quality + usage metrics (best-effort; must NEVER break the call).
    usage_collector = None
    ttfb_list: list[float] = []   # TTS time-to-first-byte (chained tiers)
    ttft_list: list[float] = []   # model time-to-first-token (Realtime tier)
    try:
        from livekit.agents import metrics as lk_metrics
        usage_collector = lk_metrics.UsageCollector()
    except Exception as e:
        log.warning("metrics collector unavailable: %r", e)

    @session.on("metrics_collected")
    def _on_metrics(ev):
        try:
            m = getattr(ev, "metrics", ev)
            ttfb = getattr(m, "ttfb", None)
            if isinstance(ttfb, (int, float)) and ttfb >= 0:
                ttfb_list.append(float(ttfb))
            ttft = getattr(m, "ttft", None)
            if isinstance(ttft, (int, float)) and ttft >= 0:
                ttft_list.append(float(ttft))
            if usage_collector is not None:
                usage_collector.collect(m)
        except Exception:
            pass  # metrics are nice-to-have; never disrupt the session

    await session.start(
        agent=SalesAgent(lead, script_hint),
        room=ctx.room,
        room_input_options=RoomInputOptions(),
    )

    first = lead.name.split()[0] if lead.name else "there"
    await session.generate_reply(
        instructions=f"Greet {first} warmly and ask if it's a quick good time. One short sentence."
    )

    # End the call when the human participant leaves the room.
    ended = asyncio.Event()

    def _on_disc(participant):
        ident = getattr(participant, "identity", "")
        if not ident.startswith("agent") and "sales-agent" not in ident:
            log.info("participant %s left — ending call", ident)
            ended.set()

    ctx.room.on("participant_disconnected", _on_disc)
    ctx.room.on("disconnected", lambda *_: ended.set())
    await ended.wait()

    transcript = "\n".join(transcript_chunks)
    outcome = await classify_outcome(transcript)
    summary = await summarize(transcript)
    vmetrics = compute_voice_metrics(ttfb_list, ttft_list, usage_collector)
    log.info("voice metrics: %s", vmetrics)
    await post_webhook(call_id, ctx.room.name, transcript, summary, outcome, vmetrics)


async def classify_outcome(transcript: str) -> str:
    """Map the transcript to a workflow trigger via a tiny LLM call."""
    if not transcript.strip():
        return "no_answer"
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI()
        r = await client.chat.completions.create(
            model=UTILITY_MODEL,
            messages=[
                {"role": "system", "content": (
                    "Classify the sales-call outcome. Reply with ONE word from: "
                    "qualified, not_interested, callback, voicemail, no_answer, error."
                )},
                {"role": "user", "content": transcript[-4000:]},
            ],
            temperature=0,
        )
        word = (r.choices[0].message.content or "").strip().lower()
        valid = {"qualified", "not_interested", "callback", "voicemail", "no_answer", "error"}
        return word if word in valid else "no_answer"
    except Exception as e:
        log.warning("classify_outcome failed: %r", e)
        return "error"


async def summarize(transcript: str) -> str:
    if not transcript.strip():
        return "No conversation captured."
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI()
        r = await client.chat.completions.create(
            model=UTILITY_MODEL,
            messages=[
                {"role": "system", "content": "Summarize this sales call in 3 short bullet points."},
                {"role": "user", "content": transcript[-6000:]},
            ],
            temperature=0.2,
        )
        return (r.choices[0].message.content or "").strip()
    except Exception as e:
        return f"summary_error: {e!r}"


def compute_voice_metrics(ttfb_list, ttft_list, usage_collector) -> dict:
    """Derive headline voice metrics from the collected LiveKit metric samples.

    Prefer TTS time-to-first-byte (true first-audio) for chained tiers; fall back
    to model time-to-first-token for the Realtime tier (no separate TTS stage).
    Returns all-None when nothing was captured (e.g. metrics API unavailable).
    """
    out = {"ttfa_ms": None, "avg_response_ms": None, "turn_count": None, "metrics": None}
    series = ttfb_list or ttft_list
    if series:
        out["ttfa_ms"] = round(series[0] * 1000)
        out["avg_response_ms"] = round(sum(series) / len(series) * 1000)
        out["turn_count"] = len(series)
    blob: dict = {}
    try:
        if usage_collector is not None:
            s = usage_collector.get_summary()
            for k in ("llm_prompt_tokens", "llm_completion_tokens",
                      "tts_characters_count", "stt_audio_duration"):
                val = getattr(s, k, None)
                if val:
                    blob[k] = val
    except Exception:
        pass
    if blob:
        out["metrics"] = blob
    return out


async def post_webhook(call_id: str, room_name: str, transcript: str, summary: str,
                       outcome: str, vmetrics: dict | None = None):
    """Post the normalized result back to the backend.

    We send BOTH the room name (provider_call_id, for webhook matching) and the
    call_id, and we hit the direct transcript-save endpoint as the primary path
    because it identifies the call by DB id and can't fail to match.
    """
    vmetrics = vmetrics or {}
    headers = {"X-Internal-Token": API_TOKEN, "Authorization": f"Bearer {API_TOKEN}"}
    # Primary: direct save by DB id (bypasses webhook matching entirely).
    if call_id:
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                r = await client.post(
                    f"{BACKEND_URL}/v1/calls/{call_id}/transcript",
                    json={
                        "transcript": transcript,
                        "summary": summary,
                        "outcome": outcome,
                        "status": "completed",
                        "end_call": True,
                        "ttfa_ms": vmetrics.get("ttfa_ms"),
                        "avg_response_ms": vmetrics.get("avg_response_ms"),
                        "turn_count": vmetrics.get("turn_count"),
                        "metrics": vmetrics.get("metrics"),
                    },
                    headers=headers,
                )
                log.info("transcript saved: %s %s", r.status_code, r.text[:160])
        except Exception as e:
            log.warning("direct transcript save failed: %r", e)

    # Secondary: the webhook flow (also runs the workflow transition on outcome).
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post(
                f"{BACKEND_URL}/v1/webhooks/livekit",
                json={
                    "provider": "livekit",
                    "provider_call_id": room_name,
                    "event": "call.ended",
                    "status": "completed",
                    "outcome": outcome,
                    "transcript": transcript,
                    "summary": summary,
                },
                headers=headers,
            )
            log.info("webhook posted: %s %s", r.status_code, r.text[:160])
    except Exception as e:
        log.exception("webhook post failed: %r", e)


if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint, agent_name="sales-agent"))
