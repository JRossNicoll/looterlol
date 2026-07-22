import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  ACCOUNT,
  ACCOUNT_NAMES,
  ByteReader,
  ByteWriter,
  ClaimStatus,
  IX,
  IX_NAMES,
  claimSolInstruction,
  createClaimUrl,
  createSolClaimInstruction,
  decodeGhostClaim,
  deriveClaimPda,
  deriveConfigPda,
  parseClaimUrl,
  refundSolInstruction,
} from "../src/index.js";
import { fromHex, decodeSecret, encodeSecret } from "@ghost-links/shared";
import type { ClaimSecret, Commitment, PublicClaimId } from "@ghost-links/shared";

const vectorsPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../shared/test-vectors/commitments.json",
);
const { vectors } = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  vectors: {
    name: string;
    secretHex: string;
    encodedSecret: string;
    commitmentHex: string;
    programId: string;
    expectedPda: string;
    pdaBump: number;
  }[];
};
const PROGRAM_ID = new PublicKey(vectors[0]!.programId);

describe("discriminators", () => {
  it("match sha256(global:<ix>) / sha256(account:<name>) exactly", () => {
    for (const [key, name] of Object.entries(IX_NAMES)) {
      const expected = createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
      expect(Buffer.from(IX[key as keyof typeof IX])).toEqual(expected);
    }
    for (const [key, name] of Object.entries(ACCOUNT_NAMES)) {
      const expected = createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);
      expect(Buffer.from(ACCOUNT[key as keyof typeof ACCOUNT])).toEqual(expected);
    }
  });
});

describe("PDA derivation", () => {
  it("matches every cross-language vector (address and bump)", () => {
    for (const v of vectors) {
      const commitment = fromHex(v.commitmentHex) as Commitment;
      const [pda, bump] = deriveClaimPda(commitment, PROGRAM_ID);
      expect(pda.toBase58()).toBe(v.expectedPda);
      expect(bump).toBe(v.pdaBump);
    }
  });

  it("derives a config PDA deterministically", () => {
    const [a] = deriveConfigPda(PROGRAM_ID);
    const [b] = deriveConfigPda(PROGRAM_ID);
    expect(a.equals(b)).toBe(true);
  });
});

describe("claim URLs", () => {
  const secret = fromHex(vectors[2]!.secretHex) as ClaimSecret;
  const id = vectors[2]!.expectedPda as PublicClaimId;

  it("round-trips create → parse", () => {
    const url = createClaimUrl("https://app.example.com", id, secret);
    expect(url).toBe(`https://app.example.com/claim/${id}#${vectors[2]!.encodedSecret}`);
    const parsed = parseClaimUrl(url);
    expect(parsed.publicClaimId).toBe(id);
    expect(Buffer.from(parsed.secret!)).toEqual(Buffer.from(secret));
  });

  it("keeps the secret exclusively in the fragment", () => {
    const url = new URL(createClaimUrl("https://app.example.com", id, secret));
    const encoded = encodeSecret(secret);
    expect(url.pathname.includes(encoded)).toBe(false);
    expect(url.search).toBe("");
    expect(url.hash).toBe(`#${encoded}`);
  });

  it("handles a stripped fragment gracefully", () => {
    const parsed = parseClaimUrl(`https://app.example.com/claim/${id}`);
    expect(parsed.secret).toBeNull();
    expect(parsed.encodedSecret).toBeNull();
  });

  it("throws on malformed fragments and non-claim URLs", () => {
    expect(() => parseClaimUrl(`https://x.com/claim/${id}#tooshort`)).toThrow();
    expect(() => parseClaimUrl("https://x.com/other/abc#AAAA")).toThrow();
  });
});

describe("instruction construction", () => {
  const commitment = fromHex(vectors[0]!.commitmentHex) as Commitment;
  const secret = fromHex(vectors[0]!.secretHex) as ClaimSecret;
  const creator = Keypair.generate().publicKey;
  const feeRecipient = Keypair.generate().publicKey;
  const recipient = Keypair.generate().publicKey;

  it("create_sol_claim: data layout = disc | commitment | u64 amount | i64 expiry", () => {
    const ix = createSolClaimInstruction({
      programId: PROGRAM_ID,
      commitment,
      amount: 1_500_000_000n,
      expiresAt: 1_900_000_000n,
      creator,
      feeRecipient,
    });
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(ix.data.length).toBe(8 + 32 + 8 + 8);
    expect([...ix.data.subarray(0, 8)]).toEqual([...IX.createSolClaim]);
    expect([...ix.data.subarray(8, 40)]).toEqual([...commitment]);
    const r = new ByteReader(new Uint8Array(ix.data.subarray(40)));
    expect(r.u64()).toBe(1_500_000_000n);
    expect(r.i64()).toBe(1_900_000_000n);
    // account order mirrors the Rust context
    expect(ix.keys[0]!.pubkey.equals(creator)).toBe(true);
    expect(ix.keys[0]!.isSigner).toBe(true);
    expect(ix.keys[2]!.pubkey.equals(deriveClaimPda(commitment, PROGRAM_ID)[0])).toBe(true);
    expect(ix.keys[3]!.pubkey.equals(feeRecipient)).toBe(true);
    expect(ix.keys[4]!.pubkey.equals(SystemProgram.programId)).toBe(true);
  });

  it("claim_sol embeds the raw secret and needs no signer", () => {
    const ix = claimSolInstruction({ programId: PROGRAM_ID, commitment, secret, recipient });
    expect([...ix.data.subarray(8)]).toEqual([...secret]);
    expect(ix.keys.every((k) => !k.isSigner)).toBe(true);
  });

  it("refund_sol requires the creator signature", () => {
    const ix = refundSolInstruction({ programId: PROGRAM_ID, commitment, creator });
    expect(ix.keys[1]!.pubkey.equals(creator)).toBe(true);
    expect(ix.keys[1]!.isSigner).toBe(true);
  });
});

describe("account decoding", () => {
  it("round-trips a GhostClaim account buffer", () => {
    const creator = Keypair.generate().publicKey;
    const mint = SystemProgram.programId;
    const commitment = fromHex(vectors[1]!.commitmentHex);
    const data = new ByteWriter()
      .bytes(ACCOUNT.ghostClaim)
      .u8(1)
      .fixedBytes(creator.toBytes(), 32)
      .fixedBytes(mint.toBytes(), 32)
      .fixedBytes(commitment, 32)
      .u64(42n)
      .u64(1n)
      .i64(100n)
      .i64(200n)
      .i64(0n)
      .i64(0n)
      .u8(ClaimStatus.Created)
      .u8(254)
      .build();
    const decoded = decodeGhostClaim(data);
    expect(decoded.creator.equals(creator)).toBe(true);
    expect(decoded.amount).toBe(42n);
    expect(decoded.expiresAt).toBe(200n);
    expect(decoded.status).toBe(ClaimStatus.Created);
    expect(decoded.bump).toBe(254);
  });

  it("rejects wrong discriminators and truncated buffers", () => {
    expect(() => decodeGhostClaim(new Uint8Array(160))).toThrow(/discriminator/);
    expect(() =>
      decodeGhostClaim(new ByteWriter().bytes(ACCOUNT.ghostClaim).u8(1).build()),
    ).toThrow();
  });
});

describe("secret encode/decode symmetry with vectors", () => {
  it("all vectors decode to their raw secret", () => {
    for (const v of vectors) {
      expect(Buffer.from(decodeSecret(v.encodedSecret))).toEqual(Buffer.from(fromHex(v.secretHex)));
    }
  });
});
