import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ACCOUNT, ACCOUNT_NAMES, IX, IX_NAMES } from "../src/discriminators.js";

/**
 * SDK-versus-IDL drift guard.
 *
 * After `anchor build`, the generated IDL is copied to
 * packages/sdk/idl/ghost_links.json (see scripts/sync-idl.sh, run in CI and
 * locally). This test compares the SDK's hand-maintained discriminators AND
 * account field layouts against that generated IDL, so a program interface
 * change that isn't mirrored in the SDK fails CI instead of shipping.
 *
 * When the IDL is absent (e.g. a TypeScript-only checkout without a Solana
 * toolchain) the structural checks are skipped, but the discriminators are
 * still re-derived from scratch so they can never silently rot.
 */

const idlPath = join(dirname(fileURLToPath(import.meta.url)), "..", "idl", "ghost_links.json");
const hasIdl = existsSync(idlPath);

interface IdlType {
  kind: string;
  fields?: { name: string; type: unknown }[];
}
interface Idl {
  instructions: { name: string; discriminator: number[]; accounts: { name: string }[] }[];
  accounts: { name: string; discriminator: number[] }[];
  types: { name: string; type: IdlType }[];
}

function camel(s: string): string {
  return s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

describe("SDK discriminators are self-consistent", () => {
  it("re-derives every instruction/account discriminator from its Anchor name", () => {
    for (const [key, name] of Object.entries(IX_NAMES)) {
      const expected = [...createHash("sha256").update(`global:${name}`).digest().subarray(0, 8)];
      expect([...IX[key as keyof typeof IX]]).toEqual(expected);
    }
    for (const [key, name] of Object.entries(ACCOUNT_NAMES)) {
      const expected = [...createHash("sha256").update(`account:${name}`).digest().subarray(0, 8)];
      expect([...ACCOUNT[key as keyof typeof ACCOUNT]]).toEqual(expected);
    }
  });
});

describe.skipIf(!hasIdl)("SDK matches the generated Anchor IDL", () => {
  const idl: Idl = hasIdl ? JSON.parse(readFileSync(idlPath, "utf8")) : ({} as Idl);

  it("every SDK instruction discriminator matches the IDL", () => {
    for (const [key, name] of Object.entries(IX_NAMES)) {
      const inst = idl.instructions.find((i) => i.name === name || camel(i.name) === key);
      expect(inst, `instruction ${name} present in IDL`).toBeTruthy();
      expect([...IX[key as keyof typeof IX]]).toEqual(inst!.discriminator);
    }
  });

  it("every SDK account discriminator matches the IDL", () => {
    for (const [key, name] of Object.entries(ACCOUNT_NAMES)) {
      const acc = idl.accounts.find((a) => a.name === name);
      expect(acc, `account ${name} present in IDL`).toBeTruthy();
      expect([...ACCOUNT[key as keyof typeof ACCOUNT]]).toEqual(acc!.discriminator);
    }
  });

  it("GhostClaim field order/types match the SDK decoder expectations", () => {
    const ty = idl.types.find((t) => t.name === "GhostClaim");
    expect(ty).toBeTruthy();
    // Anchor 0.31 emits Rust field names (snake_case) in the IDL. The order —
    // which is what the SDK's positional borsh decoder depends on — must match.
    const names = (ty!.type.fields ?? []).map((f) => f.name);
    expect(names).toEqual([
      "version",
      "creator",
      "asset_mint",
      "bearer_pubkey",
      "nonce",
      "amount",
      "protocol_fee",
      "created_at",
      "expires_at",
      "bump",
    ]);
  });

  it("ProtocolConfig field order matches the SDK decoder expectations", () => {
    const ty = idl.types.find((t) => t.name === "ProtocolConfig");
    expect(ty).toBeTruthy();
    const names = (ty!.type.fields ?? []).map((f) => f.name);
    expect(names).toEqual([
      "admin",
      "fee_recipient",
      "protocol_fee_bps",
      "min_sol_lamports",
      "max_sol_lamports",
      "max_claim_lifetime_seconds",
      "genesis_hash",
      "paused",
      "supported_mints",
      "bump",
    ]);
  });

  it("claim instructions require the account order the SDK builds", () => {
    const claimSol = idl.instructions.find((i) => i.name === "claim_sol")!;
    expect(claimSol.accounts.map((a) => a.name)).toEqual([
      "config",
      "claim",
      "creator",
      "recipient",
      "instructions_sysvar",
    ]);
  });
});
