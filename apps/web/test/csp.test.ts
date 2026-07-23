import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildContentSecurityPolicy } from "../src/middleware";

describe("content security policy", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SOLANA_RPC_URL", "https://rpc.example.com/path?key=secret");
    vi.stubEnv("SOLANA_WS_URL", "wss://rpc.example.com/socket");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("allows only a request-bound nonce for inline scripts", () => {
    const csp = buildContentSecurityPolicy("unique-nonce");
    expect(csp).toContain("script-src 'self' 'nonce-unique-nonce' 'strict-dynamic'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("exposes only RPC origins and not paths or credentials", () => {
    const csp = buildContentSecurityPolicy("nonce");
    expect(csp).toContain("https://rpc.example.com");
    expect(csp).toContain("wss://rpc.example.com");
    expect(csp).not.toContain("key=secret");
  });
});
