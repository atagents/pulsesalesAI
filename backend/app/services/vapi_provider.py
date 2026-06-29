"""Vapi cloud voice provider adapter."""
from __future__ import annotations
from typing import Any
import httpx

from ..config import settings
from ..models import Call, Lead
from ..schemas import WebhookEvent
from .voice_provider import VoiceProvider


VAPI_BASE = "https://api.vapi.ai"


class VapiProvider(VoiceProvider):
    name = "vapi"

    async def place_call(self, lead: Lead, call: Call, script_hint: str | None) -> str:
        if settings.dry_run or not settings.vapi_api_key:
            return f"vapi-dry-{call.id}"

        prompt = (
            "You are a friendly, concise B2B sales agent. "
            "You're calling {name} at {company}. Notes: {notes}. "
            "Goal: qualify interest, book a 15-min follow-up if interested. "
            "Hint: {hint}"
        ).format(
            name=lead.name,
            company=lead.company or "their company",
            notes=lead.notes or "none",
            hint=script_hint or "",
        )

        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.post(
                f"{VAPI_BASE}/call/phone",
                headers={"Authorization": f"Bearer {settings.vapi_api_key}"},
                json={
                    "customer": {"number": lead.phone, "name": lead.name},
                    "assistant": {
                        "model": {"provider": "openai", "model": "gpt-4o"},
                        "voice": {"provider": "11labs", "voiceId": "rachel"},
                        "firstMessage": f"Hi {lead.name.split()[0]}, do you have a quick minute?",
                        "systemPrompt": prompt,
                    },
                    "metadata": {"lead_id": str(lead.id), "call_id": str(call.id)},
                },
            )
            r.raise_for_status()
            return r.json().get("id", f"vapi-{call.id}")

    def parse_webhook(self, headers: dict[str, str], body: dict[str, Any]) -> WebhookEvent:
        msg = body.get("message", {})
        event_type = msg.get("type", "call.ended")
        call_id = (msg.get("call") or {}).get("id") or body.get("id", "")
        return WebhookEvent(
            provider="vapi",
            provider_call_id=call_id,
            event=event_type,
            status=msg.get("status"),
            transcript=msg.get("transcript"),
            summary=msg.get("summary"),
            outcome=msg.get("analysis", {}).get("structuredData", {}).get("outcome"),
            raw=body,
        )
