import { z } from "zod";

const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const positiveInteger = z.number().int().positive();

export const inboxPayloadV1Schema = z
  .object({
    version: z.literal(1),
    network: z.string().min(1).max(32),
    programId: z.string().min(32).max(64),
    claimPda: z.string().min(32).max(64),
    creationSignature: z.string().min(32).max(128),
    bearerSeed: base64Url.length(43),
    assetMint: z.string().min(32).max(64),
    amountRaw: z.string().regex(/^\d+$/).max(80),
    tokenDecimals: z.number().int().min(0).max(30),
    expiresAt: positiveInteger,
    privateNote: z.string().max(500).optional(),
    createdAt: positiveInteger,
  })
  .strict();

export type GhostInboxPayloadV1 = z.infer<typeof inboxPayloadV1Schema>;

export const inboxAnnouncementSchema = z
  .object({
    version: z.literal(1),
    ephemeralPublicKey: base64Url.max(64),
    viewTag: base64Url.max(24),
    nonce: base64Url.max(48),
    ciphertext: base64Url.max(24_000),
    claimPda: z.string().min(32).max(64),
    creationSignature: z.string().min(32).max(128),
    network: z.string().min(1).max(32),
    keyVersion: positiveInteger,
  })
  .strict();

export type InboxAnnouncementInput = z.infer<typeof inboxAnnouncementSchema>;
export type InboxAnnouncement = InboxAnnouncementInput & {
  id: string;
  createdAt: string;
};

export interface InboxEnvelopeContext {
  genesisHash: string;
  network: string;
  programId: string;
  claimPda: string;
  creationSignature: string;
  keyVersion: number;
}

export interface InboxProfile {
  handle: string;
  ownerWallet: string;
  network: string;
  publicEncryptionKey: string;
  keyVersion: number;
}
