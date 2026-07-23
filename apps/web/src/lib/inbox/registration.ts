import { canonicalFields } from "./encoding";
import { ed25519 } from "@noble/curves/ed25519";

export const INBOX_REGISTER_DOMAIN = "ghost-inbox-register-v1";
export const INBOX_ROTATE_DOMAIN = "ghost-inbox-rotate-v1";
export const INBOX_REVOKE_DOMAIN = "ghost-inbox-revoke-v1";

export interface RegistrationMessageFields {
  genesisHash: string;
  appOrigin: string;
  handle: string;
  ownerWallet: string;
  publicEncryptionKey: string;
  keyVersion: number;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
}

export function registrationMessage(
  fields: RegistrationMessageFields,
  domain = INBOX_REGISTER_DOMAIN,
): Uint8Array {
  return canonicalFields([
    domain,
    fields.genesisHash,
    fields.appOrigin,
    fields.handle,
    fields.ownerWallet,
    fields.publicEncryptionKey,
    fields.keyVersion,
    fields.nonce,
    fields.issuedAt,
    fields.expiresAt,
  ]);
}

export function verifyRegistrationSignature(
  fields: RegistrationMessageFields,
  signature: Uint8Array,
  ownerPublicKey: Uint8Array,
  domain = INBOX_REGISTER_DOMAIN,
): boolean {
  if (signature.length !== 64 || ownerPublicKey.length !== 32) return false;
  return ed25519.verify(signature, registrationMessage(fields, domain), ownerPublicKey);
}

export function validateRegistrationWindow(
  issuedAt: number,
  expiresAt: number,
  now: number,
  maximumSeconds: number,
): void {
  if (!Number.isInteger(issuedAt) || !Number.isInteger(expiresAt) || expiresAt <= issuedAt) {
    throw new Error("invalid challenge window");
  }
  if (expiresAt <= now) throw new Error("registration challenge expired");
  if (expiresAt - issuedAt > maximumSeconds) throw new Error("invalid challenge window");
}
