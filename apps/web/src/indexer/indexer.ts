import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { ConfirmedSignatureInfo } from "@solana/web3.js";
import { NATIVE_SOL_SENTINEL } from "@ghost-links/shared";
import { type Db, schema } from "../lib/db/index";
import { env } from "../lib/env";
import { logger } from "../lib/logger";
import { fetchClaimFromChain, getConnection, programId } from "../lib/solana";
import { findToken } from "../lib/tokens";
import { parseEventLogs, type ParsedEvent } from "./events";

/**
 * Chain → database indexer.
 *
 * Invariants:
 *  - Idempotent: every write is an upsert keyed on unique on-chain identity.
 *  - The chain is the source of truth: status changes are applied only after
 *    re-reading the claim ACCOUNT (events tell us where to look; the account
 *    tells us what is true). A DB row can therefore never override chain
 *    state, and confirmation-level reorgs self-heal on reconciliation.
 *  - Resumes from a persisted signature cursor; missed slots are recovered by
 *    walking getSignaturesForAddress history until the cursor is met.
 */
export class GhostLinksIndexer {
  constructor(private readonly db: Db) {}

  private network = env().NEXT_PUBLIC_SOLANA_NETWORK;

  async loadCursor(): Promise<string | null> {
    const row = await this.db.query.indexerCursors.findFirst({
      where: and(
        eq(schema.indexerCursors.network, this.network),
        eq(schema.indexerCursors.programId, programId().toBase58()),
      ),
    });
    return row?.lastSignature ?? null;
  }

  async saveCursor(signature: string, slot: bigint): Promise<void> {
    await this.db
      .insert(schema.indexerCursors)
      .values({
        network: this.network,
        programId: programId().toBase58(),
        lastProcessedSlot: slot,
        lastSignature: signature,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [schema.indexerCursors.network, schema.indexerCursors.programId],
        set: {
          lastProcessedSlot: slot,
          lastSignature: signature,
          updatedAt: new Date(),
        },
      });
  }

  /** One polling pass: fetch signatures newer than the cursor, oldest-first. */
  async runOnce(): Promise<number> {
    const conn = getConnection();
    const until = (await this.loadCursor()) ?? undefined;
    const all: ConfirmedSignatureInfo[] = [];
    let before: string | undefined;
    for (;;) {
      const page = await conn.getSignaturesForAddress(
        programId(),
        { until, before, limit: 1000 },
        "confirmed",
      );
      all.push(...page);
      if (page.length < 1000) break;
      before = page[page.length - 1]!.signature;
    }
    all.reverse(); // oldest first

    let processed = 0;
    for (const sig of all) {
      if (sig.err) {
        await this.saveCursor(sig.signature, BigInt(sig.slot));
        continue;
      }
      try {
        await this.processSignature(sig.signature, BigInt(sig.slot));
        processed++;
      } catch (error) {
        logger.error({ signature: sig.signature, err: String(error) }, "indexer: tx failed");
        // Do not advance the cursor past a failure; retry next pass.
        break;
      }
      await this.saveCursor(sig.signature, BigInt(sig.slot));
    }
    return processed;
  }

  async processSignature(signature: string, slot: bigint): Promise<void> {
    const conn = getConnection();
    const tx = await conn.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    if (!tx?.meta || tx.meta.err) return;
    const events = parseEventLogs(tx.meta.logMessages ?? []);
    for (const event of events) {
      await this.applyEvent(event, signature, slot);
    }
  }

  private async applyEvent(event: ParsedEvent, signature: string, slot: bigint): Promise<void> {
    // Events point at the claim; the ACCOUNT decides what is recorded.
    const chain = await fetchClaimFromChain(event.claim);
    if (!chain) {
      logger.warn({ claim: event.claim }, "indexer: event for unknown account");
      return;
    }
    const mint = chain.account.assetMint.toBase58();
    const token = findToken(mint);

    if (event.kind === "created") {
      await this.db
        .insert(schema.claims)
        .values({
          publicId: event.claim,
          network: this.network,
          programId: programId().toBase58(),
          pdaAddress: event.claim,
          commitment: event.commitmentHex,
          creatorAddress: chain.account.creator.toBase58(),
          assetMint: mint,
          amountRaw: chain.account.amount,
          tokenDecimals: token?.decimals ?? (mint === NATIVE_SOL_SENTINEL ? 9 : 0),
          createdAtChain: chain.account.createdAt,
          expiresAtChain: chain.account.expiresAt,
          status: chain.statusText,
          creationSignature: signature,
          indexedSlot: slot,
          lastVerifiedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [schema.claims.network, schema.claims.pdaAddress],
          set: { status: chain.statusText, indexedSlot: slot, lastVerifiedAt: new Date() },
        });
      return;
    }

    const patch =
      event.kind === "claimed"
        ? { status: chain.statusText, claimSignature: signature }
        : { status: chain.statusText, refundSignature: signature };
    await this.db
      .update(schema.claims)
      .set({ ...patch, indexedSlot: slot, lastVerifiedAt: new Date() })
      .where(
        and(eq(schema.claims.network, this.network), eq(schema.claims.pdaAddress, event.claim)),
      );
  }

  /**
   * Periodic reconciliation: re-read every non-final claim account (plus any
   * rows unverified for 10+ minutes) and force DB status to chain status.
   */
  async reconcile(): Promise<number> {
    const stale = new Date(Date.now() - 10 * 60 * 1000);
    const rows = await this.db.query.claims.findMany({
      where: and(
        eq(schema.claims.network, this.network),
        inArray(schema.claims.status, ["created"]),
      ),
      limit: 500,
    });
    const staleRows = await this.db.query.claims.findMany({
      where: and(eq(schema.claims.network, this.network), lt(schema.claims.lastVerifiedAt, stale)),
      limit: 500,
    });
    const seen = new Set<string>();
    let updated = 0;
    for (const row of [...rows, ...staleRows]) {
      if (seen.has(row.pdaAddress)) continue;
      seen.add(row.pdaAddress);
      const chain = await fetchClaimFromChain(row.pdaAddress);
      if (!chain) continue; // account vanished — keep row, flag via logs
      if (chain.statusText !== row.status) {
        await this.db
          .update(schema.claims)
          .set({ status: chain.statusText, lastVerifiedAt: new Date() })
          .where(eq(schema.claims.id, row.id));
        updated++;
      } else {
        await this.db
          .update(schema.claims)
          .set({ lastVerifiedAt: new Date() })
          .where(eq(schema.claims.id, row.id));
      }
    }
    if (updated > 0) logger.info({ updated }, "indexer: reconciliation applied");
    return updated;
  }

  /** Sync env-configured tokens into the supported_tokens table. */
  async syncTokens(): Promise<void> {
    const { supportedTokens } = await import("../lib/tokens.js");
    for (const t of supportedTokens()) {
      await this.db
        .insert(schema.supportedTokens)
        .values({
          network: t.network,
          mint: t.mint,
          symbol: t.symbol,
          name: t.name,
          decimals: t.decimals,
          logoUri: t.logoUri,
          enabled: t.enabled,
          tokenProgram: t.tokenProgram,
        })
        .onConflictDoUpdate({
          target: [schema.supportedTokens.network, schema.supportedTokens.mint],
          set: { symbol: t.symbol, decimals: t.decimals, enabled: t.enabled },
        });
    }
  }
}

export { sql };
