"use client";

/**
 * Browser-side API client. By construction it can never transmit a secret:
 * request payload types contain no secret field, and the claim page passes
 * only the public claim id (path segment before the fragment).
 */

export interface PublicConfig {
  network: "localnet" | "devnet" | "mainnet-beta";
  programId: string;
  protocolFeeBps: number;
  feeRecipient: string | null;
  minSolLamports: string;
  maxSolLamports: string;
  maxClaimLifetimeSeconds: number;
  sponsoredClaimsEnabled: boolean;
  explorerUrl: string;
  relayerPubkey: string | null;
  genesisHash: string;
  /** Whether the server could reach the Solana RPC when config was served. */
  rpcHealthy: boolean;
  availability: "ok" | "degraded";
}

export interface TokenInfoDto {
  network: string;
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUri: string | null;
  enabled: boolean;
}

export interface ClaimStatusDto {
  publicId: string;
  network: string;
  status: "created" | "claimed" | "refunded" | "unknown";
  assetMint: string;
  isNativeSol: boolean;
  amountRaw: string;
  tokenDecimals: number;
  tokenSymbol: string;
  createdAt: number;
  expiresAt: number;
  creator: string;
  claimSignature: string | null;
  refundSignature: string | null;
}

export interface WalletClaimDto {
  publicId: string;
  assetMint: string;
  amountRaw: string;
  tokenDecimals: number;
  createdAt: number;
  expiresAt: number;
  status: "created" | "claimed" | "refunded" | "unknown";
  creationSignature: string;
  claimSignature: string | null;
  refundSignature: string | null;
}

export interface InboxProfileDto {
  handle: string;
  ownerWallet: string;
  network: string;
  publicEncryptionKey: string;
  keyVersion: number;
}

export interface InboxChallengeDto {
  nonce: string;
  issuedAt: number;
  expiresAt: number;
  network: "localnet" | "devnet" | "mainnet-beta";
  genesisHash: string;
  appOrigin: string;
}

export interface InboxAuthorizationDto {
  network: "localnet" | "devnet" | "mainnet-beta";
  handle: string;
  ownerWallet: string;
  publicEncryptionKey: string;
  keyVersion: number;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
  signature: string;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  config: () => get<PublicConfig>("/api/v1/config"),
  tokens: () => get<{ tokens: TokenInfoDto[] }>("/api/v1/tokens"),
  claim: (publicId: string) => get<ClaimStatusDto>(`/api/v1/claims/${publicId}`),
  walletClaims: (address: string) =>
    get<{ claims: WalletClaimDto[]; degraded: boolean }>(`/api/v1/wallets/${address}/claims`),
  prepare: (body: {
    network: string;
    asset: string;
    amountRaw: string;
    expiration: string;
    creator: string;
    bearerPubkey: string;
  }) =>
    post<{
      expectedPda: string;
      protocolFee: string;
      totalDebit: string;
      expiresAt: number;
      blockhash: string;
      feeRecipient: string | null;
    }>("/api/v1/claims/prepare", body),
  register: (body: {
    network: string;
    publicId: string;
    bearerPubkey: string;
    creator: string;
    assetMint: string;
    amountRaw: string;
    expiresAt: number;
    creationSignature: string;
  }) => post<{ registered: boolean }>("/api/v1/claims/register", body),
  confirm: (body: {
    network: string;
    signature: string;
    publicId: string;
    kind: "create" | "claim" | "refund";
  }) => post<{ recorded: boolean; status: string }>("/api/v1/transactions/confirm", body),
  sponsor: (body: { publicId: string; transaction: string }) =>
    post<{ signature: string }>("/api/v1/claims/sponsor", body),
  inboxChallenge: (ownerWallet: string) =>
    get<InboxChallengeDto>(
      `/api/v1/inbox/registration-challenge?ownerWallet=${encodeURIComponent(ownerWallet)}`,
    ),
  inboxRegister: (body: InboxAuthorizationDto) =>
    post<{ registered: boolean; handle: string; keyVersion: number }>("/api/v1/inbox/register", body),
  inboxRotate: (body: InboxAuthorizationDto) =>
    post<{ rotated: boolean; handle: string; keyVersion: number }>("/api/v1/inbox/rotate-key", body),
  inboxRevoke: (body: InboxAuthorizationDto) =>
    post<{ revoked: boolean; handle: string }>("/api/v1/inbox/revoke", body),
  inboxResolve: (handle: string) =>
    get<InboxProfileDto>(`/api/v1/inbox/resolve/${encodeURIComponent(handle)}`),
  inboxPostAnnouncement: (body: {
    version: 1;
    ephemeralPublicKey: string;
    viewTag: string;
    nonce: string;
    ciphertext: string;
    claimPda: string;
    creationSignature: string;
    network: string;
    keyVersion: number;
  }) => post<{ posted: boolean; id: string }>("/api/v1/inbox/announcements", body),
  inboxAnnouncements: (cursor?: string) =>
    get<{
      announcements: import("./inbox/types").InboxAnnouncement[];
      nextCursor: string | null;
    }>(`/api/v1/inbox/announcements${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
};
