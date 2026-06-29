// PulseSales brand mark — a pulse waveform inside a rounded square. Pure inline
// SVG so it works in both light and dark mode and ships zero assets.
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="PulseSales AI"
    >
      <defs>
        <linearGradient id="psg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%"   stopColor="#10b981" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="9" fill="url(#psg)" />
      {/* pulse waveform */}
      <path
        d="M5 20 H10 L13 12 L17 28 L21 16 L25 24 L28 20 H35"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <Logo size={32} />
      <div className="leading-tight">
        <div className="font-semibold text-base tracking-tight text-neutral-900 dark:text-neutral-100">
          PulseSales<span className="text-emerald-600 dark:text-emerald-400">AI</span>
        </div>
        <div className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
          voice agent
        </div>
      </div>
    </div>
  );
}
