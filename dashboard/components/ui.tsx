// Apple-inspired primitive components. Use these instead of bespoke
// className strings so the look stays consistent across the app.

import * as React from "react";

type ButtonVariant =
  | "primary"     // brand blue gradient — main CTA
  | "secondary"   // neutral filled — alternate action
  | "ghost"       // transparent, hover fill — least emphasis
  | "destructive" // red — delete / wipe
  | "success"     // green — saved / qualified
  | "premium";    // purple/pink gradient — premium tier flair

type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-gradient text-white shadow-ios hover:brightness-110 disabled:opacity-50",
  secondary:
    "bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-200 dark:hover:bg-neutral-700 disabled:opacity-50",
  ghost:
    "bg-transparent text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50",
  destructive:
    "bg-ios-red text-white shadow-ios hover:brightness-110 disabled:opacity-50",
  success:
    "bg-success-gradient text-white shadow-ios hover:brightness-110 disabled:opacity-50",
  premium:
    "bg-premium-gradient text-white shadow-ios hover:brightness-110 disabled:opacity-50",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-ios",
  md: "h-10 px-4 text-sm rounded-ios",
  lg: "h-12 px-5 text-base rounded-ios-lg",
};

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "secondary", size = "md", loading, iconLeft, iconRight, className = "", children, disabled, ...rest }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`ios-press inline-flex items-center justify-center gap-1.5 font-medium ${VARIANT[variant]} ${SIZE[size]} ${className}`}
      {...rest}
    >
      {loading ? <Spinner className="opacity-80" /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  ),
);
Button.displayName = "Button";


// ── Card ────────────────────────────────────────────────────────────────────

export type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  /**
   * Visual emphasis level.
   * "flat":     plain background, used inside other containers
   * "raised":   subtle shadow, default for stand-alone cards
   * "elevated": stronger shadow, used for modals / hovered state
   * "tinted":   subtle brand-tinted background — for banners / highlights
   */
  emphasis?: "flat" | "raised" | "elevated" | "tinted";
  tone?: "neutral" | "brand" | "success" | "warning" | "danger" | "premium";
};

const EMPHASIS = {
  flat:     "border border-neutral-200/70 dark:border-neutral-800",
  raised:   "border border-neutral-200/70 dark:border-neutral-800 shadow-ios-sm",
  elevated: "border border-neutral-200/70 dark:border-neutral-800 shadow-ios-lg",
  tinted:   "border",
} as const;

const TONE = {
  neutral:
    "bg-white dark:bg-neutral-900",
  brand:
    "bg-brand-50 dark:bg-brand-900/30 border-brand-200/60 dark:border-brand-700/40",
  success:
    "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/60 dark:border-emerald-800/40",
  warning:
    "bg-amber-50 dark:bg-amber-950/40 border-amber-200/60 dark:border-amber-800/40",
  danger:
    "bg-red-50 dark:bg-red-950/40 border-red-200/60 dark:border-red-800/40",
  premium:
    "bg-violet-50 dark:bg-violet-950/40 border-violet-200/60 dark:border-violet-800/40",
} as const;

export function Card({
  emphasis = "raised", tone = "neutral", className = "", children, ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-ios-lg ${EMPHASIS[emphasis]} ${TONE[tone]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}


// ── Badge ───────────────────────────────────────────────────────────────────

export type BadgeProps = {
  tone?: "neutral" | "brand" | "success" | "warning" | "danger" | "premium" | "flagship";
  children: React.ReactNode;
  className?: string;
};

const BADGE_TONE = {
  neutral:  "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  brand:    "bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300",
  success:  "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  warning:  "bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  danger:   "bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  premium:  "bg-violet-50 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
  flagship: "bg-gradient-to-r from-yellow-50 to-orange-50 text-orange-700 dark:from-yellow-900/30 dark:to-orange-900/40 dark:text-orange-300",
} as const;

export function Badge({ tone = "neutral", children, className = "" }: BadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${BADGE_TONE[tone]} ${className}`}>
      {children}
    </span>
  );
}


// ── Spinner ─────────────────────────────────────────────────────────────────

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`animate-spin h-4 w-4 ${className}`} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}


// ── Segmented control (iOS-style segmented picker) ──────────────────────────

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
};

export function Segmented<T extends string>({
  value, onChange, options, size = "md", fullWidth,
}: {
  value: T;
  onChange: (next: T) => void;
  options: SegmentedOption<T>[];
  size?: "sm" | "md";
  fullWidth?: boolean;
}) {
  const padding = size === "sm" ? "p-0.5" : "p-1";
  const itemSize = size === "sm"
    ? "h-7 px-2.5 text-[11px]"
    : "h-9 px-3 text-sm";
  return (
    <div className={`inline-flex rounded-ios-lg bg-neutral-200/60 dark:bg-neutral-800 ${padding} ${fullWidth ? "w-full" : ""}`}>
      {options.map(o => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`ios-press flex-1 inline-flex items-center justify-center gap-1.5 font-medium rounded-ios ${itemSize} ${
              selected
                ? "bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-ios-sm"
                : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
            }`}
            aria-pressed={selected}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
