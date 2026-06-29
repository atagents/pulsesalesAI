import { NextRequest, NextResponse } from "next/server";
import { verifySession, authSecret, SESSION_COOKIE } from "@/lib/auth";

// GET /auth/me -> { role, perms, email } for the current session, or 401.
// Lets client components (the sidebar) render only the sections a user may see.
export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token, authSecret()) : null;
  if (!session) return new NextResponse("Unauthorized", { status: 401 });
  return NextResponse.json({ role: session.role, perms: session.perms, email: session.email ?? null });
}
