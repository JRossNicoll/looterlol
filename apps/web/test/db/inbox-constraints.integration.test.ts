import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { desc } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "../../src/lib/db/schema";
import { expectDbViolation } from "./pg-assert";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const run = DATABASE_URL ? describe : describe.skip;

function inbox(over: Partial<typeof schema.ghostInboxes.$inferInsert> = {}) {
  return {
    id: crypto.randomUUID(),
    normalizedHandle: "alice",
    displayHandle: "alice",
    ownerWallet: "Owner11111111111111111111111111111111111111",
    network: "devnet",
    publicEncryptionKey: "A".repeat(43),
    keyVersion: 1,
    registrationSignature: "S".repeat(86),
    registrationMessageHash: "H".repeat(43),
    ...over,
  };
}

function announcement(over: Partial<typeof schema.inboxAnnouncements.$inferInsert> = {}) {
  return {
    id: crypto.randomUUID(),
    version: 1,
    network: "devnet",
    programId: "Program1111111111111111111111111111111111",
    claimPda: `Claim${crypto.randomUUID()}`,
    creationSignature: `Signature${crypto.randomUUID()}`,
    ephemeralPublicKey: "E".repeat(43),
    viewTag: "V".repeat(11),
    nonce: "N".repeat(32),
    ciphertext: "C".repeat(64),
    keyVersion: 1,
    verifiedSlot: 123n,
    ...over,
  };
}

run("Looter Inbox database isolation and constraints", () => {
  let sql: ReturnType<typeof postgres>;
  let db: PostgresJsDatabase<typeof schema>;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 4 });
    db = drizzle(sql, { schema });
    await db.delete(schema.inboxAnnouncements);
    await db.delete(schema.inboxRegistrationNonces);
    await db.delete(schema.ghostInboxes);
  });

  afterAll(async () => sql.end({ timeout: 5 }));

  it("enforces case-normalized handle uniqueness per network", async () => {
    await db.insert(schema.ghostInboxes).values(inbox());
    await expectDbViolation(
      db.insert(schema.ghostInboxes).values(inbox({ id: crypto.randomUUID(), publicEncryptionKey: "B".repeat(43) })),
      /ghost_inboxes_handle_unique|duplicate key/,
    );
    await db.insert(schema.ghostInboxes).values(
      inbox({ id: crypto.randomUUID(), network: "localnet", publicEncryptionKey: "B".repeat(43) }),
    );
  });

  it("rejects malformed handles, keys, and non-positive versions", async () => {
    await expectDbViolation(
      db.insert(schema.ghostInboxes).values(inbox({ id: crypto.randomUUID(), normalizedHandle: "bad--handle" })),
      /ghost_inboxes_handle_shape|check constraint/,
    );
    await expectDbViolation(
      db.insert(schema.ghostInboxes).values(inbox({ id: crypto.randomUUID(), normalizedHandle: "bob", publicEncryptionKey: "short" })),
      /ghost_inboxes_public_key_length|check constraint/,
    );
    await expectDbViolation(
      db.insert(schema.ghostInboxes).values(inbox({ id: crypto.randomUUID(), normalizedHandle: "carol", publicEncryptionKey: "C".repeat(43), keyVersion: 0 })),
      /ghost_inboxes_key_version_positive|check constraint/,
    );
  });

  it("prevents nonce replay at the storage boundary", async () => {
    const value = {
      nonceHash: "nonce-hash",
      ownerWallet: "owner",
      network: "devnet",
      issuedAt: new Date(Date.now() - 1_000),
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(schema.inboxRegistrationNonces).values(value);
    await expectDbViolation(
      db.insert(schema.inboxRegistrationNonces).values(value),
      /duplicate key/,
    );
  });

  it("deduplicates announcements by creation signature and claim PDA", async () => {
    const first = announcement({ claimPda: "claim-one", creationSignature: "signature-one" });
    await db.insert(schema.inboxAnnouncements).values(first);
    await expectDbViolation(
      db.insert(schema.inboxAnnouncements).values(announcement({ claimPda: "claim-two", creationSignature: first.creationSignature })),
      /creation_sig_unique|duplicate key/,
    );
    await expectDbViolation(
      db.insert(schema.inboxAnnouncements).values(announcement({ claimPda: first.claimPda, creationSignature: "signature-two" })),
      /claim_pda_unique|duplicate key/,
    );
  });

  it("enforces envelope field sizes and cursor ordering", async () => {
    await expectDbViolation(
      db.insert(schema.inboxAnnouncements).values(announcement({ ephemeralPublicKey: "short" })),
      /ephemeral_key_length|check constraint/,
    );
    await expectDbViolation(
      db.insert(schema.inboxAnnouncements).values(announcement({ ciphertext: "tiny" })),
      /ciphertext_length|check constraint/,
    );
    await db.insert(schema.inboxAnnouncements).values(announcement({ claimPda: "claim-page-2", creationSignature: "signature-page-2" }));
    const page = await db.query.inboxAnnouncements.findMany({ orderBy: [desc(schema.inboxAnnouncements.createdAt), desc(schema.inboxAnnouncements.id)], limit: 2 });
    expect(page).toHaveLength(2);
  });

  it("has no recipient or plaintext secret-bearing announcement columns", () => {
    const columns = Object.keys(schema.inboxAnnouncements);
    for (const forbidden of ["recipient", "handle", "wallet", "inboxId", "publicEncryptionKey", "amount", "mint", "memo", "note", "bearer", "seed", "private"]) {
      expect(columns.some((column) => column.toLowerCase().includes(forbidden.toLowerCase()))).toBe(false);
    }
  });
});
