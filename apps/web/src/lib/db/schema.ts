import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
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

/** Public Inbox profiles. Only X25519 public keys are stored here. */
export const ghostInboxes = pgTable(
  "ghost_inboxes",
  {
    id: text("id").primaryKey(),
    normalizedHandle: text("normalized_handle").notNull(),
    displayHandle: text("display_handle").notNull(),
    ownerWallet: text("owner_wallet").notNull(),
    network: text("network").notNull(),
    publicEncryptionKey: text("public_encryption_key").notNull(),
    keyVersion: integer("key_version").notNull(),
    registrationSignature: text("registration_signature").notNull(),
    registrationMessageHash: text("registration_message_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("ghost_inboxes_handle_unique").on(t.network, t.normalizedHandle),
    uniqueIndex("ghost_inboxes_active_public_key_unique")
      .on(t.network, t.publicEncryptionKey)
      .where(sql`${t.revokedAt} is null`),
    index("ghost_inboxes_owner_idx").on(t.network, t.ownerWallet),
    check("ghost_inboxes_key_version_positive", sql`${t.keyVersion} > 0`),
    check(
      "ghost_inboxes_public_key_length",
      sql`length(${t.publicEncryptionKey}) between 42 and 44`,
    ),
    check(
      "ghost_inboxes_handle_shape",
      sql`${t.normalizedHandle} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.normalizedHandle}) between 3 and 24`,
    ),
  ],
);

/** Single-use wallet-registration challenges; only a SHA-256 nonce hash is stored. */
export const inboxRegistrationNonces = pgTable(
  "inbox_registration_nonces",
  {
    nonceHash: text("nonce_hash").primaryKey(),
    ownerWallet: text("owner_wallet").notNull(),
    network: text("network").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
  },
  (t) => [
    index("inbox_registration_nonces_owner_idx").on(t.network, t.ownerWallet),
    check("inbox_registration_nonces_window", sql`${t.expiresAt} > ${t.issuedAt}`),
  ],
);

/**
 * Recipient-agnostic append-only feed. Never add a handle, recipient wallet,
 * Inbox id/key, amount, mint, note, destination, or bearer seed column.
 */
export const inboxAnnouncements = pgTable(
  "inbox_announcements",
  {
    id: text("id").primaryKey(),
    version: integer("version").notNull(),
    network: text("network").notNull(),
    programId: text("program_id").notNull(),
    claimPda: text("claim_pda").notNull(),
    creationSignature: text("creation_signature").notNull(),
    ephemeralPublicKey: text("ephemeral_public_key").notNull(),
    viewTag: text("view_tag").notNull(),
    nonce: text("nonce").notNull(),
    ciphertext: text("ciphertext").notNull(),
    keyVersion: integer("key_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    verifiedSlot: bigint("verified_slot", { mode: "bigint" }).notNull(),
  },
  (t) => [
    uniqueIndex("inbox_announcements_creation_sig_unique").on(t.network, t.creationSignature),
    uniqueIndex("inbox_announcements_claim_pda_unique").on(t.network, t.claimPda),
    index("inbox_announcements_feed_idx").on(t.createdAt, t.id),
    check("inbox_announcements_version_v1", sql`${t.version} = 1`),
    check("inbox_announcements_key_version_positive", sql`${t.keyVersion} > 0`),
    check("inbox_announcements_ephemeral_key_length", sql`length(${t.ephemeralPublicKey}) = 43`),
    check("inbox_announcements_view_tag_length", sql`length(${t.viewTag}) = 11`),
    check("inbox_announcements_nonce_length", sql`length(${t.nonce}) = 32`),
    check(
      "inbox_announcements_ciphertext_length",
      sql`length(${t.ciphertext}) between 22 and 24000`,
    ),
  ],
);
