"use client";
import { useEffect, useState } from "react";
import {
  VOICE_TIERS,
  VoiceTier,
  getAccountDefaultTier,
  setAccountDefaultTier,
  formatCost,
} from "@/lib/voiceTiers";
import { Card, Badge, Button } from "@/components/ui";

// Each tier gets its own gradient + tone so the cards don't look identical.
const TIER_THEME: Record<
  VoiceTier,
  { gradient: string; ring: string; badgeTone: "neutral" | "brand" | "success" | "warning" | "premium" | "flagship" }
> = {
  free:     { gradient: "from-neutral-400 to-neutral-600",          ring: "ring-neutral-300/50",  badgeTone: "neutral"  },
  budget:   { gradient: "from-sky-400 to-cyan-500",                 ring: "ring-sky-400/40",      badgeTone: "brand"    },
  balanced: { gradient: "from-emerald-400 to-teal-500",             ring: "ring-emerald-400/40", badgeTone: "success"  },
  premium:  { gradient: "from-violet-500 via-purple-500 to-fuchsia-500", ring: "ring-violet-400/40", badgeTone: "premium" },
  flagship: { gradient: "from-amber-400 via-orange-500 to-rose-500",     ring: "ring-orange-400/40", badgeTone: "flagship" },
};

export default function SettingsPage() {
  const [tier, setTier] = useState<VoiceTier>("balanced");
  const [saved, setSaved] = useState<boolean>(false);

  useEffect(() => {
    setTier(getAccountDefaultTier());
  }, []);

  function pick(next: VoiceTier) {
    setTier(next);
    setAccountDefaultTier(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-7 max-w-5xl">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-neutral-500">
          Account-wide defaults. You can override per lead from the Leads tab.
        </p>
      </header>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Default voice tier</h2>
          {saved && (
            <Badge tone="success">✓ Saved</Badge>
          )}
        </div>
        <p className="text-sm text-neutral-500">
          Picks the cost vs quality trade-off for new calls. See{" "}
          <a
            href="https://github.com/atagents/pulsesalesAI/blob/main/docs/VOICE_PROVIDER_LANDSCAPE.md"
            target="_blank" rel="noreferrer"
            className="text-brand-600 dark:text-brand-400 hover:underline"
          >
            VOICE_PROVIDER_LANDSCAPE.md
          </a>{" "}
          for the full matrix.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {VOICE_TIERS.map(t => {
            const selected = tier === t.value;
            const theme = TIER_THEME[t.value];
            return (
              <button
                key={t.value}
                onClick={() => pick(t.value)}
                className={`ios-press text-left rounded-ios-lg overflow-hidden border transition relative ${
                  selected
                    ? `ring-2 ${theme.ring} border-transparent shadow-ios-lg`
                    : "border-neutral-200/70 dark:border-neutral-800 hover:shadow-ios"
                } ${!t.available ? "opacity-80" : ""}`}
              >
                {/* Gradient header — gives every tier its own visual identity */}
                <div className={`h-2 bg-gradient-to-r ${theme.gradient}`} />

                <div className="p-4 bg-white dark:bg-neutral-900 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold tracking-tight">{t.shortLabel}</span>
                        {t.recommended && <Badge tone="success">Recommended</Badge>}
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5">{t.label.split("—")[1]?.trim()}</div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="text-base font-semibold font-mono">{formatCost(t.costPerMinUSD)}</div>
                      <div className="text-[10px] text-neutral-500 mt-0.5 font-mono">
                        {t.latencyMs[0]}–{t.latencyMs[1]}ms
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-neutral-500 leading-relaxed">{t.stack}</div>

                  <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    {t.description}
                  </p>

                  <div>
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-neutral-500 mb-1">
                      <span>Naturalness</span>
                      <span className="font-mono">{t.naturalness}/10</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className={`h-full bg-gradient-to-r ${theme.gradient}`}
                        style={{ width: `${(t.naturalness / 10) * 100}%` }}
                      />
                    </div>
                  </div>

                  {!t.available && (
                    <div className="rounded-ios bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/40 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                      Coming in a later phase. Falls back to Balanced for now.
                    </div>
                  )}

                  {selected && (
                    <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-white shadow-ios flex items-center justify-center">
                      <span className={`text-[14px] leading-none bg-gradient-to-br ${theme.gradient} bg-clip-text text-transparent font-bold`}>✓</span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Cost calculator</h2>
        <p className="text-sm text-neutral-500">
          Approximate cost across volumes for the selected tier. Assumes 2.5 min average call.
        </p>
        <CostTable tier={tier} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">About voice tiers</h2>
        <Card emphasis="flat" className="p-5 space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
          <Bullet>
            <b>Account default</b> applies to every new call unless a lead has its own tier.
          </Bullet>
          <Bullet>
            <b>Per-lead override</b> is set on the Leads tab. Useful when a high-value prospect deserves the Premium voice.
          </Bullet>
          <Bullet>
            <b>Premium ≠ best for phone calls.</b> ElevenLabs sounds amazing in isolation, but adds ~700ms latency. On a call, prospects notice timing more than vocal timbre.
          </Bullet>
          <Bullet>
            <b>Stored locally.</b> Account default lives in browser localStorage — per-lead tiers are persisted in the database.
          </Bullet>
        </Card>
      </section>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span className="text-brand-500 mt-1 flex-shrink-0">●</span>
      <span>{children}</span>
    </div>
  );
}

function CostTable({ tier }: { tier: VoiceTier }) {
  const meta = VOICE_TIERS.find(t => t.value === tier)!;
  const volumes = [10, 100, 1000, 10000];
  const minutesPerCall = 2.5;

  return (
    <Card emphasis="flat" className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-900/50">
            <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500">
              <th className="px-4 py-2.5">Calls</th>
              <th className="px-4 py-2.5">Minutes</th>
              <th className="px-4 py-2.5">Estimated cost</th>
            </tr>
          </thead>
          <tbody>
            {volumes.map(v => {
              const minutes = v * minutesPerCall;
              const cost = minutes * meta.costPerMinUSD;
              return (
                <tr key={v} className="border-t border-neutral-200/70 dark:border-neutral-800">
                  <td className="px-4 py-2.5 font-mono">{v.toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-mono text-neutral-500">{minutes.toLocaleString()} min</td>
                  <td className="px-4 py-2.5 font-mono font-medium">
                    {cost === 0 ? "Free" : `$${cost.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
