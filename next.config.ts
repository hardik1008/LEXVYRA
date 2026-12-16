import type { NextConfig } from "next";

/**
 * Cache Components is intentionally disabled: every authenticated page is
 * per-user and confidential, so nothing tenant-specific is prerendered or
 * shared-cached. See docs/DECISION_LOG.md (ADR-006).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["pg", "unpdf", "mammoth"],
  experimental: {
    serverActions: { bodySizeLimit: "30mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/(home|search|spend|matters|vault|approvals|obligations|entities|playbooks|knowledge|research|reports|settings|vyra|onboarding|two-factor)(.*)", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
