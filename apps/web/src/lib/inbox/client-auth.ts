"use client";

import { toBase64Url } from "@ghost-links/shared";
import { api, type InboxAuthorizationDto } from "@/lib/client-api";
import { registrationMessage } from "./registration";

export async function createInboxAuthorization(args: {
  handle: string;
  ownerWallet: string;
  publicEncryptionKey: string;
  keyVersion: number;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  domain?: string;
}): Promise<InboxAuthorizationDto> {
  const challenge = await api.inboxChallenge(args.ownerWallet);
  const message = registrationMessage(
    {
      genesisHash: challenge.genesisHash,
      appOrigin: challenge.appOrigin,
      handle: args.handle,
      ownerWallet: args.ownerWallet,
      publicEncryptionKey: args.publicEncryptionKey,
      keyVersion: args.keyVersion,
      nonce: challenge.nonce,
      issuedAt: challenge.issuedAt,
      expiresAt: challenge.expiresAt,
    },
    args.domain,
  );
  const signature = await args.signMessage(message);
  return {
    network: challenge.network,
    handle: args.handle,
    ownerWallet: args.ownerWallet,
    publicEncryptionKey: args.publicEncryptionKey,
    keyVersion: args.keyVersion,
    nonce: challenge.nonce,
    issuedAt: challenge.issuedAt,
    expiresAt: challenge.expiresAt,
    signature: toBase64Url(signature),
  };
}
