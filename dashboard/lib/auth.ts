// Stateless session auth (HMAC-signed cookie). Shared by the Next.js middleware
// (edge) and the /auth route handlers (node). No DB on the dashboard side — the
// signed cookie itself is the proof; named users live in the backend (Postgres).
//
// Roles:
//   admin -> full dashboard + user management (env break-glass admin, or a DB admin)
//   demo  -> admin-style dashboard, gated to `perms` (created in Settings -> Users)
//   user  -> the clean read-only customer portal (legacy env USER_PASSWORD)
//
// The cookie carries a small JSON payload {sub,email,role,perms,exp}, base64url
// encoded and HMAC-signed, so middleware can gate by permission with no DB hit.

const enc = new TextEncoder();

// Capability keys — must mirror backend/app/routers/users.py ALL_PERMISSIONS.
export const SECTION_PERMISSIONS = ["overview", "leads", "calls", "analytics", "workflows", "live_call", "settings"];
export const CAPABILITY_PERMISSIONS = ["edit", "trigger_calls"];
export const ALL_PERMISSIONS = [...SECTION_PERMISSIONS, ...CAPABILITY_PERMISSIONS];

export type Role = "admin" | "user" | "demo";
export type Session = { sub?: string; email?: string; role: Role; perms: string[] };
export const SESSION_COOKIE = "pulse_session";

export function authSecret(): string {
  return process.env.AUTH_SECRET || "pulse-dev-secret-change-me";
}

function bytesToB64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function strToB64url(s: string): string {
  return bytesToB64url(enc.encode(s));
}

function b64urlToStr(b64url: string): string {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return bytesToB64url(new Uint8Array(sig));
}

export async function signSession(session: Session, secret: string, ttlSec = 60 * 60 * 24 * 7): Promise<string> {
  const exp = Date.now() + ttlSec * 1000;
  const body = strToB64url(JSON.stringify({ ...session, exp }));
  return `${body}.${await hmac(secret, body)}`;
}

export async function verifySession(token: string, secret: string): Promise<Session | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = await hmac(secret, body);
  // constant-time-ish compare
  if (sig.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const data = JSON.parse(b64urlToStr(body));
    if (data.role !== "admin" && data.role !== "user" && data.role !== "demo") return null;
    if (!data.exp || Date.now() > data.exp) return null;
    const perms = data.role === "admin" ? ALL_PERMISSIONS : Array.isArray(data.perms) ? data.perms : [];
    return { sub: data.sub, email: data.email, role: data.role, perms };
  } catch {
    return null;
  }
}

// --- permission helpers (shared by middleware + UI) -------------------------

export function can(session: Session | null, perm: string): boolean {
  if (!session) return false;
  if (session.role === "admin") return true;
  return session.perms.includes(perm);
}

// Map a pathname to the section permission it requires (null = no section gate).
export function sectionForPath(pathname: string): string | null {
  if (pathname === "/") return "overview";
  if (pathname.startsWith("/leads")) return "leads";
  if (pathname.startsWith("/calls")) return "calls";
  if (pathname.startsWith("/analytics")) return "analytics";
  if (pathname.startsWith("/workflows")) return "workflows";
  if (pathname.startsWith("/live-call") || pathname.startsWith("/test-call")) return "live_call";
  if (pathname.startsWith("/settings")) return "settings";
  return null;
}

// The nav sections in display order: {perm, path, label}.
export const NAV_SECTIONS: { perm: string; path: string; label: string }[] = [
  { perm: "overview", path: "/", label: "Overview" },
  { perm: "analytics", path: "/analytics", label: "Analytics" },
  { perm: "leads", path: "/leads", label: "Leads" },
  { perm: "calls", path: "/calls", label: "Calls" },
  { perm: "live_call", path: "/live-call", label: "Live call" },
  { perm: "live_call", path: "/test-call", label: "Studio (advanced)" },
  { perm: "workflows", path: "/workflows", label: "Workflow" },
  { perm: "settings", path: "/settings", label: "Settings" },
];

// First page a demo user is allowed to see (fallback when they hit a denied one).
export function firstAllowedPath(session: Session): string {
  for (const s of NAV_SECTIONS) {
    if (can(session, s.perm)) return s.path;
  }
  return "/no-access";
}
