import {
  ComputeBudgetProgram,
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
 * Privacy note (documented in docs/SECURITY_MODEL.md): a sponsored claim
 * transaction necessarily contains the claim secret in its instruction data
 * (the secret is being spent and becomes public on-chain moments later). The
 * relayer verifies the transaction structurally, never extracts, stores or
 * logs the secret bytes, and the endpoint disables request-body logging. The
 * default wallet-paid flow never sends the secret to any server.
 */

const COMPUTE_BUDGET_PROGRAM_ID = ComputeBudgetProgram.programId;

export function relayerKeypair(): Keypair | null {
  const raw = env().RELAYER_LOCAL_KEYPAIR;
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
 *   [optional ComputeBudget::setComputeUnitLimit] + one ghost_links claim ix
 * with the relayer as fee payer and no other required signatures.
 */
export function verifyClaimTemplate(
  tx: Transaction,
  expectedClaimPda: string,
  relayerPubkey: PublicKey,
): TemplateCheck {
  const ixs = tx.instructions;
  if (ixs.length < 1 || ixs.length > 2) return { ok: false, reason: "instruction count" };

  let claimIx = ixs[0]!;
  if (ixs.length === 2) {
    const budget = ixs[0]!;
    if (!budget.programId.equals(COMPUTE_BUDGET_PROGRAM_ID)) {
      return { ok: false, reason: "first instruction must be compute budget" };
    }
    // setComputeUnitLimit discriminator = 2
    if (budget.data[0] !== 2) return { ok: false, reason: "disallowed compute budget op" };
    claimIx = ixs[1]!;
  }

  if (!claimIx.programId.equals(programId())) {
    return { ok: false, reason: "wrong program id" };
  }
  const disc = claimIx.data.subarray(0, 8);
  const isSol = disc.equals(Buffer.from(IX.claimSol));
  const isSpl = disc.equals(Buffer.from(IX.claimSpl));
  if (!isSol && !isSpl) return { ok: false, reason: "not a claim instruction" };
  if (claimIx.data.length !== 8 + 32) return { ok: false, reason: "bad instruction data length" };

  const expectedAccounts = isSol ? 2 : 6;
  if (claimIx.keys.length !== expectedAccounts) return { ok: false, reason: "bad account count" };
  const claimAccount = claimIx.keys[0]!;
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
