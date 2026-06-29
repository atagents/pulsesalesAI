"use client";
import { useEffect, useRef, useState } from "react";
import { api, Lead, Call, LeadStateEvent } from "@/lib/api";
import {
  VOICE_TIERS,
  VoiceTier,
  TIER_BY_VALUE,
  getAccountDefaultTier,
  formatCost,
  tierColor,
} from "@/lib/voiceTiers";

const ALL_STATES = [
  "new", "contacting", "qualified", "demo_scheduled", "demo_completed",
  "proposal_sent", "won", "lost", "no_answer", "voicemail", "callback",
  "error", "snoozed",
];
const RETRY_STATES = new Set(["no_answer", "voicemail", "callback", "error"]);

// ── CSV helpers ────────────────────────────────────────────────────────────

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/['"]/g, ""));
  return lines.slice(1).map(line => {
    // Minimal CSV parse — handles quoted fields with commas inside
    const values: string[] = [];
    let cur = "", inQ = false;
    for (const ch of line + ",") {
      if (ch === '"') { inQ = !inQ; continue; }
      if (ch === "," && !inQ) { values.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

function exportCSV(leads: Lead[]) {
  const cols: (keyof Lead)[] = ["name", "phone", "company", "email", "notes", "workflow_state"];
  const header = cols.join(",");
  const rows = leads.map(l =>
    cols.map(c => `"${String(l[c] ?? "").replace(/"/g, '""')}"`).join(",")
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement("a"), {
    href: url,
    download: `pulsesales-leads-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  a.click();
  URL.revokeObjectURL(url);
}

// ── Page ──────────────────────────────────────────────────────────────────

export default function LeadsPage() {
  const [leads, setLeads]       = useState<Lead[]>([]);
  const [calls, setCalls]       = useState<Call[]>([]);
  const [triggers, setTriggers] = useState<Record<string, string[]>>({});
  const [form, setForm]         = useState({ name: "", phone: "", company: "", notes: "" });

  const [busy, setBusy]               = useState(false);
  const [err, setErr]                 = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Expand & inline notes
  const [expandedLead, setExpandedLead] = useState<string | null>(null);
  const [editNotes, setEditNotes]       = useState<string>("");
  const [savingNotes, setSavingNotes]   = useState(false);
  // Per-lead workflow_state audit log, fetched lazily on expand.
  const [history, setHistory] = useState<Record<string, LeadStateEvent[]>>({});

  // Search & filter
  const [search, setSearch]           = useState("");
  const [stateFilter, setStateFilter] = useState("all");

  // CSV import
  const fileRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows]     = useState<Record<string, string>[] | null>(null);
  const [importErr, setImportErr]       = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<string | null>(null);

  async function refresh() {
    try {
      const [ls, cs] = await Promise.all([api.listLeads(), api.listCalls()]);
      setLeads(ls);
      setCalls(cs);
      const t: Record<string, string[]> = {};
      await Promise.all(ls.map(async l => {
        try { t[l.id] = await api.leadTriggers(l.id); } catch { t[l.id] = []; }
      }));
      setTriggers(t);
    } catch (e: any) { setErr(e.message); }
  }
  useEffect(() => { refresh(); }, []);

  // ── Derived ───────────────────────────────────────────────────────────
  const filtered = leads.filter(l => {
    const q = search.toLowerCase();
    const matchSearch = !q ||
      l.name.toLowerCase().includes(q) ||
      (l.company ?? "").toLowerCase().includes(q) ||
      l.phone.includes(q);
    const matchState = stateFilter === "all" || l.workflow_state === stateFilter;
    return matchSearch && matchState;
  });

  // ── Actions ───────────────────────────────────────────────────────────
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await api.createLead(form); setForm({ name: "", phone: "", company: "", notes: "" }); await refresh(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function loadHistory(id: string) {
    try { const h = await api.leadHistory(id); setHistory(prev => ({ ...prev, [id]: h })); }
    catch { /* leave prior/undefined — panel shows empty/loading */ }
  }

  async function call(id: string) {
    setBusy(true); setErr(null);
    try { await api.triggerCall(id); await refresh(); await loadHistory(id); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function advance(id: string, trigger: string) {
    if (!trigger) return;
    setBusy(true); setErr(null);
    try { await api.advanceLead(id, trigger); await refresh(); await loadHistory(id); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function deleteLead(id: string) {
    setBusy(true); setErr(null); setConfirmDelete(null);
    try { await api.deleteLead(id); await refresh(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function saveNotes(id: string) {
    setSavingNotes(true);
    try { await api.updateLead(id, { notes: editNotes }); await refresh(); setExpandedLead(null); }
    catch (e: any) { setErr(e.message); }
    finally { setSavingNotes(false); }
  }

  function toggleExpand(l: Lead) {
    if (expandedLead === l.id) { setExpandedLead(null); return; }
    setExpandedLead(l.id);
    setEditNotes(l.notes ?? "");
    loadHistory(l.id);
  }

  // ── CSV import ────────────────────────────────────────────────────────
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErr(null);
    const reader = new FileReader();
    reader.onload = ev => {
      const rows = parseCSV(ev.target?.result as string);
      if (rows.length === 0) { setImportErr("No valid rows found. Check headers: name, phone, company, email, notes"); return; }
      const missing = rows.filter(r => !r.name || !r.phone);
      if (missing.length > 0) { setImportErr(`${missing.length} row(s) are missing name or phone and will be skipped.`); }
      setImportRows(rows.filter(r => r.name && r.phone));
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  async function runImport() {
    if (!importRows) return;
    setBusy(true); setImportProgress(null);
    let done = 0;
    for (const row of importRows) {
      try {
        await api.createLead({ name: row.name, phone: row.phone, company: row.company || undefined, email: row.email || undefined, notes: row.notes || undefined });
        done++;
        setImportProgress(`Importing… ${done}/${importRows.length}`);
      } catch {}
    }
    setImportRows(null);
    setImportProgress(null);
    setBusy(false);
    await refresh();
  }

  // ── Render ────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Leads</h1>

      {/* Add lead form */}
      <form onSubmit={submit} className="space-y-3 max-w-3xl rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 shadow-ios-sm p-4">
        <div className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Add lead</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <Field label="Name *"    value={form.name}    onChange={v => setForm({ ...form, name: v })}    required />
          <Field label="Phone *"   value={form.phone}   onChange={v => setForm({ ...form, phone: v })}   required />
          <Field label="Company"   value={form.company} onChange={v => setForm({ ...form, company: v })} />
        </div>
        <label className="text-xs flex flex-col gap-1">
          <span className="text-neutral-600 dark:text-neutral-400">
            Notes <span className="text-neutral-400">— passed to the agent as context for this lead</span>
          </span>
          <textarea rows={3}
            className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand transition-shadow"
            placeholder="e.g. VP Engineering, 200-person fintech. Replied to our LinkedIn post. Evaluating Vapi vs Retell."
            value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })} />
        </label>
        <button disabled={busy}
          className="ios-press h-9 rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-4 text-sm font-medium shadow-ios disabled:opacity-50">
          {busy ? "Adding…" : "Add lead"}
        </button>
      </form>

      {err && (
        <div className="text-sm text-red-600 flex gap-2">
          <span>{err}</span>
          <button onClick={() => setErr(null)} className="opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      {/* CSV import preview */}
      {importRows && (
        <div className="rounded-lg border border-sky-300 bg-sky-50 dark:bg-sky-950 dark:border-sky-700 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{importRows.length} leads ready to import</span>
            <button onClick={() => setImportRows(null)} className="text-xs opacity-60 hover:opacity-100">Cancel</button>
          </div>
          {importErr && <div className="text-xs text-amber-700 dark:text-amber-300">{importErr}</div>}
          <div className="overflow-auto max-h-40 rounded border border-sky-200 dark:border-sky-800">
            <table className="w-full text-xs">
              <thead className="bg-sky-100 dark:bg-sky-900">
                <tr>
                  {["name", "phone", "company", "email", "notes"].map(h => (
                    <th key={h} className="p-2 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {importRows.slice(0, 5).map((r, i) => (
                  <tr key={i} className="border-t border-sky-200 dark:border-sky-800">
                    {["name", "phone", "company", "email", "notes"].map(h => (
                      <td key={h} className="p-2 truncate max-w-[120px]">{r[h] || "—"}</td>
                    ))}
                  </tr>
                ))}
                {importRows.length > 5 && (
                  <tr className="border-t border-sky-200 dark:border-sky-800">
                    <td className="p-2 text-neutral-400" colSpan={5}>…and {importRows.length - 5} more</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <button onClick={runImport} disabled={busy}
            className="h-9 rounded bg-sky-600 hover:bg-sky-500 text-white px-4 text-sm disabled:opacity-50">
            {importProgress ?? `Import ${importRows.length} leads`}
          </button>
        </div>
      )}

      {/* Toolbar: search, filter, import, export */}
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="search"
          placeholder="Search name, company, phone…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="h-9 rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/60 px-3 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand transition-shadow"
        />
        <select
          value={stateFilter}
          onChange={e => setStateFilter(e.target.value)}
          className="h-9 rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
        >
          <option value="all">All states</option>
          {ALL_STATES.map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <span className="text-xs text-neutral-400 tabular-nums">
          {filtered.length} of {leads.length}
        </span>
        <div className="ml-auto flex gap-2">
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
          <button
            onClick={async () => {
              setBusy(true); setErr(null);
              try { await api.generateDemoLeads(12); await refresh(); }
              catch (e: any) { setErr(e.message); }
              finally { setBusy(false); }
            }}
            disabled={busy}
            className="ios-press h-9 rounded-ios border border-brand-400 text-brand-700 dark:text-brand-300 px-3 text-xs hover:bg-brand-50 dark:hover:bg-brand-900/30 disabled:opacity-40"
            title="Add 12 realistic random leads (with history & calls) to the demo"
          >
            Generate demo
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="ios-press h-9 rounded-ios border border-neutral-200/70 dark:border-neutral-800 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Import CSV
          </button>
          <button
            onClick={() => exportCSV(filtered)}
            disabled={filtered.length === 0}
            className="ios-press h-9 rounded-ios border border-neutral-200/70 dark:border-neutral-800 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* Leads table */}
      <div className="rounded-ios-lg border border-neutral-200/70 dark:border-neutral-800 overflow-x-auto">
        <table className="w-full text-sm min-w-[680px]">
          <thead className="bg-neutral-100 dark:bg-neutral-900 text-left">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Company</th>
              <th className="p-3">Phone</th>
              <th className="p-3">State</th>
              <th className="p-3">Tier</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(l => {
              const next       = triggers[l.id] || [];
              const callable   = next.includes("call_started");
              const others     = next.filter(t => t !== "call_started");
              const confirming = confirmDelete === l.id;
              const isOpen     = expandedLead === l.id;
              const leadCalls  = calls.filter(c => c.lead_id === l.id)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

              return [
                <tr key={l.id}
                  className={`border-t border-neutral-200 dark:border-neutral-800 ${
                    isOpen ? "bg-neutral-50 dark:bg-neutral-900/60" : "hover:bg-neutral-50 dark:hover:bg-neutral-900/40"
                  }`}
                >
                  <td className="p-3">
                    <button
                      onClick={() => toggleExpand(l)}
                      className="font-medium hover:underline text-left"
                    >
                      {l.name}
                    </button>
                  </td>
                  <td className="p-3 text-neutral-500">{l.company || "—"}</td>
                  <td className="p-3 font-mono text-xs">{l.phone}</td>
                  <td className="p-3"><StateBadge state={l.workflow_state} /></td>
                  <td className="p-3">
                    <TierBadge
                      tier={(l.voice_tier as VoiceTier | null) ?? getAccountDefaultTier()}
                      inherited={!l.voice_tier}
                    />
                  </td>
                  <td className="p-3">
                    <div className="flex gap-2 items-center flex-wrap">
                      {callable && (
                        <button onClick={() => call(l.id)} disabled={busy}
                          className="rounded border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50">
                          {RETRY_STATES.has(l.workflow_state) ? "Retry" : "Call"}
                        </button>
                      )}
                      {others.length > 0 && (
                        <select disabled={busy} defaultValue=""
                          onChange={e => { const v = e.target.value; e.target.value = ""; advance(l.id, v); }}
                          className="h-7 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-xs">
                          <option value="" disabled>Advance…</option>
                          {others.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      )}
                      {next.length === 0 && <span className="text-xs text-neutral-400">terminal</span>}
                      <button onClick={() => toggleExpand(l)}
                        className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                        {isOpen ? "▲ less" : "▼ history"}
                      </button>
                      {!confirming ? (
                        <button onClick={() => setConfirmDelete(l.id)} disabled={busy}
                          className="rounded px-2 py-1 text-xs text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50 ml-auto">
                          Delete
                        </button>
                      ) : (
                        <span className="flex gap-1 items-center ml-auto">
                          <span className="text-xs text-neutral-500">Remove?</span>
                          <button onClick={() => deleteLead(l.id)} disabled={busy}
                            className="rounded px-2 py-1 text-xs bg-red-600 hover:bg-red-500 text-white">
                            Yes
                          </button>
                          <button onClick={() => setConfirmDelete(null)}
                            className="rounded px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                            No
                          </button>
                        </span>
                      )}
                    </div>
                  </td>
                </tr>,

                // ── Expanded: call history + notes editor ──────────────
                isOpen && (
                  <tr key={`${l.id}-expand`}
                    className="border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60">
                    <td colSpan={6} className="p-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                        {/* State history (audit log) + Call history */}
                        <div className="space-y-6">

                        {/* State history (audit log) */}
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                            State history ({(history[l.id] ?? []).length})
                          </div>
                          {history[l.id] === undefined ? (
                            <p className="text-sm text-neutral-400">Loading…</p>
                          ) : history[l.id].length === 0 ? (
                            <p className="text-sm text-neutral-400">No transitions recorded yet.</p>
                          ) : (
                            <ol className="space-y-1.5">
                              {history[l.id].map(ev => (
                                <li key={ev.id} className="flex items-center gap-1.5 text-xs flex-wrap">
                                  <StateBadge state={ev.from_state ?? "new"} />
                                  <span className="text-neutral-400">→</span>
                                  <StateBadge state={ev.to_state} />
                                  {ev.trigger && (
                                    <span className="font-mono text-neutral-500">{ev.trigger}</span>
                                  )}
                                  <SourceTag source={ev.source} />
                                  <span className="ml-auto text-neutral-400 tabular-nums">
                                    {new Date(ev.created_at).toLocaleString([], {
                                      month: "short", day: "numeric",
                                      hour: "2-digit", minute: "2-digit",
                                    })}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>

                        {/* Call history */}
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                            Call history ({leadCalls.length})
                          </div>
                          {leadCalls.length === 0 ? (
                            <p className="text-sm text-neutral-400">No calls yet.</p>
                          ) : (
                            <div className="space-y-1.5">
                              {leadCalls.map(c => (
                                <div key={c.id}
                                  className="rounded border border-neutral-200 dark:border-neutral-700 p-2.5 space-y-1">
                                  <div className="flex gap-2 items-center">
                                    <CallStatusPill status={c.status} />
                                    <span className="text-xs text-neutral-500">
                                      {c.outcome ?? "no outcome"}
                                    </span>
                                    <span className="ml-auto text-xs text-neutral-400 tabular-nums">
                                      {new Date(c.started_at ?? c.created_at).toLocaleString([], {
                                        month: "short", day: "numeric",
                                        hour: "2-digit", minute: "2-digit",
                                      })}
                                    </span>
                                  </div>
                                  {c.ttfa_ms != null && (
                                    <div className="text-[11px] text-neutral-400 tabular-nums">
                                      ⚡ {c.ttfa_ms}ms first audio
                                      {c.avg_response_ms != null && <> · {c.avg_response_ms}ms avg</>}
                                      {c.turn_count != null && <> · {c.turn_count} turns</>}
                                    </div>
                                  )}
                                  {c.transcript && (
                                    <details className="text-xs">
                                      <summary className="cursor-pointer text-neutral-400 hover:text-neutral-600">
                                        View transcript
                                      </summary>
                                      <div className="mt-2 space-y-1 max-h-40 overflow-auto pr-1">
                                        {c.transcript.split("\n").filter(Boolean).map((line, i) => {
                                          const isAgent = /^Agent:/i.test(line);
                                          const isUser  = /^User:/i.test(line);
                                          return (
                                            <div key={i} className="flex gap-2">
                                              <span className={`w-8 flex-shrink-0 font-mono ${
                                                isAgent ? "text-emerald-600" : isUser ? "text-sky-600" : "text-neutral-400"
                                              }`}>
                                                {isAgent ? "A" : isUser ? "U" : "—"}
                                              </span>
                                              <span className="text-neutral-700 dark:text-neutral-300">
                                                {line.replace(/^(Agent:|User:)\s*/i, "")}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </details>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        </div>

                        {/* Notes editor + voice tier */}
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                              Voice tier
                            </div>
                            <LeadVoiceTierPicker
                              lead={l}
                              onChange={async (next) => {
                                try {
                                  await api.updateLead(l.id, { voice_tier: next });
                                  await refresh();
                                } catch (e: any) { setErr(e.message); }
                              }}
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                              Notes (agent context)
                            </div>
                            <textarea
                              rows={5}
                              value={editNotes}
                              onChange={e => setEditNotes(e.target.value)}
                              placeholder="Add context for the agent — role, pain points, recent trigger…"
                              className="w-full rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2 py-1.5 text-sm"
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() => saveNotes(l.id)}
                                disabled={savingNotes}
                                className="h-8 rounded bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 px-3 text-xs disabled:opacity-50"
                              >
                                {savingNotes ? "Saving…" : "Save notes"}
                              </button>
                              <button
                                onClick={() => setExpandedLead(null)}
                                className="h-8 rounded border border-neutral-300 dark:border-neutral-700 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                              >
                                Close
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                ),
              ];
            })}
            {filtered.length === 0 && (
              <tr>
                <td className="p-6 text-center text-neutral-500" colSpan={6}>
                  {leads.length === 0
                    ? "No leads yet — add one above or import a CSV."
                    : "No leads match your search."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* CSV format hint */}
      <details className="text-xs text-neutral-400">
        <summary className="cursor-pointer">CSV import format</summary>
        <pre className="mt-2 rounded bg-neutral-100 dark:bg-neutral-900 p-3 overflow-auto">{
`name,phone,company,email,notes
Alice Chen,+1-555-0101,Acme Corp,alice@acme.com,VP Engineering — evaluating call automation
Bob Smith,+1-555-0102,Globex,bob@globex.com,`
        }</pre>
        <p className="mt-1">Required: <strong>name</strong>, <strong>phone</strong>. Optional: company, email, notes.</p>
      </details>
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function Field({ label, value, onChange, required }: {
  label: string; value: string; onChange: (v: string) => void; required?: boolean;
}) {
  return (
    <label className="text-xs flex flex-col gap-1">
      <span className="text-neutral-600 dark:text-neutral-400">{label}</span>
      <input
        className="h-9 rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/60 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand transition-shadow"
        value={value}
        onChange={e => onChange(e.target.value)}
        required={required}
      />
    </label>
  );
}

function StateBadge({ state }: { state: string }) {
  const cls =
    state === "won"  ? "bg-emerald-200 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100" :
    state === "lost" ? "bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-100" :
    ["qualified", "demo_scheduled", "demo_completed", "proposal_sent"].includes(state)
                    ? "bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100" :
    RETRY_STATES.has(state)
                    ? "bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100"
                    : "bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300";
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${cls}`}>{state}</span>;
}

function SourceTag({ source }: { source: string }) {
  const label = source === "manual_edit" ? "edit" : source;
  const cls =
    source === "agent"   ? "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-200" :
    source === "webhook" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" :
    source === "call"    ? "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200" :
                           "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300";
  return (
    <span title={`source: ${source}`} className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${cls}`}>
      {label}
    </span>
  );
}

function CallStatusPill({ status }: { status: string }) {
  const cls =
    status === "completed" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" :
    status === "failed"    ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200" :
    status === "dialing"   ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" :
                             "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400";
  return <span className={`rounded px-1.5 py-0.5 text-xs ${cls}`}>{status}</span>;
}

function LeadVoiceTierPicker({
  lead, onChange,
}: { lead: Lead; onChange: (t: VoiceTier | null) => void }) {
  const accountDefault = typeof window !== "undefined" ? getAccountDefaultTier() : "balanced";
  const effective = (lead.voice_tier as VoiceTier | null) ?? accountDefault;
  const inheriting = !lead.voice_tier;
  const meta = TIER_BY_VALUE[effective];

  return (
    <div className="space-y-2">
      <select
        value={lead.voice_tier ?? "__inherit__"}
        onChange={e => {
          const v = e.target.value;
          onChange(v === "__inherit__" ? null : (v as VoiceTier));
        }}
        className="w-full h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
      >
        <option value="__inherit__">Inherit account default ({accountDefault})</option>
        {VOICE_TIERS.map(t => (
          <option key={t.value} value={t.value}>
            {t.shortLabel} — {formatCost(t.costPerMinUSD)} {t.recommended ? "★" : ""}
          </option>
        ))}
      </select>
      <div className="text-xs text-neutral-500 leading-relaxed">
        <span className={tierColor(effective)}>● </span>
        {inheriting ? <span className="text-neutral-400">(inherited) </span> : null}
        <b>{meta.shortLabel}</b> — {meta.stack}. ~{formatCost(meta.costPerMinUSD)}, {meta.latencyMs[0]}–{meta.latencyMs[1]}ms latency.
        {!meta.available && (
          <span className="text-amber-600 dark:text-amber-500"> Falls back to Balanced until integration ships.</span>
        )}
      </div>
    </div>
  );
}

function TierBadge({ tier, inherited }: { tier: VoiceTier; inherited: boolean }) {
  const meta = TIER_BY_VALUE[tier];
  return (
    <span
      title={inherited ? `Inherited account default (${meta.shortLabel})` : `Per-lead override: ${meta.shortLabel}`}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${tierColor(tier)} bg-neutral-100 dark:bg-neutral-800`}
    >
      {inherited ? "·" : "●"} {meta.shortLabel}
    </span>
  );
}
