"""Voice provider adapter interface.

Swap providers by setting VOICE_PROVIDER in .env. Each adapter implements:
  - place_call(lead, call, script_hint) -> provider_call_id
  - parse_webhook(headers, body) -> WebhookEvent
"""
from __future__ import annotations
from abc import ABC, abstractmethod
from typing import Any

from ..config import settings
from ..models import Call, Lead
from ..schemas import WebhookEvent


class VoiceProvider(ABC):
    name: str = "base"

    @abstractmethod
    async def place_call(self, lead: Lead, call: Call, script_hint: str | None) -> str:
        """Initiate the outbound AI call. Returns the provider's call ID."""

    @abstractmethod
    def parse_webhook(self, headers: dict[str, str], body: dict[str, Any]) -> WebhookEvent:
        """Normalize the provider's webhook payload to our shape."""


def get_provider() -> VoiceProvider:
    p = settings.voice_provider.lower()
    if p in ("openai_realtime", "openai-realtime", "openai"):
        from .openai_realtime_provider import OpenAIRealtimeProvider
        return OpenAIRealtimeProvider()
    if p == "livekit":
        from .livekit_provider import LiveKitProvider
        return LiveKitProvider()
    if p == "vapi":
        from .vapi_provider import VapiProvider
        return VapiProvider()
    if p == "dryrun":
        return DryRunProvider()
    if settings.dry_run and not settings.openai_api_key and not settings.vapi_api_key:
        return DryRunProvider()
    return DryRunProvider()


class DryRunProvider(VoiceProvider):
    """No-op provider. Logs the intent, returns a fake ID. Useful for local dev."""
    name = "dryrun"

    async def place_call(self, lead: Lead, call: Call, script_hint: str | None) -> str:
        return f"dry-{call.id}"

    def parse_webhook(self, headers: dict[str, str], body: dict[str, Any]) -> WebhookEvent:
        return WebhookEvent(
            provider="dryrun",
            provider_call_id=body.get("provider_call_id", ""),
            event=body.get("event", "call.ended"),
            status=body.get("status"),
            outcome=body.get("outcome"),
            transcript=body.get("transcript"),
            summary=body.get("summary"),
            raw=body,
        )
