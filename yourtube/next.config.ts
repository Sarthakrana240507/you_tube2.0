import type { NextConfig } from "next";

const apiUrl = (
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  (process.env.NODE_ENV === "production" ? "https://you-tube2-0-vavh.onrender.com" : "http://localhost:5050")
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keeps `next dev` and `next build` from writing AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Stops Next from treating a lockfile in a parent folder as the project root.
  turbopack: { root: __dirname },
  // Sign-in requests go through this site, so the refresh cookie is first-party
  // even when the API is hosted on another domain.
  async rewrites() {
    return [{ source: "/api/auth/:path*", destination: `${apiUrl}/api/auth/:path*` }];
  },
};

export default nextConfig;
