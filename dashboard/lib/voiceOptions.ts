// Shared voice & behavior options used by the call pages.
//
// The Studio (/test-call, direct OpenAI WebRTC) and the Live call
// (/live-call, LiveKit) both let the user pick a voice, tone, pace, language
// and opener. These lists live here so both pages stay in sync.
//
// `buildBehaviorGuidance()` turns the picked options into a plain-English
// instruction block that is appended to the agent's system prompt for THIS call
// only (it flows through the `script_hint` field → room metadata → agent).

export type Option = { value: string; label: string };

// OpenAI Realtime voices. marin/cedar are the flagship telephony-optimized
// voices and sound the most human; the rest are next-tier.
export const VOICES: Option[] = [
  { value: "marin",   label: "Marin — flagship, telephony-optimized ★" },
  { value: "cedar",   label: "Cedar — flagship, warm & confident ★" },
  { value: "sage",    label: "Sage — calm & thoughtful" },
  { value: "ash",     label: "Ash — warm & natural" },
  { value: "coral",   label: "Coral — friendly & energetic" },
  { value: "verse",   label: "Verse — expressive" },
  { value: "ballad",  label: "Ballad — gentle" },
  { value: "alloy",   label: "Alloy (original default)" },
  { value: "nova",    label: "Nova — neutral" },
  { value: "onyx",    label: "Onyx — deep & rich" },
  { value: "echo",    label: "Echo" },
  { value: "shimmer", label: "Shimmer — soft" },
  { value: "fable",   label: "Fable" },
];

export const TONES: Option[] = [
  { value: "default",      label: "Default — friendly B2B sales" },
  { value: "professional", label: "Professional — businesslike, formal" },
  { value: "friendly",     label: "Friendly — warm, peer-to-peer" },
  { value: "energetic",    label: "Energetic — upbeat, positive" },
  { value: "calm",         label: "Calm — unhurried, quiet confidence" },
  { value: "consultative", label: "Consultative — advisor, not pitcher" },
];

export const SPEEDS: Option[] = [
  { value: "normal", label: "Normal pace" },
  { value: "slow",   label: "Slow & deliberate" },
  { value: "fast",   label: "Brisk & efficient" },
];

// Major business languages (ISO 639-1). Empty value = English default.
export const LANGUAGES: Option[] = [
  { value: "",   label: "English (default)" },
  { value: "es", label: "Spanish" },
  { value: "zh", label: "Mandarin (中文)" },
  { value: "hi", label: "Hindi (हिन्दी)" },
  { value: "ar", label: "Arabic (العربية)" },
  { value: "fr", label: "French (Français)" },
  { value: "de", label: "German (Deutsch)" },
  { value: "pt", label: "Portuguese (Português)" },
  { value: "ru", label: "Russian (Русский)" },
  { value: "ja", label: "Japanese (日本語)" },
  { value: "it", label: "Italian (Italiano)" },
  { value: "ko", label: "Korean (한국어)" },
  { value: "nl", label: "Dutch (Nederlands)" },
  { value: "pl", label: "Polish (Polski)" },
  { value: "tr", label: "Turkish (Türkçe)" },
  { value: "uk", label: "Ukrainian (Українська)" },
];

export function buildBehaviorGuidance(opts: {
  tone: string; speed: string; language: string; opener: string;
}): string {
  const parts: string[] = [];
  if (opts.tone === "professional") parts.push("Adopt a professional, businesslike tone. Avoid slang and fillers.");
  if (opts.tone === "friendly")     parts.push("Be warm and friendly — talk like a peer, not a salesperson.");
  if (opts.tone === "energetic")    parts.push("Sound upbeat and energetic. Bring positive energy without being pushy.");
  if (opts.tone === "calm")         parts.push("Speak calmly and unhurriedly. Project quiet confidence and create space for the prospect to think.");
  if (opts.tone === "consultative") parts.push("Act as a consultant, not a salesperson. Ask first, advise second, pitch only if invited.");
  if (opts.speed === "slow")        parts.push("Speak slowly and deliberately. Pause between ideas.");
  if (opts.speed === "fast")        parts.push("Speak briskly and efficiently. No wasted words.");
  if (opts.language)                parts.push(`Conduct the entire call in the language with code "${opts.language}", regardless of which language the prospect uses first.`);
  if (opts.opener.trim())           parts.push(`Open the call with exactly: "${opts.opener.trim()}"`);
  return parts.join("\n");
}
