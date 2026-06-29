"use client";
import { useEffect, useState } from "react";

// Client-side view of the current session (role + granted permissions), fetched
// from /auth/me. Used to show only the nav/actions a user is allowed to use.
// Enforcement still lives in the middleware — this is UX, not security.
export type ClientSession = { role: string; perms: string[]; email: string | null };

export function useSession(): ClientSession | null {
  const [s, setS] = useState<ClientSession | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => on && setS(d))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return s;
}

export function allows(s: ClientSession | null, perm: string): boolean {
  if (!s) return false;
  if (s.role === "admin") return true;
  return s.perms.includes(perm);
}
