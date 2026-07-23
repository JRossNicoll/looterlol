import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { ByteReader } from "@ghost-links/sdk";

/** Anchor event discriminator: sha256("event:<Name>")[0..8]. */
function eventDisc(name: string): Buffer {
  return createHash("sha256").update(`event:${name}`).digest().subarray(0, 8);
}

const DISC_CREATED = eventDisc("ClaimCreated");
const DISC_CLAIMED = eventDisc("ClaimClaimed");
const DISC_REFUNDED = eventDisc("ClaimRefunded");

export type ParsedEvent =
  | {
      kind: "created";
      claim: string;
      bearerPubkey: string;
      nonce: bigint;
      creator: string;
      assetMint: string;
      amount: bigint;
      protocolFee: bigint;
      createdAt: bigint;
      expiresAt: bigint;
    }
  | {
      kind: "claimed";
      claim: string;
      recipient: string;
      creator: string;
      assetMint: string;
      amount: bigint;
      claimedAt: bigint;
    }
  | {
      kind: "refunded";
      claim: string;
      creator: string;
      assetMint: string;
      amount: bigint;
      refundedAt: bigint;
    };

/**
 * Keeps `Program data:` records emitted while the configured program is the
 * active invocation. This prevents a different program in the same
 * transaction from fabricating a look-alike Anchor event for API verification.
 */
export function logsScopedToProgram(logs: string[], expectedProgramId: string): string[] {
  const stack: string[] = [];
  const scoped: string[] = [];
  for (const line of logs) {
    const invoke = line.match(/^Program (\S+) invoke \[\d+\]$/);
    if (invoke?.[1]) {
      stack.push(invoke[1]);
      continue;
    }
    if (line.startsWith("Program data:") && stack.at(-1) === expectedProgramId) {
      scoped.push(line);
      continue;
    }
    const complete = line.match(/^Program (\S+) (?:success|failed:.*)$/);
    if (complete?.[1]) {
      const index = stack.lastIndexOf(complete[1]);
      if (index >= 0) stack.splice(index);
    }
  }
  return scoped;
}

/** Parses "Program data: <base64>" log lines emitted by anchor's emit!. */
export function parseEventLogs(logs: string[]): ParsedEvent[] {
  const out: ParsedEvent[] = [];
  for (const line of logs) {
    const m = line.match(/^Program data: (.+)$/);
    if (!m || !m[1]) continue;
    let buf: Buffer;
    try {
      buf = Buffer.from(m[1], "base64");
    } catch {
      continue;
    }
    if (buf.length < 8) continue;
    const disc = buf.subarray(0, 8);
    const r = new ByteReader(new Uint8Array(buf.subarray(8)));
    try {
      if (disc.equals(DISC_CREATED)) {
        out.push({
          kind: "created",
          claim: new PublicKey(r.fixedBytes(32)).toBase58(),
          bearerPubkey: new PublicKey(r.fixedBytes(32)).toBase58(),
          nonce: r.u64(),
          creator: new PublicKey(r.fixedBytes(32)).toBase58(),
          assetMint: new PublicKey(r.fixedBytes(32)).toBase58(),
          amount: r.u64(),
          protocolFee: r.u64(),
          createdAt: r.i64(),
          expiresAt: r.i64(),
        });
      } else if (disc.equals(DISC_CLAIMED)) {
        out.push({
          kind: "claimed",
          claim: new PublicKey(r.fixedBytes(32)).toBase58(),
          recipient: new PublicKey(r.fixedBytes(32)).toBase58(),
          creator: new PublicKey(r.fixedBytes(32)).toBase58(),
          assetMint: new PublicKey(r.fixedBytes(32)).toBase58(),
          amount: r.u64(),
          claimedAt: r.i64(),
        });
      } else if (disc.equals(DISC_REFUNDED)) {
        out.push({
          kind: "refunded",
          claim: new PublicKey(r.fixedBytes(32)).toBase58(),
          creator: new PublicKey(r.fixedBytes(32)).toBase58(),
          assetMint: new PublicKey(r.fixedBytes(32)).toBase58(),
          amount: r.u64(),
          refundedAt: r.i64(),
        });
      }
    } catch {
      // Truncated/foreign event — ignore; reconciliation will catch reality.
    }
  }
  return out;
}
