"use client";
import { useEffect, useState } from "react";

type Mode = "light" | "dark" | "system";

function applyTheme(mode: Mode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
}

export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    const saved = (localStorage.getItem("theme") as Mode | null) || "system";
    setMode(saved);
    applyTheme(saved);
    if (saved === "system") {
      const mql = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => applyTheme("system");
      mql.addEventListener("change", handler);
      return () => mql.removeEventListener("change", handler);
    }
  }, []);

  function setTheme(next: Mode) {
    setMode(next);
    localStorage.setItem("theme", next);
    applyTheme(next);
  }

  const opts: { value: Mode; label: string; icon: string }[] = [
    { value: "light",  label: "Light",  icon: "☀" },
    { value: "dark",   label: "Dark",   icon: "☾" },
    { value: "system", label: "Auto",   icon: "⚙" },
  ];

  return (
    <div className="inline-flex rounded-md border border-neutral-300 dark:border-neutral-700 p-0.5 text-xs">
      {opts.map(o => (
        <button
          key={o.value}
          onClick={() => setTheme(o.value)}
          className={`px-2 py-1 rounded-sm font-medium transition ${
            mode === o.value
              ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
              : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          }`}
          title={`${o.label} mode`}
          aria-pressed={mode === o.value}
        >
          <span className="mr-1">{o.icon}</span>{o.label}
        </button>
      ))}
    </div>
  );
}

// Inline script that applies the saved theme BEFORE React hydrates, to avoid
// a flash of light mode on dark-preferring users.
export const themeBootstrap = `
(function(){
  try {
    var s = localStorage.getItem('theme') || 'system';
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = s === 'dark' || (s === 'system' && prefersDark);
    if (isDark) document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  } catch(e){}
})();
`;
