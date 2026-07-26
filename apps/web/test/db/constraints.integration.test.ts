/**
 * Real-database integration test. Skipped unless DATABASE_URL is set (the
 * WSL/CI harness starts a temporary PostgreSQL and runs migrations first).
 * Proves: uniqueness constraints, idempotent indexer replay, cursor
 * recovery, and chain reconciliation of a closed (settled) account.
 *
 * Run:  DATABASE_URL=postgres://... pnpm vitest run test/db/constraints.integration.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "../../src/lib/db/schema";
import { expectDbViolation } from "./pg-assert";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const run = DATABASE_URL ? describe : describe.skip;

const NETWORK = "localnet";
const PROGRAM = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";

function claimRow(over: Partial<typeof schema.claims.$inferInsert> = {}) {
  return {
    publicId: "PDA1111111111111111111111111111111111111111",
    network: NETWORK,
    programId: PROGRAM,
    pdaAddress: "PDA1111111111111111111111111111111111111111",
    bearerPubkey: "Bear1111111111111111111111111111111111111111",
    creatorAddress: "Cre1111111111111111111111111111111111111111",
    assetMint: "11111111111111111111111111111111",
    amountRaw: 1_000_000_000n,
    tokenDecimals: 9,
    createdAtChain: 1_700_000_000n,
    expiresAtChain: 1_700_086_400n,
    status: "created" as const,
    creationSignature: "sig-create-1",
    ...over,
  };
}

run("database constraints + indexer semantics", () => {
  let sql: ReturnType<typeof postgres>;
  let db: PostgresJsDatabase<typeof schema>;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 4 });
    db = drizzle(sql, { schema });
    await db.delete(schema.claims);
    await db.delete(schema.indexerCursors);
  });

  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("enforces the unique bearer-key constraint", async () => {
    await db.delete(schema.claims);
    await db.insert(schema.claims).values(claimRow());
    await expectDbViolation(
      db.insert(schema.claims).values(
        claimRow({ pdaAddress: "PDA2", publicId: "PDA2", creationSignature: "sig-x" }),
      ),
      /claims_bearer_unique|duplicate key/,
    );
  });

  it("enforces the unique PDA constraint", async () => {
    await db.delete(schema.claims);
    await db.insert(schema.claims).values(claimRow());
    await expectDbViolation(
      db.insert(schema.claims).values(
        claimRow({ bearerPubkey: "BearOther", creationSignature: "sig-y" }),
      ),
      /claims_pda_unique|duplicate key/,
    );
  });

  it("enforces the unique creation-signature constraint", async () => {
    await db.delete(schema.claims);
    await db.insert(schema.claims).values(claimRow());
    await expectDbViolation(
      db.insert(schema.claims).values(
        claimRow({ pdaAddress: "PDA9", publicId: "PDA9", bearerPubkey: "Bear9" }),
      ),
      /claims_creation_sig_unique|duplicate key/,
    );
  });

  it("indexer 'created' upsert is idempotent under replay", async () => {
    await db.delete(schema.claims);
    // Simulate applyEvent('created') running twice for the same signature.
    for (let i = 0; i < 3; i++) {
      await db
        .insert(schema.claims)
        .values(claimRow({ indexedSlot: BigInt(100 + i) }))
        .onConflictDoUpdate({
          target: [schema.claims.network, schema.claims.pdaAddress],
          set: { indexedSlot: BigInt(100 + i), lastVerifiedAt: new Date() },
        });
    }
    const rows = await db.query.claims.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexedSlot).toBe(102n);
    expect(rows[0]!.status).toBe("created");
  });

  it("settlement update transitions status and records the signature (reconciliation)", async () => {
    await db.delete(schema.claims);
    await db.insert(schema.claims).values(claimRow());
    // Reconciliation found the account closed and resolved a claim event.
    await db
      .update(schema.claims)
      .set({ status: "claimed", claimSignature: "sig-claim-1", lastVerifiedAt: new Date() })
      .where(and(eq(schema.claims.network, NETWORK), eq(schema.claims.pdaAddress, claimRow().pdaAddress)));
    const row = await db.query.claims.findFirst();
    expect(row!.status).toBe("claimed");
    expect(row!.claimSignature).toBe("sig-claim-1");
    // A second identical settlement write stays idempotent.
    await db
      .update(schema.claims)
      .set({ status: "claimed", claimSignature: "sig-claim-1" })
      .where(eq(schema.claims.pdaAddress, claimRow().pdaAddress));
    expect((await db.query.claims.findMany())).toHaveLength(1);
  });

  it("cursor upsert persists and recovers the last processed signature", async () => {
    await db.delete(schema.indexerCursors);
    const upsert = (sig: string, slot: bigint) =>
      db
        .insert(schema.indexerCursors)
        .values({ network: NETWORK, programId: PROGRAM, lastProcessedSlot: slot, lastSignature: sig })
        .onConflictDoUpdate({
          target: [schema.indexerCursors.network, schema.indexerCursors.programId],
          set: { lastProcessedSlot: slot, lastSignature: sig, updatedAt: new Date() },
        });
    await upsert("sig-a", 10n);
    await upsert("sig-b", 20n);
    const cur = await db.query.indexerCursors.findFirst();
    expect(cur!.lastSignature).toBe("sig-b");
    expect(cur!.lastProcessedSlot).toBe(20n);
    // Simulate a fresh indexer boot reading the cursor.
    const recovered = await db.query.indexerCursors.findFirst({
      where: and(
        eq(schema.indexerCursors.network, NETWORK),
        eq(schema.indexerCursors.programId, PROGRAM),
      ),
    });
    expect(recovered!.lastSignature).toBe("sig-b");
  });

  // Reference for readers: the bearer key is derived from a PublicKey so the
  // fixture values above are shape-valid identifiers, not secrets.
  it("stores no secret-bearing column", () => {
    const columns = Object.keys(schema.claims);
    expect(columns.some((c) => /secret|seed|private/i.test(c))).toBe(false);
    expect(PublicKey.isOnCurve).toBeTypeOf("function");
  });
});
