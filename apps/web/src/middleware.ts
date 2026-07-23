import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

function origin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(nonce: string): string {
  const rpcOrigins = [
    origin(process.env.NEXT_PUBLIC_SOLANA_RPC_URL),
    origin(process.env.SOLANA_WS_URL),
  ].filter((value): value is string => Boolean(value));
  const developmentEval = process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'";
  const upgrade = process.env.NODE_ENV === "production" ? "; upgrade-insecure-requests" : "";

  return [
    "default-src 'self'",
    `connect-src 'self' ${rpcOrigins.join(" ")} https://*.solana.com wss://*.solana.com`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${developmentEval}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ") + upgrade;
}

export function middleware(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildContentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
