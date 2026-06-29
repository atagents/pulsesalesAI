"use client";
import { useEffect, useState } from "react";
import { api, User, UserInput } from "@/lib/api";
import { SECTION_PERMISSIONS, CAPABILITY_PERMISSIONS } from "@/lib/auth";

const PERM_LABEL: Record<string, string> = {
  overview: "Overview", leads: "Leads", calls: "Calls", analytics: "Analytics",
  workflows: "Workflow", live_call: "Live call", settings: "Settings",
  edit: "Edit data", trigger_calls: "Trigger calls (paid)",
};

const ALL = [...SECTION_PERMISSIONS, ...CAPABILITY_PERMISSIONS];

export default function UsersPage() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [cred, setCred] = useState<{ email: string; password: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function load() {
    try {
      setUsers(await api.listUsers());
      setErr(null);
    } catch (e: any) {
      setErr(e.message);
    }
  }
  useEffect(() => { load(); }, []);

  if (err) return <div className="text-sm text-red-600">{err}</div>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Users</h1>
          <p className="text-[13px] text-neutral-400">Demo & team logins. Permissions decide what each one can see and do.</p>
        </div>
        <button
          onClick={() => setShowNew((v) => !v)}
          className="ios-press rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-[14px] font-medium shadow-ios"
        >
          {showNew ? "Cancel" : "Add user"}
        </button>
      </div>

      {cred && (
        <div className="rounded-ios border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2">
          <div className="text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
            Password for {cred.email} — shown once, copy it now
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-[14px] font-mono select-all">
              {cred.password}
            </code>
            <button
              onClick={() => navigator.clipboard?.writeText(cred.password)}
              className="ios-press rounded-ios border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-[13px]"
            >
              Copy
            </button>
            <button
              onClick={() => setCred(null)}
              className="ios-press rounded-ios px-3 py-2 text-[13px] text-neutral-500"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showNew && (
        <NewUserForm
          onDone={(c) => { setShowNew(false); if (c) setCred(c); load(); }}
          onError={setErr}
        />
      )}

      <div className="space-y-2">
        {users === null ? (
          <p className="text-sm text-neutral-400">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-neutral-400">No users yet. The env admin password still works as a break-glass login.</p>
        ) : (
          users.map((u) => (
            <UserRow
              key={u.id}
              user={u}
              expanded={editing === u.id}
              onToggleExpand={() => setEditing(editing === u.id ? null : u.id)}
              onChange={load}
              onCred={setCred}
              onError={setErr}
            />
          ))
        )}
      </div>
    </div>
  );
}

function statusOf(u: User): { label: string; tone: string } {
  if (u.disabled) return { label: "disabled", tone: "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400" };
  if (u.expires_at && new Date(u.expires_at) < new Date()) return { label: "expired", tone: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" };
  return { label: "active", tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" };
}

function UserRow({ user, expanded, onToggleExpand, onChange, onCred, onError }: {
  user: User; expanded: boolean; onToggleExpand: () => void;
  onChange: () => void; onCred: (c: { email: string; password: string }) => void; onError: (e: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const st = statusOf(user);

  async function act(fn: () => Promise<any>) {
    setBusy(true);
    try { await fn(); onChange(); } catch (e: any) { onError(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40">
      <div className="flex items-center gap-3 p-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium truncate">{user.name || user.email}</span>
            <span className={`text-[10px] uppercase tracking-wide rounded px-1.5 py-0.5 ${st.tone}`}>{st.label}</span>
            <span className="text-[10px] uppercase tracking-wide rounded px-1.5 py-0.5 bg-neutral-200/70 dark:bg-neutral-800 text-neutral-500">{user.role}</span>
          </div>
          <div className="text-[12px] text-neutral-400 truncate">
            {user.email}{user.role !== "admin" && ` · ${user.permissions.length}/${ALL.length} permissions`}
          </div>
        </div>
        <button onClick={onToggleExpand} disabled={busy} className="ios-press text-[13px] rounded-ios border border-neutral-200 dark:border-neutral-800 px-3 py-1.5">
          {expanded ? "Close" : "Edit"}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-neutral-200/70 dark:border-neutral-800 p-3 space-y-4">
          <EditPermissions user={user} onSaved={onChange} onError={onError} />
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={() => act(() => api.updateUser(user.id, { disabled: !user.disabled }))}
              disabled={busy}
              className="ios-press text-[13px] rounded-ios border border-neutral-300 dark:border-neutral-700 px-3 py-1.5"
            >
              {user.disabled ? "Enable" : "Disable"}
            </button>
            <button
              onClick={() => act(async () => { const r = await api.resetUserPassword(user.id); onCred({ email: user.email, password: r.initial_password }); })}
              disabled={busy}
              className="ios-press text-[13px] rounded-ios border border-neutral-300 dark:border-neutral-700 px-3 py-1.5"
            >
              Reset password
            </button>
            <button
              onClick={() => { if (confirm(`Delete ${user.email}? This cannot be undone.`)) act(() => api.deleteUser(user.id)); }}
              disabled={busy}
              className="ios-press text-[13px] rounded-ios border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 px-3 py-1.5"
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Permission toggle grid, reused for editing an existing user.
function EditPermissions({ user, onSaved, onError }: { user: User; onSaved: () => void; onError: (e: string) => void }) {
  const [role, setRole] = useState<"admin" | "demo">(user.role);
  const [perms, setPerms] = useState<Set<string>>(new Set(user.permissions));
  const [busy, setBusy] = useState(false);
  const isAdmin = role === "admin";

  function toggle(p: string) {
    setPerms((prev) => { const n = new Set(prev); n.has(p) ? n.delete(p) : n.add(p); return n; });
  }

  async function save() {
    setBusy(true);
    try {
      await api.updateUser(user.id, { role, permissions: isAdmin ? undefined : Array.from(perms) });
      onSaved();
    } catch (e: any) { onError(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <PermissionGrid role={role} setRole={(r) => setRole(r)} perms={perms} toggle={toggle} disabled={isAdmin} />
      <button onClick={save} disabled={busy} className="ios-press text-[13px] rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-4 py-1.5 font-medium">
        {busy ? "Saving…" : "Save permissions"}
      </button>
    </div>
  );
}

function NewUserForm({ onDone, onError }: { onDone: (cred: { email: string; password: string } | null) => void; onError: (e: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"admin" | "demo">("demo");
  // Full-access default for new demo users (admin can untick).
  const [perms, setPerms] = useState<Set<string>>(new Set(ALL));
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);

  function toggle(p: string) {
    setPerms((prev) => { const n = new Set(prev); n.has(p) ? n.delete(p) : n.add(p); return n; });
  }

  async function create() {
    if (!email.trim()) { onError("Email is required"); return; }
    setBusy(true);
    try {
      const payload: UserInput = {
        email: email.trim(),
        name: name.trim() || null,
        role,
        permissions: role === "admin" ? undefined : Array.from(perms),
        expires_at: expires ? new Date(expires).toISOString() : null,
      };
      const created = await api.createUser(payload);
      onDone({ email: created.email, password: created.initial_password });
    } catch (e: any) { onError(e.message); setBusy(false); }
  }

  return (
    <div className="rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 p-4 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[12px] text-neutral-500">Email (login)</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prospect@acme.com" className="ios-input w-full mt-1" />
        </label>
        <label className="block">
          <span className="text-[12px] text-neutral-500">Name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Prospect" className="ios-input w-full mt-1" />
        </label>
        <label className="block">
          <span className="text-[12px] text-neutral-500">Expires (optional)</span>
          <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="ios-input w-full mt-1" />
        </label>
      </div>

      <PermissionGrid role={role} setRole={setRole} perms={perms} toggle={toggle} disabled={role === "admin"} />

      <div className="flex items-center gap-3">
        <button onClick={create} disabled={busy} className="ios-press rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-[14px] font-medium shadow-ios">
          {busy ? "Creating…" : "Create user"}
        </button>
        <span className="text-[12px] text-neutral-400">A password is generated and shown once.</span>
      </div>
    </div>
  );
}

function PermissionGrid({ role, setRole, perms, toggle, disabled }: {
  role: "admin" | "demo"; setRole: (r: "admin" | "demo") => void;
  perms: Set<string>; toggle: (p: string) => void; disabled: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-[12px] text-neutral-500">Role</span>
        <div className="flex rounded-ios border border-neutral-200 dark:border-neutral-800 overflow-hidden text-[13px]">
          {(["demo", "admin"] as const).map((r) => (
            <button key={r} onClick={() => setRole(r)}
              className={`px-3 py-1.5 ${role === r ? "bg-brand-600 text-white" : "bg-transparent text-neutral-600 dark:text-neutral-300"}`}>
              {r}
            </button>
          ))}
        </div>
        {role === "admin" && <span className="text-[12px] text-amber-600 dark:text-amber-400">Admins have full access, incl. user management.</span>}
      </div>

      <div className={disabled ? "opacity-40 pointer-events-none" : ""}>
        <div className="text-[12px] text-neutral-500 mb-1.5">Sections</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {SECTION_PERMISSIONS.map((p) => (
            <Toggle key={p} label={PERM_LABEL[p]} on={perms.has(p)} onClick={() => toggle(p)} />
          ))}
        </div>
        <div className="text-[12px] text-neutral-500 mt-3 mb-1.5">Capabilities</div>
        <div className="grid grid-cols-2 gap-2">
          {CAPABILITY_PERMISSIONS.map((p) => (
            <Toggle key={p} label={PERM_LABEL[p]} on={perms.has(p)} onClick={() => toggle(p)} danger={p === "trigger_calls"} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Toggle({ label, on, onClick, danger }: { label: string; on: boolean; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ios-press flex items-center gap-2 rounded-ios border px-2.5 py-1.5 text-[13px] text-left ${
        on
          ? danger
            ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
            : "border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300"
          : "border-neutral-200 dark:border-neutral-800 text-neutral-500"
      }`}
    >
      <span className={`inline-block w-3.5 h-3.5 rounded-full border ${on ? (danger ? "bg-amber-500 border-amber-500" : "bg-brand-600 border-brand-600") : "border-neutral-300 dark:border-neutral-600"}`} />
      {label}
    </button>
  );
}
