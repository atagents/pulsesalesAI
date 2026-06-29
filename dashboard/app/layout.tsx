import type { Metadata, Viewport } from "next";
import "./globals.css";
import { themeBootstrap } from "@/components/ThemeToggle";
import { AppChrome } from "@/components/AppChrome";

export const metadata: Metadata = {
  title: "PulseSalesAI — Voice Agent",
  description: "PulseSalesAI: CRM + workflows + AI voice sales agents",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)",  color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
