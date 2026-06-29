"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MobileNav } from "@/components/MobileNav";
import { NAV_SECTIONS } from "@/lib/auth";
import { useSession, allows } from "@/lib/useSession";

// Chooses the page chrome based on the route:
//   /login    -> bare (the login page draws its own card)
//   /portal*  -> clean customer chrome (brand + log out, no admin nav)
//   else      -> the full admin dashboard chrome (sidebar + mobile tabs)
export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";

  if (pathname === "/login") return <>{children}</>;
  if (pathname.startsWith("/portal")) return <PortalChrome>{children}</PortalChrome>;
  return <AdminChrome>{children}</AdminChrome>;
}

function PortalChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950">
      <header
        className="sticky top-0 z-30 ios-glass border-b border-neutral-200/70 dark:border-neutral-800 px-4 md:px-8 py-3 flex items-center justify-between"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
      >
        <BrandMark />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <a
            href="/auth/logout"
            className="ios-press text-[13px] rounded-ios border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Log out
          </a>
        </div>
      </header>
      <main className="px-4 md:px-8 py-6 md:py-10 max-w-3xl mx-auto">{children}</main>
    </div>
  );
}

function AdminChrome({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const isAdmin = session?.role === "admin";
  // Optimistic while loading (session === null) so the nav never flashes empty;
  // once known, demo users only see their permitted sections. The middleware is
  // the real gate, so an over-render during load is harmless.
  const show = (perm: string) => (session ? allows(session, perm) : true);
  const roleLabel = isAdmin ? "Admin" : session?.role === "demo" ? "Demo" : "";

  return (
    <>
      <div className="min-h-screen md:flex">
        {/* Mobile top app bar */}
        <header
          className="mobile-only sticky top-0 z-30 ios-glass border-b border-neutral-200/70 dark:border-neutral-800 px-4 py-3 flex items-center justify-between"
          style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
        >
          <BrandMark />
          <ThemeToggle />
        </header>

        {/* Desktop sidebar */}
        <aside className="desktop-only md:flex w-64 flex-shrink-0 border-r border-neutral-200/70 dark:border-neutral-800 p-4 flex-col bg-white/60 dark:bg-neutral-950/60 backdrop-blur-ios">
          <div className="mb-7 flex items-center justify-between">
            <BrandMark />
            {roleLabel && (
              <span className="text-[10px] uppercase tracking-wider rounded bg-neutral-200/70 dark:bg-neutral-800 px-1.5 py-0.5 text-neutral-500">
                {roleLabel}
              </span>
            )}
          </div>
          <nav className="flex flex-col gap-0.5 text-[15px]">
            {NAV_SECTIONS.filter((s) => show(s.perm)).map((s) => (
              <NavItem key={s.path} href={s.path} label={s.label} />
            ))}
            {isAdmin && <NavItem href="/users" label="Users" />}
          </nav>
          <div className="mt-auto pt-4 border-t border-neutral-200/70 dark:border-neutral-800 space-y-3">
            <a
              href="/auth/logout"
              className="ios-press block text-center text-[13px] rounded-ios border border-neutral-200 dark:border-neutral-800 px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Log out
            </a>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2">Theme</div>
              <ThemeToggle />
            </div>
            <BuildStamp />
          </div>
        </aside>

        <main className="flex-1 px-4 py-6 md:px-8 md:py-8 pb-24 md:pb-8 max-w-full overflow-x-hidden">
          {children}
        </main>
      </div>
      <MobileNav />
    </>
  );
}

function NavItem({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="ios-press px-3 py-2 rounded-ios text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-100"
    >
      {label}
    </Link>
  );
}

function BuildStamp() {
  const built = process.env.NEXT_PUBLIC_BUILD_AT || "unknown";
  const ver = process.env.NEXT_PUBLIC_BUILD_VERSION || "dev";
  const date = built !== "unknown" ? new Date(built) : null;
  const short = date ? date.toISOString().slice(0, 16).replace("T", " ") + "Z" : "unknown";
  return (
    <div className="text-[10px] text-neutral-500 dark:text-neutral-600 font-mono leading-tight">
      <div>build {ver}</div>
      <div className="opacity-70">{short}</div>
    </div>
  );
}
