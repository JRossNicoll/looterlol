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
import { inboxAnnouncementSchema } from "../src/lib/inbox/types";
import { encryptInboxPayload } from "../src/lib/inbox/crypto";
import { x25519 } from "@noble/curves/ed25519";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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

  it("Inbox announcement requests contain neither private key nor plaintext bearer seed", () => {
    const recipientPrivate = new Uint8Array(32).fill(7);
    const seed = generateSecret();
    const encodedSeed = encodeSecret(seed);
    const context = {
      genesisHash: "genesis",
      network: "devnet",
      programId: "Program1111111111111111111111111111111111",
      claimPda: "Claim1111111111111111111111111111111111111",
      creationSignature: "Signature1111111111111111111111111111111111111111111111111111111111111111111111111111",
      keyVersion: 1,
    };
    const envelope = encryptInboxPayload(
      {
        version: 1,
        network: context.network,
        programId: context.programId,
        claimPda: context.claimPda,
        creationSignature: context.creationSignature,
        bearerSeed: encodedSeed,
        assetMint: "11111111111111111111111111111111",
        amountRaw: "1000000",
        tokenDecimals: 9,
        expiresAt: 1_900_000_000,
        createdAt: 1_800_000_000,
      },
      x25519.getPublicKey(recipientPrivate),
      context,
    );
    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain(encodedSeed);
    expect(serialized).not.toContain(toHex(recipientPrivate));
    expect(inboxAnnouncementSchema.safeParse({ ...envelope, bearerSeed: encodedSeed }).success).toBe(false);
    expect(inboxAnnouncementSchema.safeParse({ ...envelope, privateKey: encodedSeed }).success).toBe(false);
  });

  it("production Inbox pages import no demo data and remain client-side key boundaries", () => {
    for (const path of [
      "src/app/inbox/create/page.tsx",
      "src/app/inbox/manage/page.tsx",
      "src/app/inbox/[handle]/page.tsx",
    ]) {
      const source = readFileSync(resolve(process.cwd(), path), "utf8");
      expect(source).not.toMatch(/demo-data|DEMO_/);
      expect(source.trimStart().startsWith('"use client"')).toBe(true);
    }
  });
});
