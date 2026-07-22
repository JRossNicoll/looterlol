import {
  Connection,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import bs58 from "bs58";
import {
  generateNonce,
  generateSecret,
  type ClaimSecret,
  type Network,
  type PublicClaimId,
} from "@ghost-links/shared";
import { decodeGhostClaim, decodeProtocolConfig } from "./accounts.js";
import type { GhostClaimAccount, ProtocolConfigAccount } from "./accounts.js";
import { deriveBearerPubkey, signClaimMessage } from "./bearer.js";
import {
  claimSolInstruction,
  claimSplInstruction,
  createSolClaimInstruction,
  createSplClaimInstruction,
  ed25519VerifyInstruction,
  refundSolInstruction,
  refundSplInstruction,
} from "./instructions.js";
import { buildClaimMessage } from "./message.js";
import { deriveClaimPda, deriveConfigPda } from "./pda.js";
import { createClaimUrl } from "./url.js";

export interface GhostLinksClientOptions {
  connection: Connection;
  programId: PublicKey;
  network: Network;
  /** Origin used when composing claim URLs, e.g. https://app.example.com */
  appOrigin?: string;
}

export interface PreparedClaim {
  /** The bearer private seed. Handle with care; never send it anywhere. */
  secret: ClaimSecret;
  bearerPubkey: PublicKey;
  nonce: bigint;
  claimPda: PublicKey;
  publicClaimId: PublicClaimId;
  /** Unsigned transaction for the creator wallet to sign and send. */
  transaction: Transaction;
  /** Full claim URL (only when appOrigin was provided). */
  claimUrl: string | null;
  protocolFee: bigint;
  expiresAt: bigint;
}

export class GhostLinksClient {
  readonly connection: Connection;
  readonly programId: PublicKey;
  readonly network: Network;
  readonly appOrigin: string | null;

  constructor(opts: GhostLinksClientOptions) {
    this.connection = opts.connection;
    this.programId = opts.programId;
    this.network = opts.network;
    this.appOrigin = opts.appOrigin ?? null;
  }

  async getConfig(): Promise<ProtocolConfigAccount> {
    const [configPda] = deriveConfigPda(this.programId);
    const info = await this.connection.getAccountInfo(configPda);
    if (!info) throw new Error("protocol config account not found — program not initialized");
    return decodeProtocolConfig(info.data);
  }

  async getClaim(claimPda: PublicKey): Promise<GhostClaimAccount | null> {
    const info = await this.connection.getAccountInfo(claimPda);
    if (!info) return null;
    if (!info.owner.equals(this.programId)) {
      throw new Error("account at claim address is not owned by the ghost_links program");
    }
    return decodeGhostClaim(info.data);
  }

  async getClaimBySecret(secret: ClaimSecret): Promise<GhostClaimAccount | null> {
    const [pda] = deriveClaimPda(deriveBearerPubkey(secret), this.programId);
    return this.getClaim(pda);
  }

  private async buildTx(
    ixs: TransactionInstruction[],
    feePayer: PublicKey,
  ): Promise<Transaction> {
    const { blockhash, lastValidBlockHeight } =
      await this.connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ blockhash, lastValidBlockHeight, feePayer });
    tx.add(...ixs);
    return tx;
  }

  /** Generates the bearer seed locally, derives everything, returns an unsigned tx. */
  async createSolClaim(args: {
    amountLamports: bigint;
    /** unix seconds; must be within the protocol maximum lifetime. */
    expiresAt: bigint;
    creator: PublicKey;
    /** Inject fixtures only in tests. Omit in production code. */
    secretOverride?: ClaimSecret;
    nonceOverride?: bigint;
  }): Promise<PreparedClaim> {
    const config = await this.getConfig();
    const secret = args.secretOverride ?? generateSecret();
    const nonce = args.nonceOverride ?? generateNonce();
    const bearerPubkey = deriveBearerPubkey(secret);
    const [claimPda] = deriveClaimPda(bearerPubkey, this.programId);
    const ix = createSolClaimInstruction({
      programId: this.programId,
      bearerPubkey,
      nonce,
      amount: args.amountLamports,
      expiresAt: args.expiresAt,
      creator: args.creator,
      feeRecipient: config.feeRecipient,
    });
    const transaction = await this.buildTx([ix], args.creator);
    const publicClaimId = claimPda.toBase58() as PublicClaimId;
    return {
      secret,
      bearerPubkey,
      nonce,
      claimPda,
      publicClaimId,
      transaction,
      claimUrl: this.appOrigin ? createClaimUrl(this.appOrigin, publicClaimId, secret) : null,
      protocolFee: (args.amountLamports * BigInt(config.protocolFeeBps)) / 10_000n,
      expiresAt: args.expiresAt,
    };
  }

  async createSplClaim(args: {
    mint: PublicKey;
    amountRaw: bigint;
    expiresAt: bigint;
    creator: PublicKey;
    secretOverride?: ClaimSecret;
    nonceOverride?: bigint;
  }): Promise<PreparedClaim> {
    const config = await this.getConfig();
    if (!config.supportedMints.some((m) => m.equals(args.mint))) {
      throw new Error("mint is not on the program allowlist");
    }
    const secret = args.secretOverride ?? generateSecret();
    const nonce = args.nonceOverride ?? generateNonce();
    const bearerPubkey = deriveBearerPubkey(secret);
    const [claimPda] = deriveClaimPda(bearerPubkey, this.programId);
    const ix = createSplClaimInstruction({
      programId: this.programId,
      bearerPubkey,
      nonce,
      amount: args.amountRaw,
      expiresAt: args.expiresAt,
      creator: args.creator,
      feeRecipient: config.feeRecipient,
      mint: args.mint,
      creatorTokenAccount: getAssociatedTokenAddressSync(args.mint, args.creator),
    });
    const transaction = await this.buildTx([ix], args.creator);
    const publicClaimId = claimPda.toBase58() as PublicClaimId;
    return {
      secret,
      bearerPubkey,
      nonce,
      claimPda,
      publicClaimId,
      transaction,
      claimUrl: this.appOrigin ? createClaimUrl(this.appOrigin, publicClaimId, secret) : null,
      protocolFee: (args.amountRaw * BigInt(config.protocolFeeBps)) / 10_000n,
      expiresAt: args.expiresAt,
    };
  }

  /**
   * Builds [ed25519 verify, claim] as a pair. The bearer seed signs the
   * canonical message locally; only the signature enters the transaction.
   */
  async buildClaimSolTransaction(args: {
    secret: ClaimSecret;
    recipient: PublicKey;
    feePayer?: PublicKey;
  }): Promise<Transaction> {
    const bearerPubkey = deriveBearerPubkey(args.secret);
    const [claimPda] = deriveClaimPda(bearerPubkey, this.programId);
    const [claim, config] = await Promise.all([this.getClaim(claimPda), this.getConfig()]);
    if (!claim) throw new Error("claim not found on chain (settled or never created)");
    const message = buildClaimMessage({
      genesisHash: config.genesisHash,
      programId: this.programId,
      claimPda,
      recipient: args.recipient,
      nonce: claim.nonce,
      expiresAt: claim.expiresAt,
    });
    const signature = signClaimMessage(args.secret, message);
    const ixs = [
      ed25519VerifyInstruction({ bearerPubkey, message, signature }),
      claimSolInstruction({
        programId: this.programId,
        bearerPubkey,
        creator: claim.creator,
        recipient: args.recipient,
      }),
    ];
    return this.buildTx(ixs, args.feePayer ?? args.recipient);
  }

  async buildClaimSplTransaction(args: {
    secret: ClaimSecret;
    /** Wallet that will OWN the received tokens (bound into the signature). */
    recipientOwner: PublicKey;
    recipientTokenAccount: PublicKey;
    feePayer: PublicKey;
  }): Promise<Transaction> {
    const bearerPubkey = deriveBearerPubkey(args.secret);
    const [claimPda] = deriveClaimPda(bearerPubkey, this.programId);
    const [claim, config] = await Promise.all([this.getClaim(claimPda), this.getConfig()]);
    if (!claim) throw new Error("claim not found on chain (settled or never created)");
    const message = buildClaimMessage({
      genesisHash: config.genesisHash,
      programId: this.programId,
      claimPda,
      recipient: args.recipientOwner,
      nonce: claim.nonce,
      expiresAt: claim.expiresAt,
    });
    const signature = signClaimMessage(args.secret, message);
    const ixs = [
      ed25519VerifyInstruction({ bearerPubkey, message, signature }),
      claimSplInstruction({
        programId: this.programId,
        bearerPubkey,
        mint: claim.assetMint,
        recipientTokenAccount: args.recipientTokenAccount,
        creator: claim.creator,
      }),
    ];
    return this.buildTx(ixs, args.feePayer);
  }

  async buildRefundSolTransaction(args: {
    bearerPubkey: PublicKey;
    creator: PublicKey;
  }): Promise<Transaction> {
    const ix = refundSolInstruction({
      programId: this.programId,
      bearerPubkey: args.bearerPubkey,
      creator: args.creator,
    });
    return this.buildTx([ix], args.creator);
  }

  async buildRefundSplTransaction(args: {
    bearerPubkey: PublicKey;
    creator: PublicKey;
  }): Promise<Transaction> {
    const [claimPda] = deriveClaimPda(args.bearerPubkey, this.programId);
    const claim = await this.getClaim(claimPda);
    if (!claim) throw new Error("claim not found on chain (settled or never created)");
    const ix = refundSplInstruction({
      programId: this.programId,
      bearerPubkey: args.bearerPubkey,
      mint: claim.assetMint,
      creator: args.creator,
      creatorTokenAccount: getAssociatedTokenAddressSync(claim.assetMint, args.creator),
    });
    return this.buildTx([ix], args.creator);
  }
}

export { bs58 };
