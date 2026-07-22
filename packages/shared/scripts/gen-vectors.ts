/**
 * Regenerates test-vectors/bearer-claims.json — the cross-language pin
 * between the browser/SDK claim-authorization code and the Rust program.
 * Run with: pnpm gen:vectors
 * Vectors are deterministic; regeneration must be byte-identical unless the
 * protocol constants changed (which is a protocol version bump).
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

const PROGRAM_ID = new PublicKey("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");
const DOMAIN = "ghost-links-claim-v1";
const CLAIM_SEED = "ghost-link";

// Deterministic fixtures.
const GENESIS = createHash("sha256").update("ghost-links-test-genesis").digest();
const RECIPIENT = createHash("sha256").update("ghost-links-test-recipient").digest();

const seeds: { name: string; bytes: Buffer; nonce: bigint; expiresAt: bigint }[] = [
  { name: "ascending", bytes: Buffer.from(Array.from({ length: 32 }, (_, i) => i)), nonce: 1n, expiresAt: 1_800_000_000n },
  { name: "all-ff", bytes: Buffer.alloc(32, 0xff), nonce: 0xffffffffffffffffn, expiresAt: 1_900_000_000n },
  { name: "deadbeef-repeat", bytes: Buffer.from("deadbeef".repeat(8), "hex"), nonce: 42n, expiresAt: 2_000_000_000n },
  { name: "sha256-of-ascii-ghost", bytes: createHash("sha256").update("ghost").digest(), nonce: 7_777_777n, expiresAt: 1_753_000_000n },
  { name: "sha256-of-ascii-links", bytes: createHash("sha256").update("links").digest(), nonce: 123_456_789n, expiresAt: 1_760_000_000n },
];

function leU64(v: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(v);
  return b;
}

const vectors = seeds.map(({ name, bytes, nonce, expiresAt }) => {
  const kp = Keypair.fromSeed(bytes);
  const bearer = kp.publicKey;
  const [pda, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from(CLAIM_SEED, "ascii"), bearer.toBuffer()],
    PROGRAM_ID,
  );
  const message = Buffer.concat([
    Buffer.from(DOMAIN, "ascii"),
    GENESIS,
    PROGRAM_ID.toBuffer(),
    pda.toBuffer(),
    RECIPIENT,
    leU64(nonce),
    leU64(expiresAt), // i64 with positive values ≡ u64 LE
  ]);
  const signature = nacl.sign.detached(message, kp.secretKey);
  return {
    name,
    seedHex: bytes.toString("hex"),
    encodedSecret: bytes.toString("base64url"),
    bearerPubkey: bearer.toBase58(),
    bearerPubkeyHex: bearer.toBuffer().toString("hex"),
    expectedPda: pda.toBase58(),
    pdaBump: bump,
    nonce: nonce.toString(),
    expiresAt: Number(expiresAt),
    recipientHex: RECIPIENT.toString("hex"),
    genesisHashHex: GENESIS.toString("hex"),
    expectedMessageHex: message.toString("hex"),
    signatureHex: Buffer.from(signature).toString("hex"),
  };
});

const out = {
  version: 2,
  description:
    "Cross-language bearer-claim vectors: seed → ed25519 key → PDA → canonical authorization message → signature. Consumed by packages/shared + packages/sdk tests (Vitest) and programs/ghost_links (cargo test). Regenerate with pnpm gen:vectors.",
  domain: DOMAIN,
  programId: PROGRAM_ID.toBase58(),
  claimSeed: CLAIM_SEED,
  vectors,
};

const path = join(dirname(fileURLToPath(import.meta.url)), "..", "test-vectors", "bearer-claims.json");
writeFileSync(path, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${vectors.length} vectors to ${path}`);
