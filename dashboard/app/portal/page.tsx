"use client";

/**
 * Customer Portal — the clean, commercial face of PulseSales.
 *
 * No tiers, no debug, no admin sprawl — just: pick a contact, place an AI call,
 * watch the live transcript, and review recent calls. The admin dashboard
 * (everything else) is hidden from this role by middleware.
 */
import { useEffect, useMemo, useState } from "react";
import { api, type Lead, type Call } from "@/lib/api";
import { LiveKitCall } from "@/components/LiveKitCall";

export default function PortalPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.listLeads(), api.listCalls()])
      .then(([l, c]) => {
        setLeads(l);
        setCalls(c);
        if (l.length) setSelectedId(l[0].id);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  const selected = useMemo(() => leads.find((l) => l.id === selectedId), [leads, selectedId]);
  const recent = useMemo(
    () =>
      [...calls]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 6),
    [calls],
  );

  return (
    <div className="space-y-8">
      <section className="space-y-1.5">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Your AI sales caller</h1>
        <p className="text-[14px] text-neutral-500">
          Pick a contact and let your AI agent make the call. You'll see the
          conversation live, and it saves automatically when the call ends.
        </p>
      </section>

      {err && (
        <div className="rounded-ios border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-[13px] text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {/* Make a call */}
      <section className="rounded-2xl border border-neutral-200/70 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 md:p-6 space-y-4 shadow-ios">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Make a call</h2>
          <span className="text-[12px] text-neutral-400">{leads.length} contacts</span>
        </div>

        {loading ? (
          <div className="text-[14px] text-neutral-400">Loading…</div>
        ) : leads.length === 0 ? (
          <p className="text-[14px] text-neutral-500">No contacts yet. Ask your administrator to add some.</p>
        ) : (
          <>
            <label className="block">
              <span className="text-[13px] font-medium text-neutral-700 dark:text-neutral-300">Contact</span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="ios-input mt-1 w-full"
              >
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {l.company ? ` — ${l.company}` : ""}
                  </option>
                ))}
              </select>
            </label>

            {selected && (
              <p className="text-[13px] text-neutral-500">
                {selected.phone}
                {selected.notes ? ` · ${selected.notes}` : ""}
              </p>
            )}

            {selected && <LiveKitCall key={selected.id} lead={selected} />}
          </>
        )}
      </section>

      {/* Recent calls */}
      <section className="space-y-3">
        <h2 className="text-[15px] font-semibold">Recent calls</h2>
        {recent.length === 0 ? (
          <p className="text-[14px] text-neutral-400">No calls yet — make your first one above.</p>
        ) : (
          <div className="space-y-2">
            {recent.map((c) => {
              const lead = leads.find((l) => l.id === c.lead_id);
              return (
                <div
                  key={c.id}
                  className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium truncate">{lead?.name || "Unknown contact"}</div>
                    <div className="text-[12px] text-neutral-500 truncate">
                      {c.summary || c.outcome || c.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <OutcomePill outcome={c.outcome} status={c.status} />
                    <span className="text-[11px] text-neutral-400 tabular-nums">
                      {new Date(c.started_at ?? c.created_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function OutcomePill({ outcome, status }: { outcome: string | null; status: string }) {
  const label = outcome || status;
  const good = outcome === "qualified" || outcome === "callback";
  const bad = outcome === "not_interested" || status === "failed";
  const cls = good
    ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
    : bad
      ? "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
      : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300";
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize ${cls}`}>{label.replace(/_/g, " ")}</span>;
}
