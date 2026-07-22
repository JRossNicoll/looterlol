import type { NextConfig } from "next";

/**
 * Security headers are applied globally; claim pages additionally get
 * no-store caching (see the route segment config in app/claim).
 * CSP notes:
 *  - script-src 'self' plus 'unsafe-inline' only because Next.js inlines its
 *    bootstrap; tighten with nonces before mainnet.
 *  - connect-src allows the configured RPC endpoints only.
 */
const rpcOrigins = [
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
  process.env.SOLANA_WS_URL,
]
  .filter(Boolean)
  .map((u) => {
    try {
      return new URL(u as string).origin;
    } catch {
      return "";
    }
  })
  .filter(Boolean)
  .join(" ");

const csp = [
  "default-src 'self'",
  `connect-src 'self' ${rpcOrigins} https://*.solana.com wss://*.solana.com`,
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Never leak claim URLs (even without fragments) to external sites.
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // The claim page must never be cached anywhere.
        source: "/claim/:path*",
        headers: [
          ...securityHeaders,
          { key: "Cache-Control", value: "no-store, max-age=0" },
        ],
      },
    ];
  },
};

export default nextConfig;
