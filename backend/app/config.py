from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://voicesales:voicesales@postgres:5432/voicesales"
    api_token: str = "dev-token"
    dry_run: bool = True

    voice_provider: str = "openai_realtime"   # openai_realtime | livekit | vapi | retell | twilio
    llm_provider: str = "openai"              # openai | anthropic | local

    # OpenAI
    openai_api_key: str = ""
    openai_realtime_model: str = "gpt-realtime-2"
    openai_realtime_voice: str = "alloy"
    openai_realtime_base: str = "https://api.openai.com/v1"

    # LiveKit
    # livekit_url is the server-to-server address (backend → LiveKit, inside Docker).
    # livekit_public_url is what the BROWSER connects to — it must be reachable
    # from the user's machine, so it's localhost in dev or your tunnel URL in prod.
    livekit_url: str = "ws://livekit:7880"
    livekit_public_url: str = "ws://localhost:7880"
    livekit_api_key: str = "devkey"
    livekit_api_secret: str = "devsecretdevsecretdevsecret123"

    # Premium / swappable TTS. Empty by default — the voice-agent falls back to
    # OpenAI TTS. Set either key to light up the premium/flagship voice tiers.
    cartesia_api_key: str = ""
    elevenlabs_api_key: str = ""

    # Account-wide default voice tier when a lead has no per-lead override.
    # free | budget | balanced | premium | flagship  (see voiceTiers.ts)
    default_voice_tier: str = "balanced"

    # Cloud alternatives
    vapi_api_key: str = ""
    retell_api_key: str = ""

    # Twilio (for the optional outbound PSTN bridge)
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    twilio_sip_domain: str = ""

    anthropic_api_key: str = ""


settings = Settings()
