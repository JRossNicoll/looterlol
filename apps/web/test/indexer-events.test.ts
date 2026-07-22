import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { parseEventLogs } from "../src/indexer/events.js";

function eventLog(name: string, payload: Buffer): string {
  const disc = createHash("sha256").update(`event:${name}`).digest().subarray(0, 8);
  return `Program data: ${Buffer.concat([disc, payload]).toString("base64")}`;
}

describe("indexer event parsing", () => {
  it("parses ClaimCreated", () => {
    const claim = Keypair.generate().publicKey;
    const creator = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const commitment = Buffer.alloc(32, 7);
    const nums = Buffer.alloc(32);
    nums.writeBigUInt64LE(1_000_000n, 0); // amount
    nums.writeBigUInt64LE(2_500n, 8); // fee
    nums.writeBigInt64LE(1_700_000_000n, 16); // created
    nums.writeBigInt64LE(1_700_086_400n, 24); // expires
    const payload = Buffer.concat([
      claim.toBuffer(),
      commitment,
      creator.toBuffer(),
      mint.toBuffer(),
      nums,
    ]);
    const events = parseEventLogs([eventLog("ClaimCreated", payload)]);
    expect(events).toHaveLength(1);
    const e = events[0]!;
    expect(e.kind).toBe("created");
    if (e.kind === "created") {
      expect(e.claim).toBe(claim.toBase58());
      expect(e.amount).toBe(1_000_000n);
      expect(e.expiresAt).toBe(1_700_086_400n);
      expect(e.commitmentHex).toBe(commitment.toString("hex"));
    }
  });

  it("ignores foreign and malformed program data", () => {
    expect(parseEventLogs(["Program log: hello", "Program data: !!!notbase64!!!"])).toHaveLength(0);
    expect(parseEventLogs([eventLog("SomethingElse", Buffer.alloc(64))])).toHaveLength(0);
    // truncated ClaimCreated payload must not throw
    expect(parseEventLogs([eventLog("ClaimCreated", Buffer.alloc(10))])).toHaveLength(0);
  });
});
