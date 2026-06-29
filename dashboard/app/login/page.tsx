"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!r.ok) {
        setErr("Incorrect email or password.");
        setBusy(false);
        return;
      }
      const { role } = await r.json();
      // Admins and demo users get the full dashboard (sections gated by their
      // permissions); only the legacy "user" role gets the bare customer portal.
      router.push(role === "user" ? "/portal" : "/");
      router.refresh();
    } catch {
      setErr("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen grid place-items-center px-4 bg-neutral-50 dark:bg-neutral-950 overflow-hidden">
      {/* Soft brand ambiance behind the card — tasteful, not loud. */}
      <div aria-hidden className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-brand-gradient opacity-20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-success-gradient opacity-[0.12] blur-3xl" />

      <form
        onSubmit={submit}
        className="relative w-full max-w-sm space-y-5 rounded-ios-xl border border-neutral-200/70 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-ios p-7 shadow-ios-lg"
      >
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <div className="space-y-1.5 text-center">
          <h1 className="text-xl font-semibold">Sign in</h1>
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400 leading-snug">
            AI voice agent for outbound sales — qualifies leads and books demos on the call.
          </p>
        </div>
        <input
          type="email"
          autoFocus
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          className="ios-input w-full"
        />
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="ios-input w-full"
        />
        {err && <p className="text-[13px] text-red-600 dark:text-red-400">{err}</p>}
        <button
          type="submit"
          disabled={busy || !password}
          className="ios-press w-full rounded-ios bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white py-2.5 text-[15px] font-medium shadow-ios"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="text-center text-[11px] text-neutral-400 dark:text-neutral-500">
          Secured access
        </p>
      </form>
    </div>
  );
}
