"""LiveKit Agents provider — dispatches an agent into a room and joins the lead via SIP.

Two ways a call reaches the worker:
  - Browser test call: the dashboard asks for a join token (see calls.py
    /v1/calls/livekit_session). We create the room, dispatch the worker, and mint
    a token so the browser can join the SAME room over WebRTC.
  - Real phone call: real outbound PSTN dialing requires a SIP trunk linked to
    your LiveKit project (Twilio SIP, Telnyx, etc.). create_sip_participant() then
    pulls the lead's phone number into the room. Stubbed at the bottom for later.

Webhook events are posted back by the worker to /v1/webhooks/livekit.
"""
from __future__ import annotations
import json
from typing import Any

from livekit import api  # livekit-api SDK

from ..config import settings
from ..models import Call, Lead
from ..schemas import WebhookEvent
from .voice_provider import VoiceProvider


def _http_url(ws_url: str) -> str:
    """LiveKitAPI wants http(s); our config stores ws(s)."""
    return ws_url.replace("wss://", "https://").replace("ws://", "http://")


def resolve_tier(lead: Lead) -> str:
    """Per-lead override wins; otherwise the account default."""
    return (lead.voice_tier or settings.default_voice_tier or "balanced").lower()


class LiveKitProvider(VoiceProvider):
    name = "livekit"

    def _lk(self) -> "api.LiveKitAPI":
        return api.LiveKitAPI(
            url=_http_url(settings.livekit_url),
            api_key=settings.livekit_api_key,
            api_secret=settings.livekit_api_secret,
        )

    def _metadata(
        self, lead: Lead, call: Call, script_hint: str | None, voice: str | None = None,
        tier: str | None = None,
    ) -> str:
        return json.dumps({
            "lead": {
                "id": str(lead.id),
                "name": lead.name,
                "company": lead.company,
                "phone": lead.phone,
                "notes": lead.notes,
            },
            "call_id": str(call.id),
            "script_hint": script_hint,
            # Per-call tier override (from the Live-call picker) wins over the lead's.
            "voice_tier": (tier or resolve_tier(lead)),
            "voice": voice,   # per-call voice override (applies to Realtime tier)
        })

    async def ensure_room_and_agent(
        self, lead: Lead, call: Call, script_hint: str | None, voice: str | None = None,
        tier: str | None = None,
    ) -> str:
        """Create the room (idempotent) and dispatch the worker into it.

        Returns the room name, which we also store as provider_call_id so the
        worker's webhook can be matched back to this call.
        """
        room_name = f"sales-{call.id}"
        if settings.dry_run:
            return room_name

        lk = self._lk()
        try:
            await lk.room.create_room(api.CreateRoomRequest(name=room_name))
        except Exception:
            # Room may already exist (token requested twice) — that's fine.
            pass

        await lk.agent_dispatch.create_dispatch(
            api.CreateAgentDispatchRequest(
                room=room_name,
                agent_name="sales-agent",
                metadata=self._metadata(lead, call, script_hint, voice, tier),
            )
        )
        return room_name

    def browser_token(self, room_name: str, lead: Lead, call: Call) -> str:
        """Mint a short-lived join token for the browser participant."""
        return (
            api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
            .with_identity(f"user-{call.id}")
            .with_name(lead.name or "Tester")
            .with_grants(
                api.VideoGrants(
                    room_join=True,
                    room=room_name,
                    can_publish=True,
                    can_subscribe=True,
                )
            )
            .to_jwt()
        )

    async def place_call(self, lead: Lead, call: Call, script_hint: str | None) -> str:
        """Generic entry used by /v1/calls/trigger. Same as ensure_room_and_agent.

        For a real phone call this is also where create_sip_participant() would
        fire to dial the lead into the room.
        """
        return await self.ensure_room_and_agent(lead, call, script_hint)

    def parse_webhook(self, headers: dict[str, str], body: dict[str, Any]) -> WebhookEvent:
        # The voice-agent worker posts our normalized shape directly.
        return WebhookEvent(
            provider="livekit",
            provider_call_id=body.get("provider_call_id", ""),
            event=body.get("event", "call.ended"),
            status=body.get("status"),
            outcome=body.get("outcome"),
            transcript=body.get("transcript"),
            summary=body.get("summary"),
            raw=body,
        )
