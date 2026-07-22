import { and, eq, lt } from "drizzle-orm";
import { PublicKey, type ConfirmedSignatureInfo } from "@solana/web3.js";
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
 *  - The chain is the source of truth. Events are treated as POINTERS:
 *    "created" is only recorded after re-reading the live account;
 *    "claimed"/"refunded" are only recorded when the transaction really
 *    invoked this program AND the claim account is now closed (settlement
 *    closes accounts by design). A log line forged by a foreign program in
 *    the same transaction can satisfy neither check.
 *  - Resumes from a persisted signature cursor; failures do not advance it.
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
        set: { lastProcessedSlot: slot, lastSignature: signature, updatedAt: new Date() },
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
    // Only transactions that actually invoke ghost_links can settle claims;
    // a foreign program's forged "Program data:" log is ignored otherwise.
    const keys = tx.transaction.message.getAccountKeys({
      accountKeysFromLookups: tx.meta.loadedAddresses ?? undefined,
    });
    const invoked = tx.transaction.message.compiledInstructions.some((ix) =>
      keys.get(ix.programIdIndex)?.equals(programId()),
    );
    if (!invoked) return;

    for (const event of parseEventLogs(tx.meta.logMessages ?? [])) {
      await this.applyEvent(event, signature, slot);
    }
  }

  private async applyEvent(event: ParsedEvent, signature: string, slot: bigint): Promise<void> {
    if (event.kind === "created") {
      // Chain truth: only record creations whose account really exists.
      const chain = await fetchClaimFromChain(event.claim);
      if (!chain) {
        logger.warn({ claim: event.claim }, "indexer: created event without live account");
        return;
      }
      const mint = chain.account.assetMint.toBase58();
      const token = findToken(mint);
      await this.db
        .insert(schema.claims)
        .values({
          publicId: event.claim,
          network: this.network,
          programId: programId().toBase58(),
          pdaAddress: event.claim,
          bearerPubkey: chain.account.bearerPubkey.toBase58(),
          creatorAddress: chain.account.creator.toBase58(),
          assetMint: mint,
          amountRaw: chain.account.amount,
          tokenDecimals: token?.decimals ?? (mint === NATIVE_SOL_SENTINEL ? 9 : 0),
          createdAtChain: chain.account.createdAt,
          expiresAtChain: chain.account.expiresAt,
          status: "created",
          creationSignature: signature,
          indexedSlot: slot,
          lastVerifiedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [schema.claims.network, schema.claims.pdaAddress],
          set: { indexedSlot: slot, lastVerifiedAt: new Date() },
        });
      return;
    }

    // Settlements close the account; require that to be true on chain.
    const stillLive = await fetchClaimFromChain(event.claim);
    if (stillLive) {
      logger.warn(
        { claim: event.claim, kind: event.kind },
        "indexer: settlement event but account still live — ignoring (possible forgery/reorg)",
      );
      return;
    }
    const patch =
      event.kind === "claimed"
        ? { status: "claimed" as const, claimSignature: signature }
        : { status: "refunded" as const, refundSignature: signature };
    await this.db
      .update(schema.claims)
      .set({ ...patch, indexedSlot: slot, lastVerifiedAt: new Date() })
      .where(
        and(eq(schema.claims.network, this.network), eq(schema.claims.pdaAddress, event.claim)),
      );
  }

  /**
   * Periodic reconciliation. For every non-final row (plus stale rows):
   * a live account keeps status "created"; a closed account is resolved by
   * walking that PDA's signature history for the settlement event.
   */
  async reconcile(): Promise<number> {
    const stale = new Date(Date.now() - 10 * 60 * 1000);
    const createdRows = await this.db.query.claims.findMany({
      where: and(eq(schema.claims.network, this.network), eq(schema.claims.status, "created")),
      limit: 500,
    });
    const staleRows = await this.db.query.claims.findMany({
      where: and(eq(schema.claims.network, this.network), lt(schema.claims.lastVerifiedAt, stale)),
      limit: 500,
    });
    const seen = new Set<string>();
    let updated = 0;
    for (const row of [...createdRows, ...staleRows]) {
      if (seen.has(row.pdaAddress)) continue;
      seen.add(row.pdaAddress);
      const chain = await fetchClaimFromChain(row.pdaAddress);
      if (chain) {
        await this.db
          .update(schema.claims)
          .set({ lastVerifiedAt: new Date() })
          .where(eq(schema.claims.id, row.id));
        continue;
      }
      if (row.status !== "created") {
        await this.db
          .update(schema.claims)
          .set({ lastVerifiedAt: new Date() })
          .where(eq(schema.claims.id, row.id));
        continue;
      }
      const settled = await this.resolveSettlement(row.pdaAddress);
      if (settled) {
        const patch =
          settled.kind === "claimed"
            ? { status: "claimed" as const, claimSignature: settled.signature }
            : { status: "refunded" as const, refundSignature: settled.signature };
        await this.db
          .update(schema.claims)
          .set({ ...patch, lastVerifiedAt: new Date() })
          .where(eq(schema.claims.id, row.id));
        updated++;
      } else {
        logger.warn({ claim: row.pdaAddress }, "indexer: closed account with no settlement event");
      }
    }
    if (updated > 0) logger.info({ updated }, "indexer: reconciliation applied");
    return updated;
  }

  private async resolveSettlement(
    pdaAddress: string,
  ): Promise<{ kind: "claimed" | "refunded"; signature: string } | null> {
    const conn = getConnection();
    const sigs = await conn.getSignaturesForAddress(new PublicKey(pdaAddress), { limit: 25 });
    for (const sig of sigs) {
      if (sig.err) continue;
      const tx = await conn.getTransaction(sig.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (!tx?.meta || tx.meta.err) continue;
      const event = parseEventLogs(tx.meta.logMessages ?? []).find(
        (e) => (e.kind === "claimed" || e.kind === "refunded") && e.claim === pdaAddress,
      );
      if (event && event.kind !== "created") {
        return { kind: event.kind, signature: sig.signature };
      }
    }
    return null;
  }

  /** Sync env-configured tokens into the supported_tokens table. */
  async syncTokens(): Promise<void> {
    const { supportedTokens } = await import("../lib/tokens");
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
