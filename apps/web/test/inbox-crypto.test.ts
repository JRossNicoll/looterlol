import { describe, expect, it } from "vitest";
import { x25519 } from "@noble/curves/ed25519";
import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import vector from "../test-vectors/inbox-envelope-v1.json";
import {
  decryptInboxAnnouncement,
  encryptInboxPayload,
  generateInboxKeypair,
} from "../src/lib/inbox/crypto";
import type {
  GhostInboxPayloadV1,
  InboxAnnouncementInput,
  InboxEnvelopeContext,
} from "../src/lib/inbox/types";

const recipientPrivateKey = Uint8Array.from(vector.recipientPrivateKey);
const recipientPublicKey = Uint8Array.from(vector.recipientPublicKey);
const randomness = {
  ephemeralPrivateKey: Uint8Array.from(vector.ephemeralPrivateKey),
  nonce: Uint8Array.from(vector.nonce),
};
const context = vector.context as InboxEnvelopeContext;
const payload = vector.payload as GhostInboxPayloadV1;
const announcement = vector.announcement as InboxAnnouncementInput;

function decrypt(value: InboxAnnouncementInput, over: Partial<InboxEnvelopeContext> = {}) {
  return decryptInboxAnnouncement(
    value,
    recipientPrivateKey,
    over.genesisHash ?? context.genesisHash,
    over.programId ?? context.programId,
  );
}

describe("Inbox envelope v1", () => {
  it("matches the fixed X25519/HKDF/view-tag/XChaCha vector", () => {
    expect(x25519.getPublicKey(recipientPrivateKey)).toEqual(recipientPublicKey);
    expect(encryptInboxPayload(payload, recipientPublicKey, context, randomness)).toEqual(
      announcement,
    );
    expect(decrypt(announcement)).toEqual(payload);
  });

  it("agrees on the X25519 shared secret in both directions", () => {
    const ephemeralPublic = x25519.getPublicKey(randomness.ephemeralPrivateKey);
    expect(x25519.getSharedSecret(randomness.ephemeralPrivateKey, recipientPublicKey)).toEqual(
      x25519.getSharedSecret(recipientPrivateKey, ephemeralPublic),
    );
  });

  it("rejects a wrong private key and altered authenticated fields", () => {
    const wrong = generateInboxKeypair().privateKey;
    expect(
      decryptInboxAnnouncement(announcement, wrong, context.genesisHash, context.programId),
    ).toBeNull();

    const mutations: InboxAnnouncementInput[] = [
      { ...announcement, ciphertext: `${announcement.ciphertext.slice(0, -1)}A` },
      { ...announcement, nonce: toBase64Url(new Uint8Array(24).fill(9)) },
      { ...announcement, claimPda: `X${announcement.claimPda.slice(1)}` },
      { ...announcement, ephemeralPublicKey: toBase64Url(new Uint8Array(32).fill(7)) },
      { ...announcement, ciphertext: announcement.ciphertext.slice(0, -8) },
    ];
    for (const changed of mutations) expect(decrypt(changed)).toBeNull();
    expect(decrypt(announcement, { programId: `X${context.programId.slice(1)}` })).toBeNull();
    expect(decrypt(announcement, { genesisHash: "different-genesis" })).toBeNull();
  });

  it("rejects truncated inputs and invalid key lengths", () => {
    expect(
      decryptInboxAnnouncement(
        { ...announcement, ephemeralPublicKey: toBase64Url(new Uint8Array(31)) },
        recipientPrivateKey,
        context.genesisHash,
        context.programId,
      ),
    ).toBeNull();
    expect(() =>
      encryptInboxPayload(payload, new Uint8Array(31), context, randomness),
    ).toThrow(/32 bytes/);
    expect(fromBase64Url(announcement.nonce)).toHaveLength(24);
  });

  it("produces unique envelopes when fresh randomness is used", () => {
    const first = encryptInboxPayload(payload, recipientPublicKey, context);
    const second = encryptInboxPayload(payload, recipientPublicKey, context);
    expect(first.ephemeralPublicKey).not.toBe(second.ephemeralPublicKey);
    expect(first.nonce).not.toBe(second.nonce);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });
});
