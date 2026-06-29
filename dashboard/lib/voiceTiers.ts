// Voice provider tiers — the user-facing voice quality/cost trade-offs.
//
// Numbers below were reconciled against fact-checked June-2026 research and the
// ACTUAL agent wiring in voice-agent/agent.py :: build_session(). See
// docs/PRICING_STRATEGY.md for the full competitive analysis and the mapping
// from these engine tiers to the commercial pricing plans.
//
// Honesty notes (important):
//   • `available: true`  → runs for real in Live call (LiveKit) with the keys set.
//   • Cascade tiers (budget / premium / flagship) run ONLY in Live call. Studio is a
//     browser-direct OpenAI Realtime path and physically can't host a 3-provider
//     cascade — selecting a cascade tier in Studio still runs OpenAI Realtime.
//   • `requiresEnv`      → wired in agent.py but needs that key in .env; until then
//                          the tier falls back to Balanced (OpenAI Realtime).
//   • free               → local stack, not wired yet; falls back to Balanced.
//   • Cost is non-monotonic on purpose: Balanced (OpenAI Realtime) is actually
//     PRICIER per minute than the cascaded premium/flagship tiers, because
//     Realtime output audio dominates the bill. You pay for snappiness, not
//     for raw voice quality. This is the key economic insight from the research.

export type VoiceTier = "free" | "budget" | "balanced" | "premium" | "flagship";

export type VoiceTierMeta = {
  value: VoiceTier;
  label: string;
  shortLabel: string;
  costPerMinUSD: number;       // approximate blended ceiling, for transparency
  latencyMs: [number, number]; // [min, max] first-audio latency
  naturalness: number;         // 1–10 subjective rating
  description: string;
  stack: string;               // human-readable description of providers
  available: boolean;          // usable right now with the default config
  requiresEnv?: string;        // env key that activates a wired-but-dormant tier
  recommended?: boolean;
};

export const VOICE_TIERS: VoiceTierMeta[] = [
  {
    value: "free",
    label: "Free — Self-hosted",
    shortLabel: "Free",
    costPerMinUSD: 0,
    latencyMs: [1500, 3000],
    naturalness: 6,
    description:
      "Zero per-minute cost, fully local. Slower and less natural. Roadmap — not wired into the agent yet, so selecting it falls back to Balanced.",
    stack: "Whisper (local) + Llama 3.x (Ollama) + Piper TTS",
    available: false,
  },
  {
    value: "budget",
    label: "Budget — Cheap cascade",
    shortLabel: "Budget",
    costPerMinUSD: 0.05,
    latencyMs: [600, 1000],
    naturalness: 7,
    description:
      "Cheapest viable cloud cascade — ~6x cheaper than Realtime, ideal for cheap testing and high-volume scripted outbound. Runs in Live call (LiveKit), not Studio.",
    stack: "Deepgram STT + gpt-5.4-nano + Deepgram Aura-2 TTS",
    available: true,
  },
  {
    value: "balanced",
    label: "Balanced — OpenAI Realtime",
    shortLabel: "Balanced",
    costPerMinUSD: 0.30,
    latencyMs: [280, 450],
    naturalness: 8.5,
    description:
      "OpenAI's single speech-to-speech model — snappiest option because listen/think/speak happen in one model. Pricier per minute (output audio dominates the bill), but the production default. Cached sessions cost far less.",
    stack: "OpenAI Realtime (gpt-realtime · marin / cedar)",
    available: true,
    recommended: true,
  },
  {
    value: "premium",
    label: "Premium — Most expressive",
    shortLabel: "Premium",
    costPerMinUSD: 0.14,
    latencyMs: [600, 900],
    naturalness: 9.5,
    description:
      "The most human, expressive voice. Chained pipeline trades ~300–500ms of latency for ElevenLabs quality. Wired in the agent — set ELEVENLABS_API_KEY to activate; until then falls back to Balanced.",
    stack: "Silero VAD + gpt-4o-transcribe + gpt-4o + ElevenLabs Flash v2.5",
    available: false,
    requiresEnv: "ELEVENLABS_API_KEY",
  },
  {
    value: "flagship",
    label: "Flagship — Fastest premium",
    shortLabel: "Flagship",
    costPerMinUSD: 0.12,
    latencyMs: [500, 800],
    naturalness: 9,
    description:
      "Lowest-latency premium voice — Cartesia Sonic (~40–90ms TTS) on a chained pipeline. Cheaper than ElevenLabs and faster. Runs in Live call (LiveKit), not Studio.",
    stack: "Silero VAD + gpt-4o-transcribe + gpt-5.4-mini + Cartesia Sonic",
    available: true,
  },
];

export const TIER_BY_VALUE: Record<VoiceTier, VoiceTierMeta> = Object.fromEntries(
  VOICE_TIERS.map(t => [t.value, t]),
) as Record<VoiceTier, VoiceTierMeta>;

export const DEFAULT_TIER: VoiceTier = "balanced";

export function tierColor(tier: VoiceTier): string {
  switch (tier) {
    case "free":     return "text-neutral-500";
    case "budget":   return "text-sky-600 dark:text-sky-400";
    case "balanced": return "text-emerald-600 dark:text-emerald-400";
    case "premium":  return "text-violet-600 dark:text-violet-400";
    case "flagship": return "text-amber-600 dark:text-amber-400";
  }
}

export function formatCost(c: number): string {
  if (c === 0) return "Free";
  return `$${c.toFixed(2)}/min`;
}

// Account-default tier (UI preference, stored in localStorage). The per-lead
// `voice_tier` field on the backend overrides this for that specific lead.
export function getAccountDefaultTier(): VoiceTier {
  if (typeof window === "undefined") return DEFAULT_TIER;
  const v = localStorage.getItem("pulsesales.default_tier");
  if (v && VOICE_TIERS.some(t => t.value === v)) return v as VoiceTier;
  return DEFAULT_TIER;
}

export function setAccountDefaultTier(t: VoiceTier) {
  if (typeof window === "undefined") return;
  localStorage.setItem("pulsesales.default_tier", t);
}
