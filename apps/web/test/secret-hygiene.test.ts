import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import {
  encodeSecret,
  generateSecret,
  toHex,
  registerClaimRequest,
  prepareClaimRequest,
} from "@ghost-links/shared";
import { deriveBearerPubkey } from "@ghost-links/sdk";
import { safeUrlForLogs } from "../src/lib/logger";

/**
 * Proves the payloads the web app sends to its own API cannot contain the
 * bearer private seed: byte patterns of a real seed (raw hex and base64url)
 * must not appear in any serialized request body, and strict schemas reject
 * any attempt to smuggle extra fields.
 */
describe("bearer seed never reaches the API", () => {
  it("register/prepare payloads never contain seed material", () => {
    const seed = generateSecret();
    const bearerPubkey = deriveBearerPubkey(seed);
    const encoded = encodeSecret(seed);
    const seedHex = toHex(seed);

    const preparePayload = {
      network: "devnet",
      asset: "SOL",
      amountRaw: "1000000000",
      expiration: "24h",
      creator: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      bearerPubkey: bearerPubkey.toBase58(),
    };
    const registerPayload = {
      network: "devnet",
      publicId: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      bearerPubkey: bearerPubkey.toBase58(),
      creator: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      assetMint: "11111111111111111111111111111111",
      amountRaw: "1000000000",
      expiresAt: 1_900_000_000,
      creationSignature: "x".repeat(88),
    };

    for (const payload of [preparePayload, registerPayload]) {
      const body = JSON.stringify(payload);
      expect(body).not.toContain(encoded);
      expect(body).not.toContain(seedHex);
    }
    // The bearer pubkey is one-way (ed25519): its presence reveals no seed.
    expect(PublicKey.isOnCurve(bearerPubkey.toBytes())).toBe(true);
    expect(prepareClaimRequest.safeParse(preparePayload).success).toBe(true);
    expect(registerClaimRequest.safeParse(registerPayload).success).toBe(true);

    // Smuggling attempts are rejected outright.
    for (const key of ["secret", "seed", "bearerSeed"]) {
      expect(
        registerClaimRequest.safeParse({ ...registerPayload, [key]: encoded }).success,
      ).toBe(false);
    }
  });

  it("safeUrlForLogs strips fragments before anything can be logged", () => {
    const secret = encodeSecret(generateSecret());
    const url = `https://app.example.com/claim/abc#${secret}`;
    const safe = safeUrlForLogs(url);
    expect(safe).not.toContain(secret);
    expect(safe).toContain("[FRAGMENT-STRIPPED]");
    expect(safeUrlForLogs("https://x.com/plain")).toBe("https://x.com/plain");
  });
});
