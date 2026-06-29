import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      // Apple-inspired semantic palette. iOS systemBlue / systemIndigo /
      // systemGreen / systemOrange / systemPink mapped to Tailwind shades.
      colors: {
        // Brand accent — pulse waveform gradient stop
        brand: {
          DEFAULT: "#0a84ff",   // iOS systemBlue (dark)
          50:  "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#0a84ff",       // primary
          700: "#0064d6",
          800: "#0050a8",
          900: "#003a7a",
        },
        // iOS systemGreen — used for success / connected / live states
        ios: {
          green: "#30d158",
          orange: "#ff9f0a",
          red: "#ff453a",
          yellow: "#ffd60a",
          purple: "#bf5af2",
          pink: "#ff375f",
          teal: "#64d2ff",
          indigo: "#5e5ce6",
        },
      },
      borderRadius: {
        // Apple uses tighter rounded corners; iOS 17 button = 12px
        "ios": "0.625rem",       // 10px — small buttons
        "ios-lg": "0.875rem",    // 14px — cards
        "ios-xl": "1.25rem",     // 20px — sheets / modals
      },
      boxShadow: {
        "ios-sm": "0 1px 2px 0 rgba(0,0,0,0.04), 0 1px 3px 0 rgba(0,0,0,0.06)",
        "ios":    "0 1px 3px 0 rgba(0,0,0,0.06), 0 1px 8px 0 rgba(0,0,0,0.08)",
        "ios-lg": "0 4px 6px -1px rgba(0,0,0,0.06), 0 8px 24px -4px rgba(0,0,0,0.10)",
        "ios-glow": "0 0 0 4px rgba(10,132,255,0.18)",
      },
      backdropBlur: {
        "ios": "20px",
      },
      backgroundImage: {
        "brand-gradient":   "linear-gradient(135deg, #0a84ff 0%, #5e5ce6 100%)",
        "success-gradient": "linear-gradient(135deg, #30d158 0%, #64d2ff 100%)",
        "warning-gradient": "linear-gradient(135deg, #ff9f0a 0%, #ff375f 100%)",
        "danger-gradient":  "linear-gradient(135deg, #ff453a 0%, #bf5af2 100%)",
        "premium-gradient": "linear-gradient(135deg, #bf5af2 0%, #ff375f 100%)",
        "flagship-gradient":"linear-gradient(135deg, #ffd60a 0%, #ff9f0a 100%)",
      },
      fontFamily: {
        // SF Pro fallback chain matching Apple's stack
        sans: [
          "-apple-system", "BlinkMacSystemFont", '"SF Pro Text"',
          '"SF Pro Display"', "system-ui", "Inter", "Segoe UI",
          "Roboto", "Helvetica Neue", "Arial", "sans-serif",
        ],
      },
      transitionTimingFunction: {
        "ios": "cubic-bezier(0.32, 0.72, 0, 1)", // Apple's spring curve
      },
    },
  },
  plugins: [],
} satisfies Config;
