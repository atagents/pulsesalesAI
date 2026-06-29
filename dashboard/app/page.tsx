"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, Lead, Call } from "@/lib/api";

const FUNNEL_STATES = [
  "new", "contacting", "qualified",
  "demo_scheduled", "demo_completed", "proposal_sent", "won",
];
const BRANCH_STATES = ["no_answer", "voicemail", "callback", "error", "snoozed", "lost"];

const STATE_LABELS: Record<string, string> = {
  new: "New",
  contacting: "Contacting",
  qualified: "Qualified",
  demo_scheduled: "Demo scheduled",
  demo_completed: "Demo completed",
  proposal_sent: "Proposal sent",
  won: "Won",
  no_answer: "No answer",
  voicemail: "Voicemail",
  callback: "Callback",
  error: "Error",
  snoozed: "Snoozed",
  lost: "Lost",
};

export default function OverviewPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [calls, setCalls]  = useState<Call[]>([]);
  const [leadMap, setLeadMap] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const [ls, cs] = await Promise.all([api.listLeads(), api.listCalls()]);
        if (!alive) return;
        setLeads(ls);
        setCalls(cs);
        const m: Record<string, string> = {};
        ls.forEach(l => { m[l.id] = l.name + (l.company ? ` — ${l.company}` : ""); });
        setLeadMap(m);
        setErr(null);
      } catch (e: any) {
        if (alive) setErr(e?.message || String(e));
      } finally {
        if (alive) setLoaded(true);
      }
    }
    load();
    const id = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // ── Derived metrics ────────────────────────────────────────────────────────
  const total      = leads.length;
  const won        = leads.filter(l => l.workflow_state === "won").length;
  const lost       = leads.filter(l => l.workflow_state === "lost").length;
  const qualPlus   = leads.filter(l =>
    ["qualified", "demo_scheduled", "demo_completed", "proposal_sent", "won"].includes(l.workflow_state)
  ).length;
  const convRate   = won + lost > 0 ? ((won / (won + lost)) * 100).toFixed(1) + "%" : "—";

  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const callsToday = calls.filter(c => c.started_at && new Date(c.started_at) >= todayStart).length;

  const stateCounts = Object.fromEntries(
    [...FUNNEL_STATES, ...BRANCH_STATES].map(s => [
      s, leads.filter(l => l.workflow_state === s).length,
    ])
  );
  const maxFunnelCount = Math.max(...FUNNEL_STATES.map(s => stateCounts[s] ?? 0), 1);

  const recentCalls = [...calls]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="text-sm text-neutral-500 mt-1 flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-ios-green animate-pulse" />
          Live · refreshes every 10s
        </p>
      </div>

      {err && (
        <div className="rounded-ios-lg border border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800 p-4 text-sm">
          API error: {err}. Check that the backend is running on port 8000.
        </div>
      )}

      {loaded && total === 0 && !err ? (
        <EmptyState />
      ) : (
        <>
          {/* ── Metric cards ──────────────────────────────────────────────────── */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <MetricCard label="Total leads"    value={total}         />
            <MetricCard label="Qualified +"    value={qualPlus}      sub={total > 0 ? `${((qualPlus / total) * 100).toFixed(0)}% of total` : undefined} />
            <MetricCard label="Won"            value={won}           highlight={won > 0} />
            <MetricCard label="Calls today"    value={callsToday}    />
            <MetricCard label="Win rate"       value={convRate}      highlight={won > 0} />
          </div>

          {/* ── Pipeline funnel ───────────────────────────────────────────────── */}
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Pipeline</h2>
            <div className="rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 shadow-ios-sm overflow-hidden">
              {FUNNEL_STATES.map((s, i) => {
                const count = stateCounts[s] ?? 0;
                const pct   = Math.round((count / maxFunnelCount) * 100);
                return (
                  <div key={s} className={`flex items-center gap-3 px-4 py-2.5 ${
                    i > 0 ? "border-t border-neutral-200/70 dark:border-neutral-800/70" : ""
                  }`}>
                    <div className="w-36 flex-shrink-0 text-xs text-neutral-600 dark:text-neutral-400">
                      {STATE_LABELS[s]}
                    </div>
                    <div className="flex-1 h-4 bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          s === "won" ? "bg-success-gradient" : "bg-brand-500"
                        }`}
                        style={{ width: count === 0 ? "0%" : `${Math.max(pct, 3)}%` }}
                      />
                    </div>
                    <div className="w-8 text-right text-sm font-semibold tabular-nums">{count}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── Branch / holding states ───────────────────────────────────────── */}
          {BRANCH_STATES.some(s => (stateCounts[s] ?? 0) > 0) && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Holding states</h2>
              <div className="flex flex-wrap gap-2">
                {BRANCH_STATES.filter(s => (stateCounts[s] ?? 0) > 0).map(s => (
                  <span key={s} className="rounded-full border border-neutral-200/70 dark:border-neutral-700 bg-white/60 dark:bg-neutral-950/40 px-3 py-1 text-xs">
                    {STATE_LABELS[s]}: <strong>{stateCounts[s]}</strong>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* ── Recent calls ──────────────────────────────────────────────────── */}
          {recentCalls.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Recent calls</h2>
              <div className="rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 shadow-ios-sm overflow-hidden divide-y divide-neutral-200/70 dark:divide-neutral-800/70">
                {recentCalls.map(c => (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <div className="flex-1 font-medium truncate">
                      {leadMap[c.lead_id] || "Unknown lead"}
                    </div>
                    <StatusPill status={c.status} />
                    <div className="text-xs text-neutral-500 w-24 text-right tabular-nums">
                      {c.outcome || "—"}
                    </div>
                    <div className="text-xs text-neutral-400 w-28 text-right tabular-nums">
                      {new Date(c.started_at ?? c.created_at).toLocaleString([], {
                        month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 shadow-ios-sm p-10 text-center">
      <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-ios-lg bg-brand-gradient text-white shadow-ios">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 11h-6M19 8v6" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold">No leads yet</h2>
      <p className="mt-1 text-sm text-neutral-500 max-w-sm mx-auto">
        Add your first lead, import a CSV, or spin up a demo portfolio to see the pipeline come alive.
      </p>
      <Link
        href="/leads"
        className="ios-press mt-5 inline-flex items-center rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-medium shadow-ios"
      >
        Go to Leads
      </Link>
    </div>
  );
}

function MetricCard({ label, value, sub, highlight }: {
  label: string; value: number | string; sub?: string; highlight?: boolean;
}) {
  return (
    <div className={`rounded-ios-lg border p-4 space-y-1 shadow-ios-sm ${
      highlight
        ? "border-emerald-300/70 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800"
        : "border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40"
    }`}>
      <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={`text-3xl font-semibold tabular-nums ${highlight ? "text-emerald-700 dark:text-emerald-300" : ""}`}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-neutral-400">{sub}</div>}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === "completed"   ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" :
    status === "failed"      ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200" :
    status === "dialing"     ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" :
                               "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400";
  return <span className={`rounded px-2 py-0.5 text-xs font-medium flex-shrink-0 ${cls}`}>{status}</span>;
}
