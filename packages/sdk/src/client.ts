import {
  Connection,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  createCommitment,
  generateSecret,
  type ClaimSecret,
  type Commitment,
  type Network,
  type PublicClaimId,
} from "@ghost-links/shared";
import { decodeGhostClaim, decodeProtocolConfig } from "./accounts.js";
import type { GhostClaimAccount, ProtocolConfigAccount } from "./accounts.js";
import {
  claimSolInstruction,
  claimSplInstruction,
  createSolClaimInstruction,
  createSplClaimInstruction,
  refundSolInstruction,
  refundSplInstruction,
} from "./instructions.js";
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
  /** The raw secret. Handle with care; never send it anywhere. */
  secret: ClaimSecret;
  commitment: Commitment;
  claimPda: PublicKey;
  publicClaimId: PublicClaimId;
  /** Unsigned transaction for the creator wallet to sign and send. */
  transaction: Transaction;
  /** Full claim URL (only when appOrigin was provided). */
  claimUrl: string | null;
  protocolFee: bigint;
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

  async getClaimByCommitment(commitment: Commitment): Promise<GhostClaimAccount | null> {
    const [pda] = deriveClaimPda(commitment, this.programId);
    return this.getClaim(pda);
  }

  private async buildTx(ix: TransactionInstruction, feePayer: PublicKey): Promise<Transaction> {
    const { blockhash, lastValidBlockHeight } =
      await this.connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ blockhash, lastValidBlockHeight, feePayer });
    tx.add(ix);
    return tx;
  }

  /** Generates the secret locally, derives everything, returns an unsigned tx. */
  async createSolClaim(args: {
    amountLamports: bigint;
    /** unix seconds, or 0n for no expiry */
    expiresAt: bigint;
    creator: PublicKey;
    /** Inject a secret only in tests. Omit in production code. */
    secretOverride?: ClaimSecret;
  }): Promise<PreparedClaim> {
    const config = await this.getConfig();
    const secret = args.secretOverride ?? generateSecret();
    const commitment = await createCommitment(secret);
    const [claimPda] = deriveClaimPda(commitment, this.programId);
    const ix = createSolClaimInstruction({
      programId: this.programId,
      commitment,
      amount: args.amountLamports,
      expiresAt: args.expiresAt,
      creator: args.creator,
      feeRecipient: config.feeRecipient,
    });
    const transaction = await this.buildTx(ix, args.creator);
    const publicClaimId = claimPda.toBase58() as PublicClaimId;
    return {
      secret,
      commitment,
      claimPda,
      publicClaimId,
      transaction,
      claimUrl: this.appOrigin ? createClaimUrl(this.appOrigin, publicClaimId, secret) : null,
      protocolFee: (args.amountLamports * BigInt(config.protocolFeeBps)) / 10_000n,
    };
  }

  async createSplClaim(args: {
    mint: PublicKey;
    amountRaw: bigint;
    expiresAt: bigint;
    creator: PublicKey;
    secretOverride?: ClaimSecret;
  }): Promise<PreparedClaim> {
    const config = await this.getConfig();
    if (!config.supportedMints.some((m) => m.equals(args.mint))) {
      throw new Error("mint is not on the program allowlist");
    }
    const secret = args.secretOverride ?? generateSecret();
    const commitment = await createCommitment(secret);
    const [claimPda] = deriveClaimPda(commitment, this.programId);
    const ix = createSplClaimInstruction({
      programId: this.programId,
      commitment,
      amount: args.amountRaw,
      expiresAt: args.expiresAt,
      creator: args.creator,
      feeRecipient: config.feeRecipient,
      mint: args.mint,
      creatorTokenAccount: getAssociatedTokenAddressSync(args.mint, args.creator),
    });
    const transaction = await this.buildTx(ix, args.creator);
    const publicClaimId = claimPda.toBase58() as PublicClaimId;
    return {
      secret,
      commitment,
      claimPda,
      publicClaimId,
      transaction,
      claimUrl: this.appOrigin ? createClaimUrl(this.appOrigin, publicClaimId, secret) : null,
      protocolFee: (args.amountRaw * BigInt(config.protocolFeeBps)) / 10_000n,
    };
  }

  async buildClaimSolTransaction(args: {
    secret: ClaimSecret;
    recipient: PublicKey;
    feePayer?: PublicKey;
  }): Promise<Transaction> {
    const commitment = await createCommitment(args.secret);
    const ix = claimSolInstruction({
      programId: this.programId,
      commitment,
      secret: args.secret,
      recipient: args.recipient,
    });
    return this.buildTx(ix, args.feePayer ?? args.recipient);
  }

  async buildClaimSplTransaction(args: {
    secret: ClaimSecret;
    recipientTokenAccount: PublicKey;
    feePayer: PublicKey;
  }): Promise<Transaction> {
    const commitment = await createCommitment(args.secret);
    const claim = await this.getClaimByCommitment(commitment);
    if (!claim) throw new Error("claim not found on chain");
    const ix = claimSplInstruction({
      programId: this.programId,
      commitment,
      secret: args.secret,
      mint: claim.assetMint,
      recipientTokenAccount: args.recipientTokenAccount,
      creator: claim.creator,
    });
    return this.buildTx(ix, args.feePayer);
  }

  async buildRefundSolTransaction(args: {
    commitment: Commitment;
    creator: PublicKey;
  }): Promise<Transaction> {
    const ix = refundSolInstruction({
      programId: this.programId,
      commitment: args.commitment,
      creator: args.creator,
    });
    return this.buildTx(ix, args.creator);
  }

  async buildRefundSplTransaction(args: {
    commitment: Commitment;
    creator: PublicKey;
  }): Promise<Transaction> {
    const claim = await this.getClaimByCommitment(args.commitment);
    if (!claim) throw new Error("claim not found on chain");
    const ix = refundSplInstruction({
      programId: this.programId,
      commitment: args.commitment,
      mint: claim.assetMint,
      creator: args.creator,
      creatorTokenAccount: getAssociatedTokenAddressSync(claim.assetMint, args.creator),
    });
    return this.buildTx(ix, args.creator);
  }
}
