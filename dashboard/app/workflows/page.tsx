import { api } from "@/lib/api";

export default async function WorkflowsPage() {
  let data: Awaited<ReturnType<typeof api.getWorkflow>> | null = null;
  let err: string | null = null;
  try { data = await api.getWorkflow(); } catch (e: any) { err = e?.message || String(e); }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Workflow</h1>
      <p className="text-sm text-neutral-500">
        Edit <code className="font-mono">backend/app/workflows/engine.py</code> to redesign the
        flow. The dashboard renders whatever the API returns.
      </p>
      {err && <div className="text-sm text-red-600">{err}</div>}
      {data && (
        <>
          <div>
            <div className="text-xs uppercase text-neutral-500 mb-2">States</div>
            <div className="flex flex-wrap gap-2">
              {data.states.map(s => (
                <span key={s} className={`rounded px-2 py-1 text-xs border ${data!.terminal.includes(s)
                  ? "border-emerald-500 text-emerald-600"
                  : "border-neutral-300 dark:border-neutral-700"}`}>{s}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase text-neutral-500 mb-2">Transitions</div>
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-neutral-100 dark:bg-neutral-900 text-left">
                  <tr><th className="p-3">From</th><th className="p-3">Trigger</th><th className="p-3">To</th></tr>
                </thead>
                <tbody>
                  {data.transitions.map((t, i) => (
                    <tr key={i} className="border-t border-neutral-200 dark:border-neutral-800">
                      <td className="p-3 font-mono">{t.from}</td>
                      <td className="p-3 font-mono text-xs">{t.trigger}</td>
                      <td className="p-3 font-mono">{t.to}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
