/**
 * Regenerates test-vectors/commitments.json — the cross-language pin between
 * the browser/SDK commitment code and the Rust program. Run with:
 *   pnpm gen:vectors
 * Vectors are deterministic; regeneration must be byte-identical unless the
 * protocol constants changed (which is a protocol version bump).
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PublicKey } from "@solana/web3.js";

const PROGRAM_ID = new PublicKey("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");
const DOMAIN = "ghost-links-v1";
const CLAIM_SEED = "ghost-link";

const toB64Url = (b: Buffer) => b.toString("base64url");
const hex = (b: Buffer) => b.toString("hex");

// Deterministic secrets: fixed patterns, not random, so vectors are stable.
const secrets: { name: string; bytes: Buffer }[] = [
  { name: "all-zero", bytes: Buffer.alloc(32, 0) },
  { name: "all-ff", bytes: Buffer.alloc(32, 0xff) },
  { name: "ascending", bytes: Buffer.from(Array.from({ length: 32 }, (_, i) => i)) },
  { name: "descending", bytes: Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i)) },
  {
    name: "deadbeef-repeat",
    bytes: Buffer.from("deadbeef".repeat(8), "hex"),
  },
  {
    name: "sha256-of-ascii-ghost",
    bytes: createHash("sha256").update("ghost").digest(),
  },
];

const vectors = secrets.map(({ name, bytes }) => {
  const commitment = createHash("sha256")
    .update(Buffer.concat([Buffer.from(DOMAIN, "ascii"), bytes]))
    .digest();
  const [pda, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from(CLAIM_SEED, "ascii"), commitment],
    PROGRAM_ID,
  );
  return {
    name,
    secretHex: hex(bytes),
    encodedSecret: toB64Url(bytes),
    domain: DOMAIN,
    commitmentHex: hex(commitment),
    programId: PROGRAM_ID.toBase58(),
    claimSeed: CLAIM_SEED,
    expectedPda: pda.toBase58(),
    pdaBump: bump,
  };
});

const out = {
  version: 1,
  description:
    "Cross-language commitment/PDA vectors. Consumed by packages/shared tests (Vitest) and programs/ghost_links (cargo test). Regenerate with pnpm gen:vectors.",
  vectors,
};

const path = join(dirname(fileURLToPath(import.meta.url)), "..", "test-vectors", "commitments.json");
writeFileSync(path, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${vectors.length} vectors to ${path}`);
