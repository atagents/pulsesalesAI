"use client";
import { useEffect, useState } from "react";
import { api, Call } from "@/lib/api";

function fmtDuration(startedAt: string | null, endedAt: string | null): string {
  if (!startedAt || !endedAt) return "—";
  const secs = Math.floor(
    (new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000
  );
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

function TranscriptView({ raw }: { raw: string | null }) {
  if (!raw) return <p className="text-sm text-neutral-500 italic">No transcript captured.</p>;

  return (
    <div className="space-y-1.5">
      {raw
        .split("\n")
        .filter(Boolean)
        .map((line, i) => {
          const isAgent = /^Agent:/i.test(line);
          const isUser  = /^User:/i.test(line);
          const text    = line.replace(/^(Agent:|User:)\s*/i, "").trimStart();
          return (
            <div key={i} className="text-sm flex gap-3">
              <span className={`font-mono text-xs w-10 flex-shrink-0 pt-px ${
                isAgent ? "text-emerald-600" :
                isUser  ? "text-sky-600"     :
                          "text-neutral-400"
              }`}>
                {isAgent ? "Agent" : isUser ? "User" : "—"}
              </span>
              <span className="text-neutral-800 dark:text-neutral-200">{text || line}</span>
            </div>
          );
        })}
    </div>
  );
}

export default function CallsPage() {
  const [calls, setCalls]       = useState<Call[]>([]);
  const [leadMap, setLeadMap]   = useState<Record<string, string>>({});
  const [open, setOpen]         = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe]     = useState<boolean>(false);
  const [busy, setBusy]                   = useState<string | null>(null);
  const [err, setErr]                     = useState<string | null>(null);

  useEffect(() => {
    // Fetch leads once for name lookup; they change rarely.
    api.listLeads()
      .then(ls => {
        const m: Record<string, string> = {};
        ls.forEach(l => { m[l.id] = l.name + (l.company ? ` — ${l.company}` : ""); });
        setLeadMap(m);
      })
      .catch(() => {});
  }, []);

  async function refresh() {
    try { setCalls(await api.listCalls()); } catch {}
  }

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const data = await api.listCalls();
        if (alive) setCalls(data);
      } catch {}
    };
    tick();
    const id = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  async function deleteOne(id: string) {
    setBusy(id); setErr(null); setConfirmDelete(null);
    try { await api.deleteCall(id); await refresh(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(null); }
  }

  async function wipeAll() {
    setBusy("ALL"); setErr(null); setConfirmWipe(false);
    try { await api.deleteAllCalls(); await refresh(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">Calls</h1>

        {calls.length > 0 && (
          !confirmWipe ? (
            <button
              onClick={() => setConfirmWipe(true)}
              disabled={!!busy}
              className="h-9 rounded border border-red-300 dark:border-red-800 px-3 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
              title="Delete every call record (leads are unaffected)"
            >
              Wipe all calls
            </button>
          ) : (
            <span className="flex items-center gap-2">
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                Delete all <b>{calls.length}</b> calls?
              </span>
              <button
                onClick={wipeAll}
                disabled={!!busy}
                className="h-9 rounded bg-red-600 hover:bg-red-500 text-white px-3 text-xs disabled:opacity-50"
              >
                {busy === "ALL" ? "Wiping…" : "Yes, wipe all"}
              </button>
              <button
                onClick={() => setConfirmWipe(false)}
                className="h-9 rounded border border-neutral-300 dark:border-neutral-700 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Cancel
              </button>
            </span>
          )
        )}
      </div>

      {err && (
        <div className="rounded border border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800 p-3 text-sm flex justify-between gap-2">
          <span>{err}</span>
          <button onClick={() => setErr(null)} className="text-xs opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      <div className="rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-neutral-100 dark:bg-neutral-900 text-left">
            <tr>
              <th className="p-3">Lead</th>
              <th className="p-3">When</th>
              <th className="p-3">Duration</th>
              <th className="p-3">Status</th>
              <th className="p-3">Outcome</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {calls.map(c => (
              <CallRow
                key={c.id}
                c={c}
                leadName={leadMap[c.lead_id] || c.lead_id.slice(0, 8) + "…"}
                open={open === c.id}
                busy={busy === c.id}
                confirming={confirmDelete === c.id}
                onToggle={() => setOpen(open === c.id ? null : c.id)}
                onAskDelete={() => setConfirmDelete(c.id)}
                onCancelDelete={() => setConfirmDelete(null)}
                onConfirmDelete={() => deleteOne(c.id)}
              />
            ))}
            {calls.length === 0 && (
              <tr>
                <td className="p-6 text-center text-neutral-500" colSpan={6}>
                  No calls yet — trigger one from the Leads tab or Test Call page.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "completed"   ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" :
    status === "failed"      ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200" :
    status === "in_progress" ? "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200" :
    status === "dialing"     ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" :
                               "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400";
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${cls}`}>{status}</span>;
}

function CallRow({
  c, leadName, open, busy, confirming,
  onToggle, onAskDelete, onCancelDelete, onConfirmDelete,
}: {
  c: Call;
  leadName: string;
  open: boolean;
  busy: boolean;
  confirming: boolean;
  onToggle: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  return (
    <>
      <tr className="border-t border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
        <td className="p-3 font-medium">{leadName}</td>
        <td className="p-3 text-xs text-neutral-500 font-mono">
          {new Date(c.started_at ?? c.created_at).toLocaleString()}
        </td>
        <td className="p-3 text-xs font-mono">{fmtDuration(c.started_at, c.ended_at)}</td>
        <td className="p-3"><StatusBadge status={c.status} /></td>
        <td className="p-3 text-xs">{c.outcome || <span className="text-neutral-400">—</span>}</td>
        <td className="p-3">
          <div className="flex gap-2 items-center justify-end">
            <button
              onClick={onToggle}
              className="text-xs underline text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              {open ? "hide" : "transcript"}
            </button>
            {!confirming ? (
              <button
                onClick={onAskDelete}
                disabled={busy}
                className="rounded px-2 py-1 text-xs text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
                title="Delete this call record"
              >
                {busy ? "…" : "Delete"}
              </button>
            ) : (
              <span className="flex gap-1 items-center">
                <span className="text-xs text-neutral-500">Remove?</span>
                <button
                  onClick={onConfirmDelete}
                  disabled={busy}
                  className="rounded px-2 py-1 text-xs bg-red-600 hover:bg-red-500 text-white"
                >
                  Yes
                </button>
                <button
                  onClick={onCancelDelete}
                  className="rounded px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  No
                </button>
              </span>
            )}
          </div>
        </td>
      </tr>

      {open && (
        <tr className="border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50">
          <td colSpan={6} className="p-5 space-y-4">
            {c.summary && (
              <div>
                <div className="text-xs uppercase tracking-wide text-neutral-500 mb-1.5">Summary</div>
                <p className="text-sm text-neutral-700 dark:text-neutral-300">{c.summary}</p>
              </div>
            )}
            <div>
              <div className="text-xs uppercase tracking-wide text-neutral-500 mb-2">Transcript</div>
              <div className="max-h-96 overflow-auto pr-1">
                <TranscriptView raw={c.transcript} />
              </div>
            </div>
            <div className="text-xs text-neutral-400 font-mono">
              Call ID: {c.id} · Provider: {c.provider}
              {c.provider_call_id && ` · Session: ${c.provider_call_id}`}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
