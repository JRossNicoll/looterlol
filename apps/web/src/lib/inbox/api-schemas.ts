import { z } from "zod";
import { inboxAnnouncementSchema } from "./types";

const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/);

export const inboxRegistrationRequestSchema = z
  .object({
    network: z.enum(["localnet", "devnet", "mainnet-beta"]),
    handle: z.string().min(3).max(24),
    ownerWallet: z.string().min(32).max(64),
    publicEncryptionKey: base64Url.length(43),
    keyVersion: z.number().int().positive(),
    nonce: base64Url.min(22).max(64),
    issuedAt: z.number().int().positive(),
    expiresAt: z.number().int().positive(),
    signature: base64Url.min(80).max(100),
  })
  .strict();

export const inboxAnnouncementRequestSchema = inboxAnnouncementSchema;
export type InboxRegistrationRequest = z.infer<typeof inboxRegistrationRequestSchema>;
