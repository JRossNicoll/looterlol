import { beforeAll, describe, expect, it } from "vitest";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { createCommitment, generateSecret } from "@ghost-links/shared";
import type { ClaimSecret, Commitment } from "@ghost-links/shared";
import { claimSolInstruction, deriveClaimPda } from "@ghost-links/sdk";
import { verifyClaimTemplate } from "../src/lib/relayer.js";

const PROGRAM_ID = new PublicKey("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");
process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID = PROGRAM_ID.toBase58();

const relayer = Keypair.generate();
const recipient = Keypair.generate().publicKey;
let secret: ClaimSecret;
let commitment: Commitment;
let claimPda: PublicKey;

beforeAll(async () => {
  secret = generateSecret();
  commitment = await createCommitment(secret);
  [claimPda] = deriveClaimPda(commitment, PROGRAM_ID);
});

function makeTx(): Transaction {
  const tx = new Transaction();
  tx.add(claimSolInstruction({ programId: PROGRAM_ID, commitment, secret, recipient }));
  tx.feePayer = relayer.publicKey;
  tx.recentBlockhash = "11111111111111111111111111111111";
  return tx;
}

describe("relayer template verification", () => {
  it("accepts the canonical claim transaction", () => {
    const check = verifyClaimTemplate(makeTx(), claimPda.toBase58(), relayer.publicKey);
    expect(check.ok).toBe(true);
  });

  it("accepts an optional compute-unit-limit prefix", () => {
    const tx = new Transaction();
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 50_000 }));
    tx.add(claimSolInstruction({ programId: PROGRAM_ID, commitment, secret, recipient }));
    tx.feePayer = relayer.publicKey;
    tx.recentBlockhash = "11111111111111111111111111111111";
    expect(verifyClaimTemplate(tx, claimPda.toBase58(), relayer.publicKey).ok).toBe(true);
  });

  it("rejects foreign programs, transfers, and drain attempts", () => {
    const tx = makeTx();
    tx.add(
      SystemProgram.transfer({
        fromPubkey: relayer.publicKey,
        toPubkey: recipient,
        lamports: 1_000_000,
      }),
    );
    expect(verifyClaimTemplate(tx, claimPda.toBase58(), relayer.publicKey).ok).toBe(false);

    const onlyTransfer = new Transaction();
    onlyTransfer.add(
      SystemProgram.transfer({
        fromPubkey: relayer.publicKey,
        toPubkey: recipient,
        lamports: 1,
      }),
    );
    onlyTransfer.feePayer = relayer.publicKey;
    onlyTransfer.recentBlockhash = "11111111111111111111111111111111";
    expect(verifyClaimTemplate(onlyTransfer, claimPda.toBase58(), relayer.publicKey).ok).toBe(false);
  });

  it("rejects claim-account substitution", () => {
    const other = Keypair.generate().publicKey.toBase58();
    expect(verifyClaimTemplate(makeTx(), other, relayer.publicKey).ok).toBe(false);
  });

  it("rejects a wrong fee payer", () => {
    const tx = makeTx();
    tx.feePayer = recipient;
    expect(verifyClaimTemplate(tx, claimPda.toBase58(), relayer.publicKey).ok).toBe(false);
  });

  it("rejects setComputeUnitPrice (fee manipulation) in the budget slot", () => {
    const tx = new Transaction();
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10_000_000 }));
    tx.add(claimSolInstruction({ programId: PROGRAM_ID, commitment, secret, recipient }));
    tx.feePayer = relayer.publicKey;
    tx.recentBlockhash = "11111111111111111111111111111111";
    expect(verifyClaimTemplate(tx, claimPda.toBase58(), relayer.publicKey).ok).toBe(false);
  });
});
