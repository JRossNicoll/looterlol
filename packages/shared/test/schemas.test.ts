import { describe, expect, it } from "vitest";
import {
  prepareClaimRequest,
  registerClaimRequest,
  confirmTransactionRequest,
} from "../src/index.js";

const ADDR = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";

const validRegister = {
  network: "devnet",
  publicId: ADDR,
  bearerPubkey: ADDR,
  creator: ADDR,
  assetMint: "11111111111111111111111111111111",
  amountRaw: "1000000000",
  expiresAt: 1_900_000_000,
  creationSignature: "s".repeat(88),
};

describe("API request schemas", () => {
  it("accepts a valid register payload", () => {
    expect(registerClaimRequest.safeParse(validRegister).success).toBe(true);
  });

  it("rejects any payload that smuggles a secret/seed field (strict schemas)", () => {
    for (const key of ["secret", "seed", "bearerSeed", "privateKey"]) {
      const r = registerClaimRequest.safeParse({ ...validRegister, [key]: "AAAA" });
      expect(r.success).toBe(false);
    }
    expect(
      confirmTransactionRequest.safeParse({
        network: "devnet",
        signature: "s".repeat(88),
        publicId: ADDR,
        kind: "claim",
        secret: "AAAA",
      }).success,
    ).toBe(false);
  });

  it("rejects zero/negative expiry and never-expiration options", () => {
    expect(registerClaimRequest.safeParse({ ...validRegister, expiresAt: 0 }).success).toBe(false);
    expect(registerClaimRequest.safeParse({ ...validRegister, expiresAt: -5 }).success).toBe(false);
    expect(
      prepareClaimRequest.safeParse({
        network: "devnet",
        asset: "SOL",
        amountRaw: "1000000000",
        expiration: "never",
        creator: ADDR,
        bearerPubkey: ADDR,
      }).success,
    ).toBe(false);
  });

  it("rejects oversized amounts", () => {
    expect(
      registerClaimRequest.safeParse({ ...validRegister, amountRaw: "99999999999999999999999" })
        .success,
    ).toBe(false);
  });
});
