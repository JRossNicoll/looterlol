import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import { canonicalFields, concatBytes, equalBytes } from "./encoding";
import {
  inboxPayloadV1Schema,
  type GhostInboxPayloadV1,
  type InboxAnnouncementInput,
  type InboxEnvelopeContext,
} from "./types";

const ENVELOPE_DOMAIN = "ghost-inbox-envelope-v1";
const KEY_INFO = new TextEncoder().encode("ghost-inbox-envelope-key-v1");
const VIEW_TAG_DOMAIN = new TextEncoder().encode("ghost-inbox-view-tag-v1");
const KEY_LENGTH = 32;
const NONCE_LENGTH = 24;
const VIEW_TAG_LENGTH = 8;

export interface InboxKeypair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

export interface EnvelopeRandomness {
  ephemeralPrivateKey: Uint8Array;
  nonce: Uint8Array;
}

function checkedBytes(value: Uint8Array, length: number, label: string): Uint8Array {
  if (value.length !== length) throw new Error(`${label} must be ${length} bytes`);
  return value;
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function generateInboxKeypair(): InboxKeypair {
  const privateKey = randomBytes(KEY_LENGTH);
  return { privateKey, publicKey: x25519.getPublicKey(privateKey) };
}

export function inboxPublicKey(privateKey: Uint8Array): Uint8Array {
  return x25519.getPublicKey(checkedBytes(privateKey, KEY_LENGTH, "private key"));
}

export function envelopeAssociatedData(
  context: InboxEnvelopeContext,
  ephemeralPublicKey: Uint8Array,
): Uint8Array {
  return canonicalFields([
    ENVELOPE_DOMAIN,
    context.genesisHash,
    context.programId,
    context.claimPda,
    context.creationSignature,
    toBase64Url(checkedBytes(ephemeralPublicKey, KEY_LENGTH, "ephemeral public key")),
    context.keyVersion,
  ]);
}

export function deriveEnvelopeMaterial(
  sharedSecret: Uint8Array,
  associatedData: Uint8Array,
  ephemeralPublicKey: Uint8Array,
): { key: Uint8Array; viewTag: Uint8Array } {
  checkedBytes(sharedSecret, KEY_LENGTH, "shared secret");
  const key = hkdf(sha256, sharedSecret, sha256(associatedData), KEY_INFO, KEY_LENGTH);
  const viewTag = hmac(sha256, sharedSecret, concatBytes(VIEW_TAG_DOMAIN, ephemeralPublicKey)).slice(
    0,
    VIEW_TAG_LENGTH,
  );
  return { key, viewTag };
}

export function encryptInboxPayload(
  payload: GhostInboxPayloadV1,
  recipientPublicKey: Uint8Array,
  context: InboxEnvelopeContext,
  fixed?: EnvelopeRandomness,
): InboxAnnouncementInput {
  const parsed = inboxPayloadV1Schema.parse(payload);
  if (
    parsed.network !== context.network ||
    parsed.programId !== context.programId ||
    parsed.claimPda !== context.claimPda ||
    parsed.creationSignature !== context.creationSignature
  ) {
    throw new Error("payload does not match envelope context");
  }
  checkedBytes(recipientPublicKey, KEY_LENGTH, "recipient public key");
  const ephemeralPrivateKey = checkedBytes(
    fixed?.ephemeralPrivateKey ?? randomBytes(KEY_LENGTH),
    KEY_LENGTH,
    "ephemeral private key",
  );
  const nonce = checkedBytes(fixed?.nonce ?? randomBytes(NONCE_LENGTH), NONCE_LENGTH, "nonce");
  const ephemeralPublicKey = x25519.getPublicKey(ephemeralPrivateKey);
  const sharedSecret = x25519.getSharedSecret(ephemeralPrivateKey, recipientPublicKey);
  const aad = envelopeAssociatedData(context, ephemeralPublicKey);
  const { key, viewTag } = deriveEnvelopeMaterial(sharedSecret, aad, ephemeralPublicKey);
  const plaintext = new TextEncoder().encode(JSON.stringify(parsed));
  const ciphertext = xchacha20poly1305(key, nonce, aad).encrypt(plaintext);
  return {
    version: 1,
    ephemeralPublicKey: toBase64Url(ephemeralPublicKey),
    viewTag: toBase64Url(viewTag),
    nonce: toBase64Url(nonce),
    ciphertext: toBase64Url(ciphertext),
    claimPda: context.claimPda,
    creationSignature: context.creationSignature,
    network: context.network,
    keyVersion: context.keyVersion,
  };
}

export function decryptInboxAnnouncement(
  announcement: InboxAnnouncementInput,
  recipientPrivateKey: Uint8Array,
  genesisHash: string,
  programId: string,
): GhostInboxPayloadV1 | null {
  try {
    checkedBytes(recipientPrivateKey, KEY_LENGTH, "recipient private key");
    const ephemeralPublicKey = checkedBytes(
      fromBase64Url(announcement.ephemeralPublicKey),
      KEY_LENGTH,
      "ephemeral public key",
    );
    const nonce = checkedBytes(fromBase64Url(announcement.nonce), NONCE_LENGTH, "nonce");
    const sharedSecret = x25519.getSharedSecret(recipientPrivateKey, ephemeralPublicKey);
    const context: InboxEnvelopeContext = {
      genesisHash,
      network: announcement.network,
      programId,
      claimPda: announcement.claimPda,
      creationSignature: announcement.creationSignature,
      keyVersion: announcement.keyVersion,
    };
    const aad = envelopeAssociatedData(context, ephemeralPublicKey);
    const { key, viewTag } = deriveEnvelopeMaterial(sharedSecret, aad, ephemeralPublicKey);
    if (!equalBytes(viewTag, fromBase64Url(announcement.viewTag))) return null;
    const plaintext = xchacha20poly1305(key, nonce, aad).decrypt(
      fromBase64Url(announcement.ciphertext),
    );
    const parsed = inboxPayloadV1Schema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
    if (
      parsed.network !== context.network ||
      parsed.programId !== context.programId ||
      parsed.claimPda !== context.claimPda ||
      parsed.creationSignature !== context.creationSignature
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
