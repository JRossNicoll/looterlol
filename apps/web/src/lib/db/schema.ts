import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Operational metadata only. The chain is the source of truth; this table is
 * an index for dashboards and lookups. There is — deliberately — no column
 * that could ever hold a raw claim secret.
 */
export const claims = pgTable(
  "claims",
  {
    id: serial("id").primaryKey(),
    publicId: text("public_id").notNull(), // claim PDA base58
    network: text("network").notNull(),
    programId: text("program_id").notNull(),
    pdaAddress: text("pda_address").notNull(),
    bearerPubkey: text("bearer_pubkey").notNull(), // base58 ed25519 public key
    creatorAddress: text("creator_address").notNull(),
    assetMint: text("asset_mint").notNull(),
    amountRaw: bigint("amount_raw", { mode: "bigint" }).notNull(),
    tokenDecimals: integer("token_decimals").notNull(),
    createdAtChain: bigint("created_at_chain", { mode: "bigint" }).notNull(),
    expiresAtChain: bigint("expires_at_chain", { mode: "bigint" }).notNull(),
    status: text("status", {
      enum: ["created", "claimed", "refunded"],
    }).notNull(),
    creationSignature: text("creation_signature").notNull(),
    claimSignature: text("claim_signature"),
    refundSignature: text("refund_signature"),
    indexedSlot: bigint("indexed_slot", { mode: "bigint" }).notNull().default(sql`0`),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("claims_bearer_unique").on(t.network, t.bearerPubkey),
    uniqueIndex("claims_pda_unique").on(t.network, t.pdaAddress),
    uniqueIndex("claims_creation_sig_unique").on(t.creationSignature),
    index("claims_creator_idx").on(t.network, t.creatorAddress),
    index("claims_status_idx").on(t.status),
  ],
);

export const supportedTokens = pgTable(
  "supported_tokens",
  {
    network: text("network").notNull(),
    mint: text("mint").notNull(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    decimals: integer("decimals").notNull(),
    logoUri: text("logo_uri"),
    enabled: boolean("enabled").notNull().default(true),
    tokenProgram: text("token_program").notNull(),
  },
  (t) => [primaryKey({ columns: [t.network, t.mint] })],
);

export const indexerCursors = pgTable(
  "indexer_cursors",
  {
    network: text("network").notNull(),
    programId: text("program_id").notNull(),
    lastProcessedSlot: bigint("last_processed_slot", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    lastSignature: text("last_signature"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.network, t.programId] })],
);
