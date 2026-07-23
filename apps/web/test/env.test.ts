import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/lib/env";

const MAINNET_PROGRAM = "BPFLoaderUpgradeab1e11111111111111111111111";
const AUTHORITY = "Vote111111111111111111111111111111111111111";
const FEE_RECIPIENT = "Stake11111111111111111111111111111111111111";

function completeMainnetEnv(): Record<string, string> {
  return {
    NODE_ENV: "production",
    NEXT_PUBLIC_SOLANA_NETWORK: "mainnet-beta",
    NEXT_PUBLIC_SOLANA_RPC_URL: "https://rpc.example.com",
    SOLANA_WS_URL: "wss://rpc.example.com",
    NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID: MAINNET_PROGRAM,
    NEXT_PUBLIC_APP_URL: "https://looter.lol",
    DATABASE_URL: "postgresql://looter:secret@db.internal/looter?sslmode=verify-full",
    REDIS_URL: "rediss://cache.example.com:6380",
    GHOST_LINK_FEE_RECIPIENT: FEE_RECIPIENT,
    SENTRY_DSN: "https://public@example.ingest.sentry.io/1",
    MAINNET_RELEASE_ACKNOWLEDGED: "true",
    MAINNET_AUDIT_REPORT_URL: "https://looter.lol/audits/independent-audit.pdf",
    MAINNET_VERIFIABLE_BUILD_SHA256: "a".repeat(64),
    MAINNET_RELEASE_COMMIT_SHA: "b".repeat(40),
    MAINNET_EXPECTED_UPGRADE_AUTHORITY: AUTHORITY,
    MAINNET_EXPECTED_ADMIN: AUTHORITY,
    MAINNET_EXPECTED_PAUSED: "true",
    MAINNET_COMPLIANCE_DECISION: "documented-disabled",
  };
}

describe("production environment gates", () => {
  it("keeps local development defaults available", () => {
    const value = parseEnv({ NODE_ENV: "test" });
    expect(value.NEXT_PUBLIC_SOLANA_NETWORK).toBe("localnet");
    expect(value.ENABLE_SPONSORED_CLAIMS).toBe(false);
  });

  it("rejects ambiguous boolean spellings", () => {
    expect(() => parseEnv({ ENABLE_SPONSORED_CLAIMS: "TRUE" })).toThrow();
  });

  it("rejects a mainnet process with development defaults", () => {
    expect(() =>
      parseEnv({ NODE_ENV: "production", NEXT_PUBLIC_SOLANA_NETWORK: "mainnet-beta" }),
    ).toThrow(/mainnet|looter\.lol|release checklist/i);
  });

  it("accepts a fully enumerated mainnet release configuration", () => {
    expect(parseEnv(completeMainnetEnv()).NEXT_PUBLIC_SOLANA_NETWORK).toBe("mainnet-beta");
  });

  it("forbids local relayer keys and sponsored claims on mainnet", () => {
    expect(() =>
      parseEnv({
        ...completeMainnetEnv(),
        ENABLE_SPONSORED_CLAIMS: "true",
        RELAYER_LOCAL_KEYPAIR: "not-a-real-secret",
      }),
    ).toThrow(/local secret keys|sponsored claims/i);
  });

  it("requires encrypted database and Redis transport on mainnet", () => {
    expect(() =>
      parseEnv({
        ...completeMainnetEnv(),
        DATABASE_URL: "postgresql://looter:secret@db.internal/looter",
        REDIS_URL: "redis://cache.internal:6379",
      }),
    ).toThrow(/TLS|rediss/i);
  });

  it("does not allow a no-op compliance flag", () => {
    expect(() =>
      parseEnv({ NODE_ENV: "test", ENABLE_COMPLIANCE_SCREENING: "true" }),
    ).toThrow(/not implemented/i);
  });
});
