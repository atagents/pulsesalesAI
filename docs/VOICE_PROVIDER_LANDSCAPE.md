# Voice Provider Landscape & Multi-Tier Strategy

> Goal: PulseSales should support **multiple voice provider tiers** so different
> clients can pick the right cost/quality trade-off — from free self-hosted to
> world-class flagship — without rewriting integration code.

## TL;DR for the impatient

| Tier | What you get | Cost/min | Latency | Naturalness | Best for |
|---|---|---|---|---|---|
| **Free / self-hosted** | Whisper + local LLM + Piper TTS | ~$0 | 1.5–3s | 6/10 | Hobbyists, dev, internal tools |
| **Cheap cloud** | Deepgram + GPT-4o-mini + OpenAI TTS | ~$0.04 | 800–1200ms | 7/10 | High-volume cold outreach |
| **Balanced** | OpenAI Realtime (current default) | ~$0.18 | 300–500ms | 8/10 | Production B2B, your default |
| **Premium chained** | Deepgram + Claude/GPT-4o + ElevenLabs Flash v2.5 | ~$0.30 | 600–900ms | 9.5/10 | Brand-sensitive accounts, high-ticket sales |
| **Flagship** | OpenAI Realtime gpt-realtime-2 (`marin`/`cedar`) + Cartesia Sonic fallback | ~$0.25 | 250–400ms | 9/10 | The one you demo to investors |

The right answer is **not** to pick one. The right answer is to make all of
them swappable through one interface and let the client choose per-account.

## How a voice agent is actually built

There are two architectural shapes:

### 1. Single-model realtime (what we use now)
```
[ user audio ] ─► OpenAI Realtime ─► [ agent audio ]
                  (STT+LLM+TTS in one model)
```
- **Pro:** lowest latency (~300ms first audio), simplest integration
- **Pro:** model "feels" the conversation — handles barge-in, prosody, pacing natively
- **Con:** locked to one vendor's voice catalog (OpenAI's 13 voices)
- **Con:** if OpenAI is down, the call dies

Available providers: **OpenAI Realtime**, Google Gemini Live, Vapi, Retell.

### 2. Chained pipeline (premium / flexible)
```
[ user audio ] ─► STT ─► LLM ─► TTS ─► [ agent audio ]
                  │       │      │
              Deepgram  Claude  ElevenLabs
              Whisper   GPT-4o  Cartesia
              Gladia    Llama   PlayHT
                                Rime
```
- **Pro:** mix-and-match best-of-breed at each layer
- **Pro:** premium TTS (ElevenLabs v3, Cartesia Sonic) sounds noticeably more human than any realtime API voice today
- **Pro:** swap any layer if a vendor breaks/raises prices/goes down
- **Con:** higher latency (each hop adds ~150–300ms)
- **Con:** harder to handle interruptions naturally (need manual VAD + truncate)
- **Con:** you maintain three integrations instead of one

## The voice tech landscape (mid-2026 snapshot)

### STT (Speech-to-Text) providers

| Provider | Model | Cost | Latency | Notes |
|---|---|---|---|---|
| **Deepgram** | Nova-3 | $0.0043/min | 100–200ms | Industry standard for telephony, best accuracy on phone audio |
| **OpenAI** | Whisper-1 | $0.006/min | 200–400ms | Great for cleaner audio, slower for streaming |
| **Gladia** | Whisper-Large-v3 | $0.0061/min | 250ms | Diarization, language detection |
| **AssemblyAI** | Universal-2 | $0.0065/min | 300ms | Strong on accents |
| **Self-hosted** | faster-whisper | $0 | 500–2000ms | CPU-only is slow; GPU = good |
| **Self-hosted** | Whisper.cpp | $0 | 1000ms+ | Embedded-friendly |

### LLM providers (for chained mode)

| Provider | Model | Cost (in/out per 1M tok) | Latency | Notes |
|---|---|---|---|---|
| **Anthropic** | Claude 4.7 Sonnet | $3 / $15 | 400–800ms | Best at instruction-following + tone control |
| **OpenAI** | GPT-4o | $2.50 / $10 | 400–700ms | Solid all-rounder |
| **OpenAI** | GPT-4o-mini | $0.15 / $0.60 | 300–500ms | Cheap, surprisingly good for short turns |
| **Anthropic** | Claude Haiku | $0.80 / $4 | 250–500ms | Best speed/quality ratio |
| **Self-hosted** | Llama 3.3 70B | $0 | 500–2000ms | Needs serious hardware |
| **Self-hosted** | Llama 3.2 8B | $0 | 100–500ms | Runs on a laptop |
| **Groq** | Llama 3.3 70B | $0.59 / $0.79 | 100–300ms | Fastest inference available |

### TTS (Text-to-Speech) providers

| Provider | Model | Cost | Latency | Naturalness | Notes |
|---|---|---|---|---|---|
| **ElevenLabs** | Flash v2.5 | $0.30/1k chars | 75ms | 10/10 | Industry gold standard. v3 even better but slower |
| **Cartesia** | Sonic 2 | $0.065/1k chars | **40ms** | 9.5/10 | Fastest premium TTS. Custom voice cloning |
| **Rime AI** | Mist v2 | $0.05/1k chars | 200ms | 9/10 | Phone-optimized voices, "Mist Casual" sounds human-real |
| **PlayHT** | Play 3.0 mini | $0.04/1k chars | 250ms | 9/10 | Big voice library, multilingual |
| **OpenAI** | TTS-1-HD | $0.030/1k chars | 500ms | 7.5/10 | Decent, mid-tier |
| **Azure** | Neural TTS | $0.016/1k chars | 300ms | 7/10 | Cheapest cloud option |
| **Self-hosted** | Piper | $0 | 50–200ms | 6/10 | Solid for free, sounds robotic-ish |
| **Self-hosted** | Coqui XTTS | $0 | 500–1500ms | 7.5/10 | Better quality, needs GPU |

### Managed orchestration platforms

If you don't want to assemble layers yourself:

| Provider | Cost | Notes |
|---|---|---|
| **Vapi** | $0.05/min platform + LLM/TTS pass-through | Most flexible managed option, lots of voice options |
| **Retell AI** | $0.07/min + pass-through | Strong real-call testing, good outbound |
| **Bland AI** | $0.09/min all-in | Cheapest managed, good for high volume |
| **LiveKit Agents** | Hosting costs only | Self-hosted orchestration framework, free OSS |

## What "top in the world" actually means right now

Honest assessment of what sounds most human in 2026:

1. **ElevenLabs v3** — still industry leader for naturalness. Prosody, breaths, sighs.
2. **Cartesia Sonic 2** — close second on quality, **wins on latency**. Best for real-time calls.
3. **OpenAI Realtime `marin`/`cedar`** — best single-model option, slightly behind dedicated TTS but lowest latency end-to-end.
4. **Rime Mist Casual** — surprisingly hard to distinguish from a human on telephone audio. Less brand recognition but technically excellent.

For sales calls specifically, the order changes because **interruption handling matters more than absolute voice quality**:

1. **OpenAI Realtime** (handles barge-in natively, ~250ms)
2. **Cartesia + Deepgram chained** (with manual VAD/truncate)
3. **ElevenLabs + Deepgram chained** (best voice, slightly worse interrupt feel)

## Proposed architecture for PulseSales

### Provider tiers as first-class concept

Add a `tier` field to each provider config:

```python
# backend/app/services/voice_provider.py

class VoiceProviderTier(str, Enum):
    FREE       = "free"        # self-hosted, $0/min
    BUDGET     = "budget"      # cheap cloud, <$0.10/min
    BALANCED   = "balanced"    # default, $0.10-0.25/min
    PREMIUM    = "premium"     # premium TTS, $0.25-0.40/min
    FLAGSHIP   = "flagship"    # best available regardless of cost

PROVIDER_REGISTRY = {
    "openai_realtime":      {"tier": "balanced",  "kind": "realtime"},
    "openai_realtime_pro":  {"tier": "flagship",  "kind": "realtime", "voice": "marin"},
    "elevenlabs_chained":   {"tier": "premium",   "kind": "chained"},
    "cartesia_chained":     {"tier": "premium",   "kind": "chained"},
    "vapi":                 {"tier": "balanced",  "kind": "managed"},
    "retell":               {"tier": "balanced",  "kind": "managed"},
    "bland":                {"tier": "budget",    "kind": "managed"},
    "local_chained":        {"tier": "free",      "kind": "chained"},
}
```

### Generalized chained provider

The single biggest architectural improvement. One class that composes any
STT + LLM + TTS combination through interfaces:

```python
class ChainedVoiceProvider(VoiceProvider):
    def __init__(self, stt: STTProvider, llm: LLMProvider, tts: TTSProvider):
        self.stt = stt
        self.llm = llm
        self.tts = tts

    async def handle_audio_stream(self, audio_in, audio_out, prompt):
        async for transcript_chunk in self.stt.stream(audio_in):
            response_text = await self.llm.complete(prompt, transcript_chunk)
            async for audio_chunk in self.tts.stream(response_text):
                await audio_out.send(audio_chunk)
```

Then every cheap/expensive combo is just three swappable layers:

```python
# Premium
ChainedVoiceProvider(
    stt=DeepgramSTT(model="nova-3"),
    llm=ClaudeLLM(model="claude-4.7-sonnet"),
    tts=ElevenLabsTTS(voice="aria", model="flash-v2.5"),
)

# Free / self-hosted
ChainedVoiceProvider(
    stt=WhisperLocal(model="base.en"),
    llm=OllamaLLM(model="llama-3.2-3b"),
    tts=PiperTTS(voice="en-amy-medium"),
)

# Cheapest cloud
ChainedVoiceProvider(
    stt=DeepgramSTT(model="nova-3"),
    llm=OpenAILLM(model="gpt-4o-mini"),
    tts=AzureTTS(voice="en-US-JennyNeural"),
)
```

### Per-account / per-lead tier selection

Add to the Lead model:

```python
class Lead(Base):
    # ...existing fields...
    voice_tier: str | None = "balanced"   # override account default
    voice_voice: str | None = None        # override default voice
    voice_language: str | None = None
```

Dashboard UI: pick a tier on the Settings page (account default), override per
lead on the Leads tab if a particular high-value prospect deserves the
flagship voice.

### Cost transparency

Show estimated cost-per-minute next to each tier in the UI so the user
understands the trade-off:

```
○ Free          (~$0.00/min)  — Self-hosted, slower, less natural
○ Budget        (~$0.04/min)  — Deepgram + GPT-4o-mini + Azure TTS
● Balanced      (~$0.18/min)  — OpenAI Realtime (default)         ★ recommended
○ Premium       (~$0.30/min)  — Deepgram + Claude + ElevenLabs
○ Flagship      (~$0.25/min)  — OpenAI Realtime gpt-realtime-2 + Cartesia fallback
```

## Phased rollout plan

### Phase 1 — Foundation (this sprint)
**Goal:** make the existing system tier-aware without adding providers yet.

- Add `VoiceProviderTier` enum
- Add `voice_tier` field to Lead model + migration
- Add Settings page in dashboard for account default tier
- Add tier picker on Leads page (override per lead)
- Document provider trade-offs in this doc (done)

### Phase 2 — Chained provider abstraction
**Goal:** generalize the provider interface so chained pipelines fit naturally.

- Define `STTProvider`, `LLMProvider`, `TTSProvider` interfaces
- Refactor `OpenAIRealtimeProvider` to be a single-model "realtime kind"
- Build `ChainedVoiceProvider` shell (no live integration yet)
- Add browser-side support for chained mode (different audio handling)

### Phase 3 — First premium provider: ElevenLabs chained
**Goal:** prove the architecture with one premium combo.

- `DeepgramSTT` adapter
- `ClaudeLLM` adapter (you already have ANTHROPIC_API_KEY in .env)
- `ElevenLabsTTS` adapter
- Wire `ChainedVoiceProvider("deepgram_claude_eleven")` into provider registry
- Test-call page: handle chained mode (no WebRTC; WebSocket-based audio bridge)

### Phase 4 — Budget tier: cheap-cloud chained
**Goal:** offer the cheapest viable cloud option for cost-sensitive clients.

- `OpenAILLM` adapter for GPT-4o-mini
- `AzureTTS` adapter
- Reuse Deepgram STT
- Add "Budget" tier to UI

### Phase 5 — Free tier: fully self-hosted
**Goal:** zero per-minute cost option for hobbyists / internal use.

- `WhisperLocal` adapter (faster-whisper)
- `OllamaLLM` adapter (Llama 3.2)
- `PiperTTS` adapter
- New docker-compose profile `voice-free` with the local services

### Phase 6 — Managed alternatives (Vapi, Retell, Bland)
**Goal:** offer turnkey options for users who don't want to manage layers.

- Already have `VAPI_API_KEY` env var. Implement `VapiProvider`.
- `RetellProvider`
- `BlandProvider`
- These are simpler to add (each is a single API call) but each requires its
  own account/billing setup.

### Phase 7 — Cartesia + flagship orchestration
**Goal:** the "best money can buy" tier.

- `CartesiaTTS` adapter (75ms TTFB)
- Provider that automatically falls back: try OpenAI Realtime → if degraded latency, fall back to Cartesia chained
- A/B comparison tool in the test-call page (run same prompt through 2 providers, listen back-to-back)

## Honest trade-offs to be aware of

### "Top in the world" is not free

Premium TTS like ElevenLabs Flash v2.5 is ~$0.30 per 1000 characters. A typical
2-minute call has ~600–800 characters of agent speech, so just the TTS layer
costs ~$0.20 per call. Add STT, LLM, telephony — you're at $0.40+ per call.
For a 1000-call cold outreach batch, that's $400 vs $40 with the budget tier.

### Latency budget on a phone call is brutal

Humans tolerate ~800ms gaps between turns before a call starts feeling weird.
A chained pipeline burns:
- 100–200ms for STT to commit
- 300–600ms for LLM to start streaming
- 75–250ms for TTS first byte
- 50–150ms for network
- = **525–1200ms minimum**

OpenAI Realtime hits ~300ms because everything happens in one model. **This is
why no chained pipeline beats Realtime on perceived snappiness today**, even
if individual TTS voices are technically better.

### "Top voice quality" loses to "top conversation flow"

A perfect ElevenLabs voice that takes 1.2s to start sounds worse than a 7/10
Realtime voice that responds in 300ms — because phone-call discomfort is
about timing, not vocal timbre. Most prospects won't notice the difference
between `marin` and an ElevenLabs v3 voice. They will notice an awkward 1s
silence.

### The flagship combo isn't a single product

The actual "best in the world" voice agent today is something like:
- Twilio Media Streams for telephony
- Deepgram for STT (because phone audio is noisy)
- OpenAI Realtime as the "thinking layer"
- Cartesia Sonic streaming TTS as a parallel path for any non-conversational
  output (long explanations, scripted compliance disclosures)
- Custom VAD on the bridge (semantic_vad with manual interrupt control)
- ElevenLabs voice clone of the actual sales rep for outbound campaigns
  where prospect-trust matters

This is what large call-center software like Air, Synthflow, and Hyperbound
actually run under the hood. PulseSales can get there in phases — but each
phase needs to justify itself with a real client need.

## Recommendation: what to build next

Given PulseSales is a portfolio piece, I'd order it by demo impact:

1. **Phase 1 (tier-aware UI)** — biggest visible win for the next 2 hours of work. You can demo "look, my product supports 5 different cost tiers" without adding a single integration.
2. **Phase 2 (chained abstraction)** — invisible but unlocks everything else.
3. **Phase 3 (ElevenLabs premium)** — first real "wow" moment. Pick 1–2 ElevenLabs voices, A/B against current Realtime in the test-call page.
4. **Phase 7 (A/B test tool)** — also a strong portfolio moment. Show side-by-side recordings of the same prompt across 3 tiers.

Skip phases 4–6 until/unless a real client needs them. They're easy to add
later because the architecture supports them.
