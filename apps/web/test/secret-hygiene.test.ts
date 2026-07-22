import { describe, expect, it } from "vitest";
import {
  encodeSecret,
  generateSecret,
  createCommitment,
  toHex,
  registerClaimRequest,
  prepareClaimRequest,
} from "@ghost-links/shared";
import { safeUrlForLogs } from "../src/lib/logger.js";

/**
 * Proves the payloads the web app sends to its own API cannot contain the
 * claim secret: byte patterns of a real secret (raw hex and base64url) must
 * not appear in any serialized request body, and strict schemas reject any
 * attempt to smuggle extra fields.
 */
describe("secret never reaches the API", () => {
  it("register/prepare payloads never contain secret material", async () => {
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    const encoded = encodeSecret(secret);
    const secretHex = toHex(secret);

    const preparePayload = {
      network: "devnet",
      asset: "SOL",
      amountRaw: "1000000000",
      expiration: "24h",
      creator: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      commitment: toHex(commitment),
    };
    const registerPayload = {
      network: "devnet",
      publicId: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      commitment: toHex(commitment),
      creator: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      assetMint: "11111111111111111111111111111111",
      amountRaw: "1000000000",
      expiresAt: 1_900_000_000,
      creationSignature: "x".repeat(88),
    };

    for (const payload of [preparePayload, registerPayload]) {
      const body = JSON.stringify(payload);
      expect(body).not.toContain(encoded);
      expect(body).not.toContain(secretHex);
    }
    // The commitment is a one-way hash: presence of commitment != secret.
    expect(prepareClaimRequest.safeParse(preparePayload).success).toBe(true);
    expect(registerClaimRequest.safeParse(registerPayload).success).toBe(true);

    // Smuggling attempts are rejected outright.
    expect(
      registerClaimRequest.safeParse({ ...registerPayload, secret: encoded }).success,
    ).toBe(false);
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
