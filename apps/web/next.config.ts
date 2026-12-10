import type { NextConfig } from "next";

/**
 * Safe defaults for every response. No Content-Security-Policy for scripts:
 * Plaid Link loads its own script and frames, and a wrong policy would break
 * bank linking. frame-ancestors only stops other sites from framing Ourly.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "geolocation=(), microphone=(), usb=()" },
];

const config: NextConfig = {
  transpilePackages: ["@ourly/core", "@ourly/data", "@ourly/theme"],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
