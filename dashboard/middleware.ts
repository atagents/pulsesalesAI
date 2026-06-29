import { NextRequest, NextResponse } from "next/server";
import { verifySession, authSecret, SESSION_COOKIE, sectionForPath, firstAllowedPath, type Session } from "@/lib/auth";

// Gate the whole app behind a login, then enforce per-user permissions.
//
// This middleware is the real enforcement point: the backend isn't publicly
// exposed, so every browser API call goes through the /api proxy here. A demo
// user without `trigger_calls`/`edit` is blocked at the proxy even if a button
// leaks through the UI; user management is admin-only.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method;

  // Always allow: the login page, the auth routes, and static files (any dotted path).
  if (
    pathname === "/login" ||
    pathname.startsWith("/auth/") ||
    /\.[a-zA-Z0-9]+$/.test(pathname)
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token, authSecret()) : null;

  if (!session) {
    if (pathname.startsWith("/api")) return new NextResponse("Unauthorized", { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Admins: full access, no further checks.
  if (session.role === "admin") return NextResponse.next();

  // Legacy portal user: portal + api + auth only (unchanged behaviour).
  if (session.role === "user") {
    const allowed = pathname.startsWith("/portal") || pathname.startsWith("/api") || pathname.startsWith("/auth");
    if (!allowed) return redirectTo(req, "/portal");
    return NextResponse.next();
  }

  // Demo users: permission-gated.
  // User management is admin-only — both the page and the API.
  if (pathname.startsWith("/users") || pathname.startsWith("/api/v1/users")) {
    if (pathname.startsWith("/api")) return new NextResponse("Forbidden", { status: 403 });
    return redirectTo(req, firstAllowedPath(session));
  }

  if (pathname.startsWith("/api")) {
    return enforceApi(req, session, method, pathname);
  }

  // Page-level section gating.
  const section = sectionForPath(pathname);
  if (section && !session.perms.includes(section)) {
    return redirectTo(req, firstAllowedPath(session));
  }
  return NextResponse.next();
}

// Capability gating on the API proxy for non-admins.
function enforceApi(req: NextRequest, session: Session, method: string, pathname: string) {
  const isTrigger =
    pathname.includes("/calls/trigger") ||
    pathname.includes("/livekit_session") ||
    pathname.includes("/client_secret");
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);

  if (isTrigger && !session.perms.includes("trigger_calls")) {
    return new NextResponse("Forbidden: calls not allowed", { status: 403 });
  }
  if (isMutation && !isTrigger && !session.perms.includes("edit")) {
    return new NextResponse("Forbidden: read-only", { status: 403 });
  }
  return NextResponse.next();
}

function redirectTo(req: NextRequest, pathname: string) {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url);
}

export const config = {
  // Run on everything except Next internals (we handle static via the dot check).
  matcher: ["/((?!_next).*)"],
};
