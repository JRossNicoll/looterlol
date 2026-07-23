import {
  ComputeBudgetProgram,
  Ed25519Program,
  Keypair,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import { IX } from "@ghost-links/sdk";
import { env } from "./env";
import { getConnection, programId } from "./solana";

/**
 * Sponsored-claim relayer. OFF by default (ENABLE_SPONSORED_CLAIMS).
 *
 * The relayer pays ONLY the Solana network fee. It has no authority over any
 * escrow. It refuses to sign anything except a transaction that matches the
 * strict claim template below.
 *
 * Under the signature-bound claim scheme the sponsored transaction contains
 * only an Ed25519 SIGNATURE by the bearer key — never the bearer seed — so
 * the relayer (like the chain itself) learns nothing that could redirect the
 * claim to a different recipient.
 */

const COMPUTE_BUDGET_PROGRAM_ID = ComputeBudgetProgram.programId;

export function relayerKeypair(): Keypair | null {
  const runtime = env();
  // Defense in depth: the schema already rejects local private keys in
  // production, but this signing boundary independently refuses to load one.
  if (runtime.NODE_ENV === "production") return null;
  const raw = runtime.RELAYER_LOCAL_KEYPAIR;
  if (!raw) return null;
  try {
    // Local development only. Production must use a KMS signer; see
    // docs/DEPLOYMENT.md — the signing interface is isolated here on purpose.
    const bytes = raw.trim().startsWith("[")
      ? Uint8Array.from(JSON.parse(raw) as number[])
      : bs58decode(raw.trim());
    return Keypair.fromSecretKey(bytes);
  } catch {
    return null;
  }
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function bs58decode(s: string): Uint8Array {
  let x = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i === -1) throw new Error("invalid base58");
    x = x * 58n + BigInt(i);
  }
  const bytes: number[] = [];
  while (x > 0n) {
    bytes.unshift(Number(x & 0xffn));
    x >>= 8n;
  }
  for (const c of s) {
    if (c === "1") bytes.unshift(0);
    else break;
  }
  return Uint8Array.from(bytes);
}

export interface TemplateCheck {
  ok: boolean;
  reason?: string;
  claimPda?: PublicKey;
}

/**
 * A sponsorable transaction must be exactly:
 *   [optional ComputeBudget::setComputeUnitLimit]
 *   + the native Ed25519 signature-verification instruction
 *   + one ghost_links claim instruction (immediately after the ed25519 ix)
 * with the relayer as fee payer and no other required signatures. The
 * program itself re-verifies the ed25519 binding on-chain; this template
 * check just refuses to spend fees on anything else.
 */
export function verifyClaimTemplate(
  tx: Transaction,
  expectedClaimPda: string,
  relayerPubkey: PublicKey,
): TemplateCheck {
  const ixs = tx.instructions;
  if (ixs.length < 2 || ixs.length > 3) return { ok: false, reason: "instruction count" };

  let cursor = 0;
  if (ixs.length === 3) {
    const budget = ixs[0]!;
    if (!budget.programId.equals(COMPUTE_BUDGET_PROGRAM_ID)) {
      return { ok: false, reason: "first instruction must be compute budget" };
    }
    // setComputeUnitLimit discriminator = 2
    if (budget.data[0] !== 2) return { ok: false, reason: "disallowed compute budget op" };
    cursor = 1;
  }

  const edIx = ixs[cursor]!;
  if (!edIx.programId.equals(Ed25519Program.programId)) {
    return { ok: false, reason: "missing ed25519 verification instruction" };
  }
  if (edIx.keys.length !== 0 || edIx.data[0] !== 1) {
    return { ok: false, reason: "malformed ed25519 instruction" };
  }

  const claimIx = ixs[cursor + 1]!;
  if (!claimIx.programId.equals(programId())) {
    return { ok: false, reason: "wrong program id" };
  }
  const disc = claimIx.data.subarray(0, 8);
  const isSol = disc.equals(Buffer.from(IX.claimSol));
  const isSpl = disc.equals(Buffer.from(IX.claimSpl));
  if (!isSol && !isSpl) return { ok: false, reason: "not a claim instruction" };
  if (claimIx.data.length !== 8) return { ok: false, reason: "bad instruction data length" };

  const expectedAccounts = isSol ? 5 : 8;
  if (claimIx.keys.length !== expectedAccounts) return { ok: false, reason: "bad account count" };
  const claimAccount = claimIx.keys[1]!;
  if (claimAccount.pubkey.toBase58() !== expectedClaimPda) {
    return { ok: false, reason: "claim account mismatch" };
  }
  // A bearer claim requires no signatures beyond the fee payer.
  if (claimIx.keys.some((k) => k.isSigner)) {
    return { ok: false, reason: "claim instruction must not require signers" };
  }
  if (!tx.feePayer || !tx.feePayer.equals(relayerPubkey)) {
    return { ok: false, reason: "fee payer must be the relayer" };
  }
  const requiredSigners = tx.compileMessage().header.numRequiredSignatures;
  if (requiredSigners !== 1) return { ok: false, reason: "exactly one signature (relayer) allowed" };

  return { ok: true, claimPda: claimAccount.pubkey };
}

export async function simulateWithinBudget(
  tx: Transaction,
): Promise<{ ok: boolean; reason?: string; unitsConsumed?: number }> {
  const e = env();
  const sim = await getConnection().simulateTransaction(tx);
  if (sim.value.err) return { ok: false, reason: "simulation failed" };
  const units = sim.value.unitsConsumed ?? 0;
  if (units > e.RELAYER_MAX_COMPUTE_UNITS) return { ok: false, reason: "compute budget exceeded" };
  return { ok: true, unitsConsumed: units };
}
