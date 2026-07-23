import { describe, expect, it } from "vitest";
import { isInboxHandle, normalizeInboxHandle } from "../src/lib/inbox/handles";
import { registrationMessage } from "../src/lib/inbox/registration";
import { ed25519 } from "@noble/curves/ed25519";
import {
  validateRegistrationWindow,
  verifyRegistrationSignature,
} from "../src/lib/inbox/registration";

describe("Inbox handles", () => {
  it("normalizes case and surrounding whitespace", () => {
    expect(normalizeInboxHandle("  Alice-7 ")).toBe("alice-7");
  });

  it.each(["ab", "a".repeat(25), "-alice", "alice-", "alice--x", "álîce", "admin", "api"])(
    "rejects %s",
    (value) => expect(isInboxHandle(value)).toBe(false),
  );

  it("encodes registration messages deterministically and binds every field", () => {
    const fields = {
      genesisHash: "genesis",
      appOrigin: "https://looter.lol",
      handle: "alice",
      ownerWallet: "wallet",
      publicEncryptionKey: "public-key",
      keyVersion: 1,
      nonce: "nonce",
      issuedAt: 1_800_000_000,
      expiresAt: 1_800_000_300,
    };
    const baseline = registrationMessage(fields);
    expect(registrationMessage(fields)).toEqual(baseline);
    for (const [key, value] of Object.entries(fields)) {
      const changed = { ...fields, [key]: typeof value === "number" ? value + 1 : `${value}-x` };
      expect(registrationMessage(changed)).not.toEqual(baseline);
    }
  });

  it("accepts a valid wallet signature and rejects altered origin/network/key material", () => {
    const privateKey = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
    const ownerPublicKey = ed25519.getPublicKey(privateKey);
    const fields = {
      genesisHash: "devnet-genesis",
      appOrigin: "https://looter.lol",
      handle: "alice",
      ownerWallet: "owner-wallet",
      publicEncryptionKey: "inbox-public-key",
      keyVersion: 1,
      nonce: "single-use-nonce",
      issuedAt: 1_800_000_000,
      expiresAt: 1_800_000_300,
    };
    const signature = ed25519.sign(registrationMessage(fields), privateKey);
    expect(verifyRegistrationSignature(fields, signature, ownerPublicKey)).toBe(true);
    expect(
      verifyRegistrationSignature({ ...fields, genesisHash: "mainnet-genesis" }, signature, ownerPublicKey),
    ).toBe(false);
    expect(
      verifyRegistrationSignature({ ...fields, appOrigin: "https://evil.example" }, signature, ownerPublicKey),
    ).toBe(false);
    expect(
      verifyRegistrationSignature({ ...fields, publicEncryptionKey: "other-key" }, signature, ownerPublicKey),
    ).toBe(false);
    expect(verifyRegistrationSignature(fields, new Uint8Array(64), ownerPublicKey)).toBe(false);
  });

  it("rejects expired and overlong challenges", () => {
    expect(() => validateRegistrationWindow(100, 200, 150, 300)).not.toThrow();
    expect(() => validateRegistrationWindow(100, 200, 200, 300)).toThrow(/expired/);
    expect(() => validateRegistrationWindow(100, 500, 150, 300)).toThrow(/window/);
  });
});
