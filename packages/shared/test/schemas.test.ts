import { describe, expect, it } from "vitest";
import {
  prepareClaimRequest,
  registerClaimRequest,
  confirmTransactionRequest,
} from "../src/index.js";

const validRegister = {
  network: "devnet",
  publicId: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
  commitment: "a".repeat(64),
  creator: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
  assetMint: "11111111111111111111111111111111",
  amountRaw: "1000000000",
  expiresAt: 1_800_000_000,
  creationSignature: "s".repeat(88),
};

describe("API request schemas", () => {
  it("accepts a valid register payload", () => {
    expect(registerClaimRequest.safeParse(validRegister).success).toBe(true);
  });

  it("rejects any payload that smuggles a secret field (strict schemas)", () => {
    for (const schema of [prepareClaimRequest, registerClaimRequest, confirmTransactionRequest]) {
      const r = schema.safeParse({ ...validRegister, secret: "AAAA" });
      expect(r.success).toBe(false);
    }
  });

  it("rejects non-hex commitments and oversized amounts", () => {
    expect(
      registerClaimRequest.safeParse({ ...validRegister, commitment: "Z".repeat(64) }).success,
    ).toBe(false);
    expect(
      registerClaimRequest.safeParse({ ...validRegister, amountRaw: "99999999999999999999999" })
        .success,
    ).toBe(false);
  });
});
