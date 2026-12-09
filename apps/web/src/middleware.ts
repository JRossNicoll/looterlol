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
  const native = process.env.NEXT_PUBLIC_LOOTER_NATIVE_MODE === "true";
  const rpcOrigins = [
    native ? origin(process.env.NEXT_PUBLIC_LOOTER_NATIVE_RPC_URL || "https://api.mainnet-beta.solana.com") : null,
    native ? origin((process.env.NEXT_PUBLIC_LOOTER_NATIVE_RPC_URL || "https://api.mainnet-beta.solana.com").replace(/^https:/, "wss:")) : null,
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

  const native = process.env.NEXT_PUBLIC_LOOTER_NATIVE_MODE === "true";
  const path = request.nextUrl.pathname;
  if (native && (path === "/api" || path.startsWith("/api/"))) {
    return NextResponse.json({ error: "Legacy escrow API is disabled in native payment mode." }, { status: 410 });
  }
  if (native && (path === "/claim" || path.startsWith("/claim/"))) {
    return new NextResponse("Legacy devnet claim. It cannot be redeemed on mainnet. Use the original devnet deployment.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": csp } });
  }
  if (native && /^\/(create|dashboard|inbox|docs|security|design-preview)(\/|$)/.test(path)) {
    return NextResponse.redirect(new URL("/native", request.url));
  }
  const response = native && path === "/"
    ? NextResponse.rewrite(new URL("/native" + request.nextUrl.search, request.url), { request: { headers: requestHeaders } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
