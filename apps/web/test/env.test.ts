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

const DEVNET_PROGRAM = "FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc";

function devnetProdEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ENV: "production",
    NEXT_PUBLIC_SOLANA_NETWORK: "devnet",
    NEXT_PUBLIC_SOLANA_RPC_URL: "https://api.devnet.solana.com",
    SOLANA_WS_URL: "wss://api.devnet.solana.com",
    NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID: DEVNET_PROGRAM,
    NEXT_PUBLIC_APP_URL: "https://looter.lol",
    ...overrides,
  };
}

describe("production devnet-only enforcement", () => {
  it("accepts a devnet public production configuration", () => {
    const value = parseEnv(devnetProdEnv());
    expect(value.NEXT_PUBLIC_SOLANA_NETWORK).toBe("devnet");
    expect(value.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID).toBe(DEVNET_PROGRAM);
  });

  it("rejects a production deployment on the localnet network", () => {
    expect(() => parseEnv(devnetProdEnv({ NEXT_PUBLIC_SOLANA_NETWORK: "localnet" }))).toThrow(
      /local-only Solana RPC/i,
    );
  });

  it("rejects a production deployment with a loopback RPC", () => {
    for (const rpc of [
      "http://127.0.0.1:8899",
      "http://localhost:8899",
      "https://0.0.0.0:8899",
    ]) {
      expect(() => parseEnv(devnetProdEnv({ NEXT_PUBLIC_SOLANA_RPC_URL: rpc }))).toThrow(
        /local-only Solana RPC/i,
      );
    }
  });

  it("rejects a production deployment with a loopback websocket RPC", () => {
    for (const ws of ["ws://127.0.0.1:8900", "ws://localhost:8900"]) {
      expect(() => parseEnv(devnetProdEnv({ SOLANA_WS_URL: ws }))).toThrow(/local-only Solana RPC/i);
    }
  });

  it("rejects the localnet dev program id in non-mainnet production", () => {
    expect(() =>
      parseEnv(devnetProdEnv({ NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy" })),
    ).toThrow(/deployed devnet program id/i);
  });

  it("still allows localnet + loopback for non-production (local dev and tests)", () => {
    const value = parseEnv({
      NODE_ENV: "development",
      NEXT_PUBLIC_SOLANA_NETWORK: "localnet",
      NEXT_PUBLIC_SOLANA_RPC_URL: "http://127.0.0.1:8899",
    });
    expect(value.NEXT_PUBLIC_SOLANA_NETWORK).toBe("localnet");
  });

  it("allows localnet under `next start` on a localhost origin (the Playwright scenario)", () => {
    // Production build served locally (NODE_ENV=production) but NOT a public
    // origin — the guard must not fire, so automated tests keep working.
    const value = parseEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_SOLANA_NETWORK: "localnet",
      NEXT_PUBLIC_SOLANA_RPC_URL: "http://127.0.0.1:8899",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    });
    expect(value.NEXT_PUBLIC_SOLANA_NETWORK).toBe("localnet");
  });

  it("skips the runtime guard during the production build phase", () => {
    const original = process.env.NEXT_PHASE;
    process.env.NEXT_PHASE = "phase-production-build";
    try {
      // A build with localnet defaults must not throw (NEXT_PUBLIC_* are
      // inlined from whatever env the build runs with; runtime enforces).
      const value = parseEnv({ NODE_ENV: "production", NEXT_PUBLIC_SOLANA_NETWORK: "localnet" });
      expect(value.NEXT_PUBLIC_SOLANA_NETWORK).toBe("localnet");
    } finally {
      if (original === undefined) delete process.env.NEXT_PHASE;
      else process.env.NEXT_PHASE = original;
    }
  });

  it("still blocks mainnet without the external release gates", () => {
    expect(() =>
      parseEnv({ NODE_ENV: "production", NEXT_PUBLIC_SOLANA_NETWORK: "mainnet-beta" }),
    ).toThrow(/mainnet|release checklist|local-only Solana RPC/i);
  });
});
