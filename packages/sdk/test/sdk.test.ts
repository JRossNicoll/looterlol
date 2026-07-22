import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import nacl from "tweetnacl";
import {
  Ed25519Program,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
} from "@solana/web3.js";
import {
  ACCOUNT,
  ACCOUNT_NAMES,
  ByteReader,
  ByteWriter,
  IX,
  IX_NAMES,
  buildClaimMessage,
  claimSolInstruction,
  createClaimUrl,
  createSolClaimInstruction,
  decodeGhostClaim,
  deriveBearerKeypair,
  deriveBearerPubkey,
  deriveClaimPda,
  deriveConfigPda,
  ed25519VerifyInstruction,
  parseClaimUrl,
  refundSolInstruction,
  signClaimMessage,
} from "../src/index.js";
import { fromHex, decodeSecret } from "@ghost-links/shared";
import type { ClaimMessage, ClaimSecret, PublicClaimId } from "@ghost-links/shared";

const vectorsPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../shared/test-vectors/bearer-claims.json",
);
const file = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  programId: string;
  vectors: {
    name: string;
    seedHex: string;
    encodedSecret: string;
    bearerPubkey: string;
    expectedPda: string;
    pdaBump: number;
    nonce: string;
    expiresAt: number;
    recipientHex: string;
    genesisHashHex: string;
    expectedMessageHex: string;
    signatureHex: string;
  }[];
};
const { vectors } = file;
const PROGRAM_ID = new PublicKey(file.programId);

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

describe("bearer key derivation and PDAs", () => {
  it("derives the vector bearer keys and PDAs (address + bump)", () => {
    for (const v of vectors) {
      const seed = fromHex(v.seedHex) as ClaimSecret;
      const bearer = deriveBearerPubkey(seed);
      expect(bearer.toBase58()).toBe(v.bearerPubkey);
      const [pda, bump] = deriveClaimPda(bearer, PROGRAM_ID);
      expect(pda.toBase58()).toBe(v.expectedPda);
      expect(bump).toBe(v.pdaBump);
    }
  });

  it("derives a config PDA deterministically", () => {
    expect(deriveConfigPda(PROGRAM_ID)[0].equals(deriveConfigPda(PROGRAM_ID)[0])).toBe(true);
  });
});

describe("canonical claim message + signature", () => {
  it("builds byte-identical messages for every vector", () => {
    for (const v of vectors) {
      const message = buildClaimMessage({
        genesisHash: fromHex(v.genesisHashHex),
        programId: PROGRAM_ID,
        claimPda: new PublicKey(v.expectedPda),
        recipient: new PublicKey(fromHex(v.recipientHex)),
        nonce: BigInt(v.nonce),
        expiresAt: BigInt(v.expiresAt),
      });
      expect(Buffer.from(message).toString("hex")).toBe(v.expectedMessageHex);
    }
  });

  it("signs messages that verify against the vector signatures and keys", () => {
    for (const v of vectors) {
      const seed = fromHex(v.seedHex) as ClaimSecret;
      const message = fromHex(v.expectedMessageHex) as ClaimMessage;
      const signature = signClaimMessage(seed, message);
      expect(Buffer.from(signature).toString("hex")).toBe(v.signatureHex);
      const kp = deriveBearerKeypair(seed);
      expect(nacl.sign.detached.verify(message, signature, kp.publicKey.toBytes())).toBe(true);
    }
  });

  it("altered fields change the message (recipient, nonce, expiry, pda)", () => {
    const v = vectors[0]!;
    const base = {
      genesisHash: fromHex(v.genesisHashHex),
      programId: PROGRAM_ID,
      claimPda: new PublicKey(v.expectedPda),
      recipient: new PublicKey(fromHex(v.recipientHex)),
      nonce: BigInt(v.nonce),
      expiresAt: BigInt(v.expiresAt),
    };
    const original = Buffer.from(buildClaimMessage(base)).toString("hex");
    const mutations = [
      { ...base, recipient: Keypair.generate().publicKey },
      { ...base, claimPda: Keypair.generate().publicKey },
      { ...base, nonce: base.nonce + 1n },
      { ...base, expiresAt: base.expiresAt + 1n },
      { ...base, genesisHash: createHash("sha256").update("other-net").digest() },
    ];
    for (const m of mutations) {
      expect(Buffer.from(buildClaimMessage(m)).toString("hex")).not.toBe(original);
    }
  });
});

describe("claim URLs", () => {
  const secret = fromHex(vectors[2]!.seedHex) as ClaimSecret;
  const id = vectors[2]!.expectedPda as PublicClaimId;

  it("round-trips create → parse and keeps the seed only in the fragment", () => {
    const url = createClaimUrl("https://app.example.com", id, secret);
    expect(url).toBe(`https://app.example.com/claim/${id}#${vectors[2]!.encodedSecret}`);
    const parsed = parseClaimUrl(url);
    expect(parsed.publicClaimId).toBe(id);
    expect(Buffer.from(parsed.secret!)).toEqual(Buffer.from(secret));
    const u = new URL(url);
    expect(u.pathname.includes(vectors[2]!.encodedSecret)).toBe(false);
    expect(u.search).toBe("");
  });

  it("handles stripped and malformed fragments", () => {
    expect(parseClaimUrl(`https://app.example.com/claim/${id}`).secret).toBeNull();
    expect(() => parseClaimUrl(`https://x.com/claim/${id}#tooshort`)).toThrow();
    expect(() => parseClaimUrl("https://x.com/other/abc#AAAA")).toThrow();
  });
});

describe("instruction construction", () => {
  const seed = fromHex(vectors[0]!.seedHex) as ClaimSecret;
  const bearer = deriveBearerPubkey(seed);
  const creator = Keypair.generate().publicKey;
  const feeRecipient = Keypair.generate().publicKey;
  const recipient = Keypair.generate().publicKey;

  it("create_sol_claim: data = disc | bearer | nonce | amount | expiry", () => {
    const ix = createSolClaimInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: bearer,
      nonce: 99n,
      amount: 1_500_000_000n,
      expiresAt: 1_900_000_000n,
      creator,
      feeRecipient,
    });
    expect(ix.data.length).toBe(8 + 32 + 8 + 8 + 8);
    expect([...ix.data.subarray(0, 8)]).toEqual([...IX.createSolClaim]);
    expect([...ix.data.subarray(8, 40)]).toEqual([...bearer.toBytes()]);
    const r = new ByteReader(new Uint8Array(ix.data.subarray(40)));
    expect(r.u64()).toBe(99n);
    expect(r.u64()).toBe(1_500_000_000n);
    expect(r.i64()).toBe(1_900_000_000n);
    expect(ix.keys[0]!.isSigner).toBe(true);
    expect(ix.keys[2]!.pubkey.equals(deriveClaimPda(bearer, PROGRAM_ID)[0])).toBe(true);
    expect(ix.keys[4]!.pubkey.equals(SystemProgram.programId)).toBe(true);
  });

  it("claim_sol carries no secret material and references the instructions sysvar", () => {
    const ix = claimSolInstruction({ programId: PROGRAM_ID, bearerPubkey: bearer, creator, recipient });
    expect(ix.data.length).toBe(8); // discriminator only — no seed, ever
    expect(ix.keys.some((k) => k.pubkey.equals(SYSVAR_INSTRUCTIONS_PUBKEY))).toBe(true);
    expect(ix.keys.every((k) => !k.isSigner)).toBe(true);
    const serialized = Buffer.from(ix.data).toString("hex");
    expect(serialized).not.toContain(vectors[0]!.seedHex);
  });

  it("ed25519 verify instruction targets the native program with self-referencing offsets", () => {
    const message = fromHex(vectors[0]!.expectedMessageHex) as ClaimMessage;
    const signature = signClaimMessage(seed, message);
    const ix = ed25519VerifyInstruction({ bearerPubkey: bearer, message, signature });
    expect(ix.programId.equals(Ed25519Program.programId)).toBe(true);
    expect(ix.data[0]).toBe(1); // one signature
    // all three instruction indices must be u16::MAX (position-independent)
    const view = new DataView(Uint8Array.from(ix.data).buffer);
    expect(view.getUint16(4, true)).toBe(0xffff); // signature_instruction_index
    expect(view.getUint16(8, true)).toBe(0xffff); // public_key_instruction_index
    expect(view.getUint16(14, true)).toBe(0xffff); // message_instruction_index
    // and the raw seed must not appear anywhere in the instruction
    expect(Buffer.from(ix.data).toString("hex")).not.toContain(vectors[0]!.seedHex);
  });

  it("refund_sol requires the creator signature", () => {
    const ix = refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: bearer, creator });
    expect(ix.keys[1]!.pubkey.equals(creator)).toBe(true);
    expect(ix.keys[1]!.isSigner).toBe(true);
  });
});

describe("account decoding", () => {
  it("round-trips a GhostClaim v2 account buffer", () => {
    const creator = Keypair.generate().publicKey;
    const bearer = Keypair.generate().publicKey;
    const data = new ByteWriter()
      .bytes(ACCOUNT.ghostClaim)
      .u8(2)
      .fixedBytes(creator.toBytes(), 32)
      .fixedBytes(SystemProgram.programId.toBytes(), 32)
      .fixedBytes(bearer.toBytes(), 32)
      .u64(777n)
      .u64(42n)
      .u64(1n)
      .i64(100n)
      .i64(200n)
      .u8(254)
      .build();
    const decoded = decodeGhostClaim(data);
    expect(decoded.version).toBe(2);
    expect(decoded.creator.equals(creator)).toBe(true);
    expect(decoded.bearerPubkey.equals(bearer)).toBe(true);
    expect(decoded.nonce).toBe(777n);
    expect(decoded.amount).toBe(42n);
    expect(decoded.expiresAt).toBe(200n);
    expect(decoded.bump).toBe(254);
  });

  it("rejects wrong discriminators and truncated buffers", () => {
    expect(() => decodeGhostClaim(new Uint8Array(146))).toThrow(/discriminator/);
    expect(() =>
      decodeGhostClaim(new ByteWriter().bytes(ACCOUNT.ghostClaim).u8(2).build()),
    ).toThrow();
  });
});

describe("secret encode/decode symmetry with vectors", () => {
  it("all vectors decode to their raw seed", () => {
    for (const v of vectors) {
      expect(Buffer.from(decodeSecret(v.encodedSecret))).toEqual(Buffer.from(fromHex(v.seedHex)));
    }
  });
});
