// Resolve the base URL per request so we get the right origin in both contexts:
//   - In the browser: use "/api" (Next.js proxies to the backend container).
//   - On the server (RSC / SSR): use the internal Docker DNS name directly,
//     because relative URLs like "/api/..." can't be fetched from Node without
//     an origin and the browser-only proxy doesn't apply server-side.
function resolveBase(): string {
  if (typeof window === "undefined") {
    return process.env.BACKEND_URL_INTERNAL || "http://backend:8000";
  }
  return process.env.NEXT_PUBLIC_API_URL || "/api";
}

const TOKEN = process.env.NEXT_PUBLIC_API_TOKEN || "dev-token";

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${resolveBase()}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

export type Lead = {
  id: string;
  name: string;
  company: string | null;
  phone: string;
  email: string | null;
  notes: string | null;
  workflow_state: string;
  voice_tier: string | null;  // null = inherit account default
  created_at: string;
  updated_at: string;
};

export type Call = {
  id: string;
  lead_id: string;
  provider: string;
  provider_call_id: string | null;
  status: string;
  outcome: string | null;
  transcript: string | null;
  summary: string | null;
  ttfa_ms: number | null;
  avg_response_ms: number | null;
  turn_count: number | null;
  metrics: Record<string, number> | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};

// Aggregated metrics for the Analytics page (GET /v1/analytics/summary).
export type AnalyticsSummary = {
  leads: {
    total: number;
    by_state: Record<string, number>;
    qualified_plus: number;
    won: number;
    qualified_rate: number | null;
    won_rate: number | null;
  };
  calls: { total: number; by_outcome: Record<string, number> };
  voice: {
    calls_with_metrics: number;
    ttfa_ms: { avg: number | null; min: number | null; max: number | null };
    avg_response_ms: number | null;
    avg_turns: number | null;
  };
  usage_totals: Record<string, number>;
};

// One row of a lead's workflow_state audit log (GET /v1/leads/{id}/history).
export type LeadStateEvent = {
  id: string;
  from_state: string | null;
  to_state: string;
  trigger: string | null;
  source: string;  // call | webhook | manual | manual_edit | agent | system
  created_at: string;
};

// A dashboard login managed from the admin Users page.
export type User = {
  id: string;
  email: string;
  name: string | null;
  role: "admin" | "demo";
  permissions: string[];
  disabled: boolean;
  expires_at: string | null;
  created_at: string;
};
// create / password-reset returns the plaintext password exactly once.
export type UserCreated = User & { initial_password: string };

export type UserInput = {
  email?: string;
  name?: string | null;
  role?: "admin" | "demo";
  permissions?: string[];
  password?: string | null;
  expires_at?: string | null;
  disabled?: boolean;
};

export const api = {
  listLeads: () => req<Lead[]>("/v1/leads"),
  createLead: (data: Partial<Lead>) =>
    req<Lead>("/v1/leads", { method: "POST", body: JSON.stringify(data) }),
  getLead: (id: string) => req<Lead>(`/v1/leads/${id}`),
  triggerCall: (lead_id: string, script_hint?: string) =>
    req<Call>("/v1/calls/trigger", {
      method: "POST",
      body: JSON.stringify({ lead_id, script_hint }),
    }),
  listCalls: () => req<Call[]>("/v1/calls"),
  // Populate the demo portfolio with realistic random leads (+ history & calls).
  generateDemoLeads: (count: number) =>
    req<{ created: number }>("/v1/leads/generate", { method: "POST", body: JSON.stringify({ count }) }),
  getWorkflow: () => req<{ states: string[]; transitions: { from: string; trigger: string; to: string }[]; terminal: string[] }>("/v1/workflows/default"),
  leadTriggers: (lead_id: string) => req<string[]>(`/v1/leads/${lead_id}/triggers`),
  leadHistory: (lead_id: string) => req<LeadStateEvent[]>(`/v1/leads/${lead_id}/history`),
  analytics: () => req<AnalyticsSummary>("/v1/analytics/summary"),
  // User management (admin only — middleware gates /api/v1/users to admins).
  listUsers: () => req<User[]>("/v1/users"),
  createUser: (data: UserInput) =>
    req<UserCreated>("/v1/users", { method: "POST", body: JSON.stringify(data) }),
  updateUser: (id: string, data: UserInput) =>
    req<User>(`/v1/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  resetUserPassword: (id: string) =>
    req<{ id: string; initial_password: string }>(`/v1/users/${id}/reset_password`, { method: "POST" }),
  deleteUser: (id: string) =>
    req<void>(`/v1/users/${id}`, { method: "DELETE" }),
  advanceLead: (lead_id: string, trigger: string) =>
    req<Lead>(`/v1/leads/${lead_id}/advance`, {
      method: "POST",
      body: JSON.stringify({ trigger }),
    }),
  // OpenAI Realtime — mint an ephemeral client secret the browser uses for WebRTC.
  updateLead: (
    id: string,
    data: Partial<Pick<Lead, "name" | "phone" | "company" | "email" | "notes" | "voice_tier">>,
  ) =>
    req<Lead>(`/v1/leads/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteLead: (id: string) =>
    req<void>(`/v1/leads/${id}`, { method: "DELETE" }),
  deleteCall: (id: string) =>
    req<void>(`/v1/calls/${id}`, { method: "DELETE" }),
  deleteAllCalls: () =>
    req<void>("/v1/calls", { method: "DELETE" }),
  // Direct transcript save — used by the browser test-call page as the
  // PRIMARY save path. Bypasses webhook matching entirely.
  saveTranscript: (
    call_id: string,
    body: {
      transcript?: string | null;
      summary?: string | null;
      status?: string | null;
      outcome?: string | null;
      end_call?: boolean;
    },
  ) =>
    req<Call>(`/v1/calls/${call_id}/transcript`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  clientSecret: (call_id: string, model?: string) =>
    req<{ value: string; expires_at?: number; session?: { id: string; model: string } }>(
      `/v1/calls/${call_id}/client_secret`,
      { method: "POST", body: JSON.stringify({ model }) },
    ),
  // OpenAI Realtime models (live from the API) for the Studio model picker.
  realtimeModels: () => req<{ default: string; models: string[] }>("/v1/calls/realtime/models"),
  // LiveKit Agents pipeline — start a browser call. One round trip creates the
  // call, dispatches the sales-agent worker, and returns a room join token.
  // Requires VOICE_PROVIDER=livekit and `docker compose --profile voice up`.
  startLiveKitSession: (lead_id: string, script_hint?: string, voice?: string, tier?: string) =>
    req<{ call_id: string; room: string; url: string; token: string }>(
      "/v1/calls/livekit_session",
      { method: "POST", body: JSON.stringify({ lead_id, script_hint, voice, tier }) },
    ),
};
