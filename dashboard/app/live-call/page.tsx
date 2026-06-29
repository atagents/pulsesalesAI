"use client";

/**
 * Live call (LiveKit) — the new voice experience.
 *
 * Pick a lead, tune the voice & behavior, optionally add a one-off script hint,
 * and talk to the AI sales agent in the browser through the LiveKit Agents
 * pipeline. The voice/tone/pace/language/opener controls flow to the agent:
 *   - `voice` is sent as a dedicated field (applies to the Balanced/Realtime tier)
 *   - tone/pace/language/opener are compiled into the per-call script hint
 * This sits alongside the Studio (/test-call, direct OpenAI WebRTC).
 */
import { useEffect, useMemo, useState } from "react";
import { api, type Lead } from "@/lib/api";
import { LiveKitCall } from "@/components/LiveKitCall";
import { VOICES, TONES, SPEEDS, LANGUAGES, buildBehaviorGuidance } from "@/lib/voiceOptions";
import { VOICE_TIERS, TIER_BY_VALUE, getAccountDefaultTier, tierColor, formatCost, type VoiceTier } from "@/lib/voiceTiers";

export default function LiveCallPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [scriptHint, setScriptHint] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Voice & behavior controls (same options as the Studio).
  const [voice, setVoice] = useState<string>("marin");
  const [tone, setTone] = useState<string>("default");
  const [speed, setSpeed] = useState<string>("normal");
  const [language, setLanguage] = useState<string>("");
  const [opener, setOpener] = useState<string>("");
  // Per-call tier override ("" = use the lead's tier / account default).
  const [tierOverride, setTierOverride] = useState<VoiceTier | "">("");

  useEffect(() => {
    api
      .listLeads()
      .then((l) => {
        setLeads(l);
        if (l.length) setSelectedId(l[0].id);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  const selected = useMemo(() => leads.find((l) => l.id === selectedId), [leads, selectedId]);

  const effectiveTier: VoiceTier =
    tierOverride || (selected?.voice_tier as VoiceTier) || getAccountDefaultTier();
  const tierMeta = TIER_BY_VALUE[effectiveTier];
  const voiceAppliesToTier = effectiveTier === "free" || effectiveTier === "balanced";

  // Compile tone/pace/language/opener into the per-call script hint. The agent
  // appends this to its system prompt for THIS call only.
  const combinedHint = useMemo(() => {
    const guidance = buildBehaviorGuidance({ tone, speed, language, opener });
    return [guidance, scriptHint.trim()].filter(Boolean).join("\n\n") || undefined;
  }, [tone, speed, language, opener, scriptHint]);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <header className="space-y-1.5">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-semibold tracking-tight">Live call</h1>
          <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-medium">
            Simple · phone-ready · LiveKit
          </span>
        </div>
        <p className="text-[14px] text-neutral-500">
          Talk to the AI sales agent through the LiveKit pipeline. Framework-level
          turn-taking and interruption — no robotic cut-offs. For low-level VAD /
          environment tuning, use the{" "}
          <a href="/test-call" className="text-brand-600 hover:underline">Studio</a>.
        </p>
      </header>

      {err && (
        <div className="rounded-ios border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-[13px] text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {loading ? (
        <div className="text-[14px] text-neutral-400">Loading leads…</div>
      ) : leads.length === 0 ? (
        <div className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 p-6 text-center text-[14px] text-neutral-500">
          No leads yet. Add one on the{" "}
          <a className="text-brand-600 hover:underline" href="/leads">
            Leads
          </a>{" "}
          page first.
        </div>
      ) : (
        <>
          <div className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 p-4 space-y-4">
            <label className="block">
              <span className="text-[13px] font-medium text-neutral-700 dark:text-neutral-300">
                Lead
              </span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="ios-input mt-1 w-full"
              >
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {l.company ? ` — ${l.company}` : ""} ({l.workflow_state})
                  </option>
                ))}
              </select>
            </label>

            {selected && (
              <div className="space-y-2 text-[13px]">
                <div className="text-neutral-500">
                  {selected.phone} {selected.notes ? `· ${selected.notes}` : ""}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-neutral-500">Voice tier</span>
                  <select
                    className="ios-input h-9 flex-1 min-w-[12rem]"
                    value={effectiveTier}
                    onChange={(e) => setTierOverride(e.target.value as VoiceTier)}
                  >
                    {VOICE_TIERS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.shortLabel} — {formatCost(t.costPerMinUSD)}{t.recommended ? " ★" : ""}{!t.available ? " (not connected)" : ""}
                      </option>
                    ))}
                  </select>
                  <span className={`font-mono text-[12px] ${tierColor(effectiveTier)}`}>{formatCost(tierMeta.costPerMinUSD)}/min</span>
                </div>
                <p className="text-[12px] text-neutral-500">{tierMeta.stack}</p>
                {!tierMeta.available && (
                  <p className="text-[12px] text-amber-600 dark:text-amber-500">
                    ⚙ {tierMeta.shortLabel} isn’t connected yet{tierMeta.requiresEnv ? <> (needs <code className="font-mono">{tierMeta.requiresEnv}</code>)</> : null} — this call falls back to <b>Balanced</b> (OpenAI Realtime).
                  </p>
                )}
              </div>
            )}

            {/* Voice & behavior — same controls as the Studio. */}
            <details className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 p-3" open>
              <summary className="cursor-pointer text-[13px] font-medium select-none">
                Voice &amp; behavior
              </summary>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-[12px] flex flex-col gap-1">
                  <span className="text-neutral-600 dark:text-neutral-400">Voice</span>
                  <select className="ios-input" value={voice} onChange={(e) => setVoice(e.target.value)}>
                    {VOICES.map((v) => (
                      <option key={v.value} value={v.value}>{v.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] flex flex-col gap-1">
                  <span className="text-neutral-600 dark:text-neutral-400">Tone</span>
                  <select className="ios-input" value={tone} onChange={(e) => setTone(e.target.value)}>
                    {TONES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] flex flex-col gap-1">
                  <span className="text-neutral-600 dark:text-neutral-400">Pace</span>
                  <select className="ios-input" value={speed} onChange={(e) => setSpeed(e.target.value)}>
                    {SPEEDS.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] flex flex-col gap-1">
                  <span className="text-neutral-600 dark:text-neutral-400">Language</span>
                  <select className="ios-input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                    {LANGUAGES.map((l) => (
                      <option key={l.value || "en"} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] flex flex-col gap-1 sm:col-span-2">
                  <span className="text-neutral-600 dark:text-neutral-400">
                    Opener <span className="text-neutral-400">(optional — exact first line)</span>
                  </span>
                  <input
                    className="ios-input"
                    value={opener}
                    onChange={(e) => setOpener(e.target.value)}
                    placeholder="e.g. Hi, is this a bad time?"
                  />
                </label>
              </div>
              {!voiceAppliesToTier && (
                <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-500">
                  ⚙ This lead is on the <b>{tierMeta.shortLabel}</b> tier (chained TTS), so the
                  <b> Voice</b> picker doesn’t apply — its voice comes from the provider config
                  (ELEVENLABS_VOICE_ID / CARTESIA_VOICE). Tone, pace, language &amp; opener still apply.
                </p>
              )}
            </details>

            <label className="block">
              <span className="text-[13px] font-medium text-neutral-700 dark:text-neutral-300">
                Script hint <span className="text-neutral-400">(optional)</span>
              </span>
              <input
                value={scriptHint}
                onChange={(e) => setScriptHint(e.target.value)}
                placeholder="e.g. Mention the Q3 pricing promo"
                className="ios-input mt-1 w-full"
              />
            </label>
          </div>

          {selected && (
            <LiveKitCall
              key={selected.id}
              lead={selected}
              scriptHint={combinedHint}
              voice={voice}
              tier={effectiveTier}
            />
          )}
        </>
      )}
    </div>
  );
}
