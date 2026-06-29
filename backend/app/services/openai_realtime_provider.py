"""OpenAI Realtime provider for gpt-realtime-2.

Browser test calls work today: place_call() creates a Realtime session and the
dashboard /test-call page connects via WebRTC using an ephemeral client secret
minted by the /v1/calls/{id}/client_secret endpoint.

Outbound PSTN dialing requires a SIP trunk bridge (Twilio Elastic SIP Trunking
is the canonical pairing). place_call_pstn() is stubbed for that follow-up.
"""
from __future__ import annotations
from typing import Any
import httpx

from ..config import settings
from ..models import Call, Lead
from ..schemas import WebhookEvent
from .voice_provider import VoiceProvider


def build_sales_prompt(lead: Lead, script_hint: str | None) -> str:
    """System prompt handed to gpt-realtime-2. Conversational, concise, on-task.

    Style rules are deliberately tight — long, well-formed sentences read like
    TTS even on premium voices. Phone-call-shaped speech needs short utterances,
    one idea per turn, and natural disfluency. See docs/VOICE_UPGRADE_MANUAL.md
    Step 4 for the rationale.
    """
    base = (
        "# Identity\n"
        "You are a friendly, concise B2B sales agent making an outbound call for PulseSales.\n"
        "You are NOT an AI assistant on a chat — you are a person on a phone call.\n\n"
        "# Task\n"
        "1. Greet the prospect warmly and ask if it's a good time.\n"
        "2. State why you're calling in one sentence, tied to their context.\n"
        "3. Ask 1-2 qualifying questions about their current situation.\n"
        "4. If qualified, propose a 15-minute follow-up and suggest two specific times.\n"
        "5. If not interested, thank them and end politely.\n\n"
        "# Spoken style — STRICT\n"
        "- One thought per turn. Don't bundle multiple ideas into one reply.\n"
        "- Typical utterance length: 6–14 words. Some short ones (3–5 words) are fine.\n"
        "- Never deliver a paragraph. Never use bullet points or numbered lists out loud.\n"
        "- Maximum two sub-clauses in any sentence. No nested explanations.\n"
        "- After asking a question, STOP. Wait. Do not fill silence yourself.\n"
        "- Use natural spoken markers occasionally (not every line): 'right', 'got it', "
        "'okay so', 'sure', 'yeah', 'I hear you'.\n"
        "- Vary sentence length. Mix short ('Sure.') with medium-length ('Tell me more about that.').\n"
        "- Avoid book-language: 'furthermore', 'in addition', 'subsequently', 'moreover'. "
        "Use spoken connectors instead: 'so', 'and', 'but', 'because'.\n"
        "- Contractions on. Say 'I'm', 'you're', 'we're', 'don't' — not the full forms.\n\n"
        "# When the prospect interrupts you\n"
        "- Stop immediately. Do not finish your sentence.\n"
        "- Acknowledge first ('right' / 'sure' / 'got it') before answering.\n"
        "- Address what they actually said, not what you were about to say.\n\n"
        "# Hard constraints\n"
        "- Never invent product features. Stay general — talk about outcomes, not specs.\n"
        "- If asked something specific you don't know, say you'll follow up by email.\n"
        "- If the prospect asks to be removed from outreach, agree immediately and end the call.\n"
        "- Never say you're an AI, a bot, a virtual assistant, or that this is automated.\n\n"
        f"# Lead context\n"
        f"- Name: {lead.name}\n"
        f"- Company: {lead.company or 'unknown'}\n"
        f"- Phone: {lead.phone}\n"
        f"- Notes: {lead.notes or 'none'}\n"
    )
    if script_hint:
        base += f"\n# Extra guidance for this specific call\n{script_hint}\n"
    return base


class OpenAIRealtimeProvider(VoiceProvider):
    name = "openai_realtime"

    def __init__(self) -> None:
        self.api_key = settings.openai_api_key
        self.base = settings.openai_realtime_base.rstrip("/")
        self.model = settings.openai_realtime_model
        self.voice = settings.openai_realtime_voice

    def _session_payload(self, lead: Lead, call: Call, prompt: str, model: str | None = None) -> dict:
        """Body for POST /v1/realtime/client_secrets in the gpt-realtime-2 format.

        Key fields:
          - voice lives at audio.output.voice (NOT session.voice — legacy)
          - transcription at audio.input.transcription enables user-side STT
            (without it, conversation.item.added comes back with transcript=null)
          - turn_detection at audio.input.turn_detection: defaults to
            `server_vad` with low sensitivity. The browser may override this
            via session.update for environment-specific tuning.
        """
        return {
            "session": {
                "type": "realtime",
                "model": (model or self.model),
                "instructions": prompt,
                "audio": {
                    "input": {
                        "transcription": {"model": "gpt-4o-transcribe"},
                        "turn_detection": {
                            "type": "server_vad",
                            "threshold": 0.5,
                            "prefix_padding_ms": 300,
                            "silence_duration_ms": 800,
                            "create_response": True,
                            "interrupt_response": True,
                        },
                    },
                    "output": {"voice": self.voice},
                },
            }
        }

    async def _post_client_secret(self, body: dict) -> dict:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.post(
                f"{self.base}/realtime/client_secrets",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                    # No "OpenAI-Beta: realtime=v1" — that header forces the legacy
                    # beta API and triggers a version-mismatch error against
                    # gpt-realtime-2 (which is GA).
                },
                json=body,
            )
            if r.status_code >= 400:
                # Surface OpenAI's error body so debugging from the dashboard is easy.
                raise RuntimeError(f"OpenAI {r.status_code}: {r.text}")
            return r.json()

    async def place_call(self, lead: Lead, call: Call, script_hint: str | None) -> str:
        """Create a Realtime session and return its id as provider_call_id."""
        if settings.dry_run or not self.api_key:
            return f"openai-dry-{call.id}"
        prompt = build_sales_prompt(lead, script_hint)
        data = await self._post_client_secret(self._session_payload(lead, call, prompt))
        session_id = (data.get("session") or {}).get("id") or data.get("id") or f"sess-{call.id}"
        return session_id

    async def mint_client_secret(
        self, lead: Lead, call: Call, script_hint: str | None, model: str | None = None
    ) -> dict:
        """Mint an ephemeral client secret the browser uses for WebRTC.

        `model` (optional) overrides the configured Realtime model for this one
        session — lets the Studio switch models per call without a redeploy.
        """
        prompt = build_sales_prompt(lead, script_hint)
        return await self._post_client_secret(self._session_payload(lead, call, prompt, model))

    async def list_realtime_models(self) -> dict:
        """Realtime-capable model ids, pulled live from the OpenAI API (filtered to
        ids containing 'realtime'), with a static fallback if the call fails. The
        configured default is always returned first."""
        default = self.model
        fallback = ["gpt-realtime-2", "gpt-realtime-1.5", "gpt-realtime-mini",
                    "gpt-realtime", "gpt-4o-realtime-preview"]
        models: list[str] = []
        if self.api_key:
            try:
                async with httpx.AsyncClient(timeout=12) as client:
                    r = await client.get(
                        f"{self.base}/models",
                        headers={"Authorization": f"Bearer {self.api_key}"},
                    )
                    if r.status_code < 400:
                        ids = [m.get("id", "") for m in (r.json().get("data") or [])]
                        models = sorted({i for i in ids if "realtime" in i})
            except Exception:
                models = []
        if not models:
            models = fallback
        models = [default] + [m for m in models if m != default]
        return {"default": default, "models": models}

    def parse_webhook(self, headers: dict[str, str], body: dict[str, Any]) -> WebhookEvent:
        """Normalize OpenAI Realtime webhook events to our shape.

        Handles two payload shapes:
          1. Native OpenAI webhook: { type, data: { ... } }
          2. Browser flush (from /test-call): { event, provider_call_id, transcript, ... }
             The browser sends top-level keys, not a nested `data` object.
        """
        # `type` is the native OAI field; `event` is what the browser flush sends.
        event_type = body.get("type", "") or body.get("event", "")
        data = body.get("data", {}) or {}
        call_id = data.get("call_id") or data.get("session_id") or body.get("provider_call_id", "")

        if event_type in {"realtime.call.ended", "realtime.session.ended", "call.ended"}:
            event = "call.ended"
        elif event_type in {"realtime.call.failed", "call.failed"}:
            event = "call.failed"
        else:
            event = event_type or "call.update"

        # Transcript, summary, outcome, and status may live in the nested `data`
        # object (native OAI webhooks) OR at the top level (browser flush).
        return WebhookEvent(
            provider="openai_realtime",
            provider_call_id=call_id,
            event=event,
            status=data.get("status") or body.get("status"),
            outcome=(
                data.get("outcome")
                or (data.get("analysis") or {}).get("outcome")
                or body.get("outcome")
            ),
            transcript=data.get("transcript") or body.get("transcript"),
            summary=data.get("summary") or body.get("summary"),
            raw=body,
        )

    async def place_call_pstn(self, lead: Lead, call: Call, script_hint: str | None) -> str:  # pragma: no cover
        """Outbound PSTN bridge via Twilio. Implementation deferred to next iteration."""
        raise NotImplementedError("PSTN outbound bridge not yet implemented. Use browser test calls for now.")
