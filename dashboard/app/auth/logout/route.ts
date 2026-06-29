import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

function clear(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}

export async function POST() {
  return clear(NextResponse.json({ ok: true }));
}

// GET so a plain <a href="/auth/logout"> works as a logout link.
// Uses a RELATIVE Location ("/login") so the browser stays on whatever host it
// used (localhost or the public tunnel) — never the internal Docker hostname.
export async function GET() {
  return clear(new NextResponse(null, { status: 302, headers: { Location: "/login" } }));
}
