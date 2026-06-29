/** @type {import('next').NextConfig} */
const nextConfig = {
  // "standalone" is for Docker only — Netlify uses its own output handling
  ...(process.env.NETLIFY ? {} : { output: "standalone" }),
  reactStrictMode: true,

  // Build-time stamp — baked into the bundle. Lets the UI show users
  // exactly which build they're running so "did the rebuild take effect?"
  // is an easy visual check instead of guesswork.
  env: {
    NEXT_PUBLIC_BUILD_AT: new Date().toISOString(),
    NEXT_PUBLIC_BUILD_VERSION: "0.20-studio-model-picker",
  },

  // Same-origin proxy: dashboard fetches /api/v1/... and Next.js forwards to the
  // backend container. Lets us expose ONE port via ngrok / Cloudflare Tunnel and
  // still reach the backend from a phone over HTTPS.
  async rewrites() {
    const target = process.env.BACKEND_URL_INTERNAL || "http://backend:8000";
    return [
      { source: "/api/:path*", destination: `${target}/:path*` },
    ];
  },

  // Allow phone-loaded pages from ngrok / cloudflared / random LAN IPs in dev.
  // (Next 14+ blocks server actions from non-allowlisted origins by default.)
  experimental: {
    serverActions: {
      allowedOrigins: ["*"],
    },
  },
};
module.exports = nextConfig;
