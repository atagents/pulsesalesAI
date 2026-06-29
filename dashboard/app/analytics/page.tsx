"use client";
import { useEffect, useState } from "react";
import { api, AnalyticsSummary } from "@/lib/api";

// Canonical funnel order; any other states render after these.
const FUNNEL_ORDER = [
  "new", "contacting", "qualified", "demo_scheduled",
  "demo_completed", "proposal_sent", "won", "lost",
];

function pct(n: number | null): string {
  return n == null ? "—" : `${Math.round(n * 100)}%`;
}
function ms(n: number | null): string {
  return n == null ? "—" : `${n}ms`;
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.analytics().then(setData).catch((e) => setErr(e.message));
  }, []);

  if (err) return <div className="text-sm text-red-600">{err}</div>;
  if (!data) return <div className="text-sm text-neutral-400">Loading analytics…</div>;

  const states = [
    ...FUNNEL_ORDER.filter((s) => s in data.leads.by_state),
    ...Object.keys(data.leads.by_state).filter((s) => !FUNNEL_ORDER.includes(s)),
  ];
  const maxLeads = Math.max(1, ...Object.values(data.leads.by_state));
  const outcomes = Object.entries(data.calls.by_outcome).sort((a, b) => b[1] - a[1]);
  const maxOut = Math.max(1, ...Object.values(data.calls.by_outcome));

  return (
    <div className="space-y-7 max-w-4xl">
      <h1 className="text-2xl font-semibold">Analytics</h1>

      {/* Headline stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Leads" value={data.leads.total} />
        <Stat label="Qualified rate" value={pct(data.leads.qualified_rate)} sub={`${data.leads.qualified_plus} of ${data.leads.total}`} />
        <Stat label="Calls" value={data.calls.total} />
        <Stat label="Avg first audio" value={ms(data.voice.ttfa_ms.avg)} sub={`${data.voice.calls_with_metrics} measured`} />
      </div>

      {/* Funnel */}
      <Section title="Lead funnel" hint="leads by current workflow state">
        {states.length === 0 ? (
          <Empty>No leads yet.</Empty>
        ) : (
          <div className="space-y-1.5">
            {states.map((s) => (
              <Bar key={s} label={s} value={data.leads.by_state[s]} max={maxLeads} />
            ))}
          </div>
        )}
      </Section>

      {/* Outcomes */}
      <Section title="Call outcomes" hint="how calls were classified">
        {outcomes.length === 0 ? (
          <Empty>No calls yet.</Empty>
        ) : (
          <div className="space-y-1.5">
            {outcomes.map(([o, n]) => (
              <Bar key={o} label={o} value={n} max={maxOut} tone="sky" />
            ))}
          </div>
        )}
      </Section>

      {/* Voice quality */}
      <Section title="Voice quality" hint={`from ${data.voice.calls_with_metrics} call(s) with metrics — no audio recorded`}>
        {data.voice.calls_with_metrics === 0 ? (
          <Empty>No voice metrics yet — run a LiveKit call to populate these.</Empty>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="TTFA avg" value={ms(data.voice.ttfa_ms.avg)} />
            <Stat label="TTFA min / max" value={`${ms(data.voice.ttfa_ms.min)} / ${ms(data.voice.ttfa_ms.max)}`} />
            <Stat label="Avg response" value={ms(data.voice.avg_response_ms)} />
            <Stat label="Avg turns" value={data.voice.avg_turns ?? "—"} />
          </div>
        )}
      </Section>

      {/* Usage */}
      {Object.keys(data.usage_totals).length > 0 && (
        <Section title="Token / character usage" hint="summed from captured call metrics">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries(data.usage_totals).map(([k, v]) => (
              <Stat key={k} label={k.replace(/_/g, " ")} value={Math.round(v).toLocaleString()} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 p-4">
      <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-neutral-400 mt-0.5">{sub}</div>}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-[12px] text-neutral-400">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Bar({ label, value, max, tone = "brand" }: { label: string; value: number; max: number; tone?: "brand" | "sky" }) {
  const w = Math.max(3, Math.round((value / max) * 100));
  const cls = tone === "sky" ? "bg-sky-500/80" : "bg-brand-600";
  return (
    <div className="flex items-center gap-3 text-[13px]">
      <div className="w-32 flex-shrink-0 text-neutral-600 dark:text-neutral-300 truncate">{label}</div>
      <div className="flex-1 h-5 rounded bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
        <div className={`h-full ${cls} rounded`} style={{ width: `${w}%` }} />
      </div>
      <div className="w-8 text-right tabular-nums text-neutral-500">{value}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-neutral-400">{children}</p>;
}
