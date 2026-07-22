import { getDb } from "../lib/db/index";
import { env } from "../lib/env";
import { logger } from "../lib/logger";
import { getConnection, programId } from "../lib/solana";
import { GhostLinksIndexer } from "./indexer";

/**
 * Indexer entrypoint: `pnpm indexer`.
 * Subscribes to program logs over WS when available; a poll loop covers
 * missed slots either way, and reconciliation runs on a slower cadence.
 */
async function main(): Promise<void> {
  const db = getDb();
  if (!db) {
    logger.error("DATABASE_URL is required to run the indexer");
    process.exit(1);
  }
  const indexer = new GhostLinksIndexer(db);
  await indexer.syncTokens();
  logger.info(
    { program: programId().toBase58(), network: env().NEXT_PUBLIC_SOLANA_NETWORK },
    "indexer starting",
  );

  // Log subscription: cheap wake-up signal; the poll pass does the real work.
  let wake: (() => void) | null = null;
  try {
    getConnection().onLogs(
      programId(),
      () => {
        wake?.();
      },
      "confirmed",
    );
  } catch (error) {
    logger.warn({ err: String(error) }, "log subscription unavailable; polling only");
  }

  let lastReconcile = 0;
  for (;;) {
    try {
      const n = await indexer.runOnce();
      if (n > 0) logger.info({ transactions: n }, "indexer: processed");
      if (Date.now() - lastReconcile > 60_000) {
        lastReconcile = Date.now();
        await indexer.reconcile();
      }
    } catch (error) {
      logger.error({ err: String(error) }, "indexer pass failed");
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(resolve, 5_000);
    });
    wake = null;
  }
}

main().catch((error) => {
  logger.error({ err: String(error) }, "indexer crashed");
  process.exit(1);
});
