import { NextRequest, NextResponse } from "next/server";
import { signSession, authSecret, SESSION_COOKIE, type Role, type Session } from "@/lib/auth";

// POST /auth/login { email?, password } -> sets the session cookie, returns { role }.
//
// Two paths:
//   1. Break-glass env logins (no email): ADMIN_PASSWORD -> admin, USER_PASSWORD -> portal user.
//      Kept so you can always get in even if the DB is empty or a user got locked out.
//   2. Named users (email + password): verified by the backend (Postgres), which
//      returns the role + granular permissions baked into the session cookie.
export async function POST(req: NextRequest) {
  let email = "";
  let password = "";
  try {
    const body = await req.json();
    email = (body?.email ?? "").toString().trim().toLowerCase();
    password = (body?.password ?? "").toString();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (!password) return NextResponse.json({ error: "Password required" }, { status: 400 });

  let session: Session | null = null;

  // 1. Env break-glass (only when no email is supplied).
  if (!email) {
    const admin = process.env.ADMIN_PASSWORD || "";
    const user = process.env.USER_PASSWORD || "";
    if (admin && password === admin) session = { role: "admin", perms: [] };
    else if (user && password === user) session = { role: "user", perms: [] };
  } else {
    // 2. Named user — verify against the backend.
    const base = process.env.BACKEND_URL_INTERNAL || "http://backend:8000";
    const token = process.env.API_TOKEN || process.env.NEXT_PUBLIC_API_TOKEN || "dev-token";
    try {
      const r = await fetch(`${base}/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
      });
      if (r.ok) {
        const u = await r.json();
        session = {
          sub: u.id,
          email: u.email,
          role: u.role as Role,
          perms: Array.isArray(u.permissions) ? u.permissions : [],
        };
      }
    } catch {
      return NextResponse.json({ error: "Auth service unavailable" }, { status: 502 });
    }
  }

  if (!session) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const cookie = await signSession(session, authSecret());
  const res = NextResponse.json({ ok: true, role: session.role });
  res.cookies.set(SESSION_COOKIE, cookie, {
    httpOnly: true,
    sameSite: "lax",
    // demo: false so it works over http(localhost) AND https(tunnel). Set true in prod.
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
