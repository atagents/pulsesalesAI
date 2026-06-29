# Agent Profiles — Multi-Agent Architecture Design

> Goal: support multiple specialized voice agents per account/niche/company.
> Each agent has its own persona, prompt, knowledge base, voice config, and
> persistent memory. Right now PulseSales has ONE hardcoded sales agent;
> this doc lays out the path to N agents.

## The problem

Different sales motions need different agents:
- **B2B SaaS demo agent** — formal, asks discovery questions, books meetings
- **Real-estate appointment confirmer** — friendly, just confirms a slot
- **Insurance claims intake** — patient, takes detailed verbal forms
- **Medical pre-screening** — empathetic, knows when to escalate to human
- **Restaurant reservations** — fast, transactional
- **Multilingual outreach** — same agent, different languages

Each one needs different prompts, different VAD tuning, different voice tier,
different knowledge of "what counts as qualified," different escalation rules.
Stuffing all this into one prompt produces a generic agent that's mediocre at
everything. Real production systems run multiple specialized agents.

## Core concept

An **Agent Profile** is a reusable configuration that defines an agent's
identity, capabilities, and behavior. A Lead is assigned to one Agent
Profile. Calls inherit the agent's settings.

```
┌─────────────────┐      ┌──────────────────┐      ┌────────────┐
│  Agent Profile  │ ───→ │  Lead            │ ───→ │  Call      │
│  (template)     │      │  (instance)      │      │  (event)   │
└─────────────────┘      └──────────────────┘      └────────────┘
        │
        ├─── persona / role
        ├─── system prompt
        ├─── knowledge base entries
        ├─── voice tier + voice + language
        ├─── VAD config (sensitivity, interrupts)
        ├─── allowed workflow transitions
        ├─── escalation rules
        └─── per-customer memory (notes, prior call summaries)
```

## Data model

```python
# backend/app/models.py — new tables

class AgentProfile(Base):
    """Reusable agent configuration. Multiple leads can share one profile."""
    __tablename__ = "agent_profiles"

    id:           Mapped[uuid.UUID] = uuid_pk()
    name:         Mapped[str]   = mapped_column(String(80))      # "B2B SaaS SDR"
    niche:        Mapped[str]   = mapped_column(String(40))      # "saas" | "realestate" | "medical" | "custom"
    description:  Mapped[str | None] = mapped_column(Text, nullable=True)

    # Voice & behavior
    voice_tier:    Mapped[str]   = mapped_column(String(20), default="balanced")
    voice:         Mapped[str]   = mapped_column(String(40), default="marin")
    language:      Mapped[str | None] = mapped_column(String(8), nullable=True)  # ISO 639-1
    vad_preset:    Mapped[str]   = mapped_column(String(20), default="office")

    # Prompting
    persona:       Mapped[str | None] = mapped_column(Text, nullable=True)   # "You are Maria, a..."
    objective:     Mapped[str | None] = mapped_column(Text, nullable=True)   # "Qualify the lead and book a 15-min demo"
    do_say:        Mapped[str | None] = mapped_column(Text, nullable=True)   # bullet list
    dont_say:      Mapped[str | None] = mapped_column(Text, nullable=True)   # bullet list
    knowledge:     Mapped[str | None] = mapped_column(Text, nullable=True)   # product info, pricing, etc.

    # Behavior limits
    max_call_seconds: Mapped[int] = mapped_column(default=600)
    escalate_to_human_on: Mapped[list] = mapped_column(JSON, default=list)  # ["asks_for_human", "compliance_term", ...]

    is_active:    Mapped[bool] = mapped_column(default=True)
    is_template:  Mapped[bool] = mapped_column(default=False)  # built-in templates can't be deleted

    created_at:   Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at:   Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AgentMemory(Base):
    """Per-customer persistent memory for an agent. Survives across calls.

    Lets the agent remember "we already talked last Tuesday, you said you'd
    review the proposal with your CFO" without re-asking on the next call.
    """
    __tablename__ = "agent_memory"

    id:           Mapped[uuid.UUID] = uuid_pk()
    agent_id:     Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_profiles.id", ondelete="CASCADE"))
    lead_id:      Mapped[uuid.UUID] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    key:          Mapped[str]       = mapped_column(String(80))   # "last_objection" | "best_time_to_call"
    value:        Mapped[str]       = mapped_column(Text)
    confidence:   Mapped[float]     = mapped_column(default=1.0)
    source_call_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("calls.id"), nullable=True)
    expires_at:   Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at:   Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# Lead gets a foreign key to AgentProfile
class Lead(Base):
    # ...existing fields...
    agent_id:     Mapped[uuid.UUID | None] = mapped_column(ForeignKey("agent_profiles.id"), nullable=True)
    # voice_tier (existing) becomes a per-lead override of agent's tier
```

## Prompt assembly

Three layers, composed at call time:

```python
def build_agent_prompt(agent: AgentProfile, lead: Lead, memories: list[AgentMemory], script_hint: str | None) -> str:
    return f"""
# Identity
{agent.persona or 'You are a friendly, professional voice agent.'}

# Objective for this call
{agent.objective or 'Have a productive conversation aligned with the lead context.'}

# What you know
{agent.knowledge or '(no specific product knowledge configured)'}

# Things to say
{agent.do_say or '- Be warm and helpful.'}

# Never say
{agent.dont_say or '- Never claim to be a human.'}

# Lead context
- Name: {lead.name}
- Company: {lead.company or 'unknown'}
- Phone: {lead.phone}
- Notes: {lead.notes or 'none'}

# What you remember about this person
{format_memories(memories) or '(this is the first call)'}

# Hard rules
- Speak naturally, like a phone call. Short utterances, one idea per turn.
- Max call length: {agent.max_call_seconds} seconds.
- Escalate to a human if the prospect: {", ".join(agent.escalate_to_human_on) or 'asks to speak to a human'}.

{f'# Extra guidance for this specific call{chr(10)}{script_hint}' if script_hint else ''}
"""
```

## Built-in templates

Ship 5–10 "starter" agent profiles users can fork. Each has battle-tested
defaults so users don't start from scratch:

```python
TEMPLATE_PROFILES = [
    {
        "name": "B2B SaaS SDR",
        "niche": "saas",
        "voice": "marin", "vad_preset": "office",
        "persona": "You are Alex, a friendly SDR for {company}. You make warm outbound calls to potential customers.",
        "objective": "Qualify the lead — pain, timeline, budget, authority — and book a 15-minute discovery call.",
        "do_say": "- Lead with curiosity, not features.\n- Ask one question at a time.\n- Offer two specific time slots when proposing a meeting.",
        "dont_say": "- Don't pitch product features unprompted.\n- Don't quote prices without context.\n- Never claim to be a human.",
    },
    {
        "name": "Real Estate Appointment Confirmer",
        "niche": "realestate",
        "voice": "ash", "vad_preset": "phone",
        "persona": "You are calling on behalf of {agent_name} at {brokerage}. Your only job is to confirm an appointment.",
        "objective": "Confirm the appointment is still on, or reschedule if needed. Nothing else.",
        "do_say": "- State the address, date, time clearly.\n- Offer two reschedule options if they can't make it.",
        "dont_say": "- Never discuss price, offers, or property details.\n- If they ask, say the agent will follow up.",
    },
    {
        "name": "Restaurant Reservations",
        "niche": "hospitality",
        "voice": "coral", "vad_preset": "noisy",  // restaurants ARE noisy
        "persona": "You are the host for {restaurant}. Brisk, warm, efficient.",
        "objective": "Take a reservation: party size, date, time, name, special requests.",
        "do_say": "- Confirm date and time clearly. Repeat the name back.",
        "dont_say": "- Don't recommend menu items. Don't quote prices.",
    },
    {
        "name": "Medical Pre-Screening",
        "niche": "medical",
        "voice": "sage", "vad_preset": "interview",  // patient pace
        "persona": "You are a medical intake assistant. Calm, clear, never minimize concerns.",
        "objective": "Collect symptoms, duration, severity, and current medications. Pass to a clinician.",
        "do_say": "- Ask about symptoms one at a time.\n- Use simple words.\n- Pause to let them think.",
        "dont_say": "- NEVER give medical advice.\n- NEVER diagnose.\n- If they describe an emergency, immediately tell them to call 911.",
        "escalate_to_human_on": ["emergency_keyword", "self_harm_mention", "patient_request"],
    },
    {
        "name": "Multilingual Outreach (Spanish)",
        "niche": "multilingual",
        "voice": "verse", "language": "es",
        "persona": "Eres Sofia, una representante amigable que llama desde {company}.",
        "objective": "Identificar interés en una conversación de seguimiento.",
        "do_say": "- Habla con calidez y respeto.",
        "dont_say": "- No hables en inglés a menos que la persona lo pida.",
    },
]
```

## API surface

```
GET    /v1/agents                  — list agent profiles
POST   /v1/agents                  — create from scratch or from template
GET    /v1/agents/{id}             — get one
PATCH  /v1/agents/{id}             — update prompt/voice/etc
DELETE /v1/agents/{id}             — soft-delete (set is_active=false)

GET    /v1/agents/templates        — list built-in templates
POST   /v1/agents/from-template    — clone a template into a new editable profile

GET    /v1/leads/{id}/memory       — what the agent remembers about this lead
POST   /v1/leads/{id}/memory       — write a memory entry (used by the agent itself via tool calls)
DELETE /v1/leads/{id}/memory/{key} — forget something specific
```

## UI surface

### `/agents` page (new)
- List view: cards showing each profile (name, niche, voice tier, # of leads using it)
- "Create from template" button → modal with the 5–10 starter templates
- Click a card → editor view with sections for Identity / Objective / Knowledge / Do/Don't / Voice
- Live preview: pick a sample lead, see the assembled prompt

### `/leads` page changes
- New column: **Agent** (shows assigned profile, dropdown to change)
- Bulk action: "Assign N leads to agent X"

### `/test-call` page changes
- Top of page: agent picker (defaults to lead's assigned agent)
- "Edit this agent" link goes to `/agents/{id}`

### `/agents/{id}` editor
- Identity panel — persona, role, name
- Objective panel — what success looks like for this call type
- Knowledge panel — markdown editor with product info, pricing rules, FAQ
- Voice panel — tier, voice, language, VAD preset (reuses existing pickers)
- Do/Don't panel — paired textareas
- Escalation rules — chip selector
- **Live test** button — opens test-call with this agent + a synthetic lead

## Memory: how the agent learns over calls

After each call, a **post-call processor** extracts memorable facts and
writes them to `AgentMemory`:

```python
async def process_call_for_memory(call: Call):
    # Use a cheap LLM (gpt-4o-mini) to extract structured memories
    extraction = await llm.extract_memories(
        transcript=call.transcript,
        existing_memories=load_memories(call.lead_id, call.agent_profile_id),
        schema={
            "objections": "list[str]",       # "too expensive", "wrong timing"
            "pain_points": "list[str]",      # "current vendor flaky"
            "next_step": "str",              # "send case study, callback Friday"
            "best_time_to_call": "str",
            "decision_makers": "list[str]",
            "mood": "positive | neutral | hostile",
        },
    )
    for key, value in extraction.items():
        upsert_memory(call.lead_id, call.agent_profile_id, key, value, source_call_id=call.id)
```

On the next call, those memories load into the prompt — the agent
"remembers" without you typing notes.

## Phased rollout

### Phase A — Foundation (1-2 days)
- AgentProfile model + migration
- CRUD endpoints
- Lead.agent_id column
- Default agent (the current one) auto-created on first boot

### Phase B — UI (1-2 days)
- `/agents` list + edit pages
- Agent picker in Leads + test-call pages
- Live prompt preview

### Phase C — Templates (half day)
- 5 built-in templates
- "Create from template" flow

### Phase D — Memory (2-3 days)
- AgentMemory model
- Post-call extraction pipeline (background worker)
- Memory display in lead detail view ("Things this agent remembers")
- Memory injected into agent prompts

### Phase E — Tool calling (later)
- Let agents call tools mid-conversation: `lookup_lead_history`, `check_calendar`, `escalate_to_human`
- This requires moving from realtime-only to a chained pipeline (Phase 2 in VOICE_PROVIDER_LANDSCAPE.md)

## What this is NOT

This is **not** a multi-agent conversation system (where multiple AI agents
talk to each other). It's one agent per call, but with selectable
personalities and persistent memory.

Multi-agent collaboration (e.g. SDR escalates to AE during a call) is a
separate, harder problem — out of scope for now.

## Why this matters for the portfolio

This is what separates "I called the OpenAI Realtime API" from "I built a
voice-agent platform." Hiring managers looking at PulseSales should see:

1. Provider abstraction (`VoiceProvider` interface) — they did
2. Workflow engine (`workflows/engine.py`) — they did
3. **Agent profile system with memory and templates — this**

Together, those three things demonstrate the same skill set as Vapi /
Retell / Bland — minus the managed infrastructure. The candidate isn't
just calling APIs; they're building the layer that wraps them.

## Related docs

- [VOICE_PROVIDER_LANDSCAPE.md](VOICE_PROVIDER_LANDSCAPE.md) — provider tiers
- [VOICE_UPGRADE_MANUAL.md](VOICE_UPGRADE_MANUAL.md) — VAD/audio tuning
- [ARCHITECTURE.md](ARCHITECTURE.md) — current system overview
