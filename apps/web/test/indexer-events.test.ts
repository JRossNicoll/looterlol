import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { logsScopedToProgram, parseEventLogs } from "../src/indexer/events";

function eventLog(name: string, payload: Buffer): string {
  const disc = createHash("sha256").update(`event:${name}`).digest().subarray(0, 8);
  return `Program data: ${Buffer.concat([disc, payload]).toString("base64")}`;
}

describe("indexer event parsing", () => {
  it("parses ClaimCreated with bearer key and nonce", () => {
    const claim = Keypair.generate().publicKey;
    const bearer = Keypair.generate().publicKey;
    const creator = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const nonce = Buffer.alloc(8);
    nonce.writeBigUInt64LE(777n);
    const nums = Buffer.alloc(32);
    nums.writeBigUInt64LE(1_000_000n, 0); // amount
    nums.writeBigUInt64LE(2_500n, 8); // fee
    nums.writeBigInt64LE(1_700_000_000n, 16); // created
    nums.writeBigInt64LE(1_700_086_400n, 24); // expires
    const payload = Buffer.concat([
      claim.toBuffer(),
      bearer.toBuffer(),
      nonce,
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
      expect(e.bearerPubkey).toBe(bearer.toBase58());
      expect(e.nonce).toBe(777n);
      expect(e.amount).toBe(1_000_000n);
      expect(e.expiresAt).toBe(1_700_086_400n);
    }
  });

  it("parses ClaimClaimed and ClaimRefunded", () => {
    const claim = Keypair.generate().publicKey;
    const recipient = Keypair.generate().publicKey;
    const creator = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const tail = Buffer.alloc(16);
    tail.writeBigUInt64LE(5_000n, 0);
    tail.writeBigInt64LE(1_700_000_100n, 8);
    const claimed = parseEventLogs([
      eventLog(
        "ClaimClaimed",
        Buffer.concat([claim.toBuffer(), recipient.toBuffer(), creator.toBuffer(), mint.toBuffer(), tail]),
      ),
    ]);
    expect(claimed[0]?.kind).toBe("claimed");
    const refunded = parseEventLogs([
      eventLog(
        "ClaimRefunded",
        Buffer.concat([claim.toBuffer(), creator.toBuffer(), mint.toBuffer(), tail]),
      ),
    ]);
    expect(refunded[0]?.kind).toBe("refunded");
    if (refunded[0]?.kind === "refunded") {
      expect(refunded[0].amount).toBe(5_000n);
      expect(refunded[0].refundedAt).toBe(1_700_000_100n);
    }
  });

  it("ignores foreign and malformed program data", () => {
    expect(parseEventLogs(["Program log: hello", "Program data: !!!notbase64!!!"])).toHaveLength(0);
    expect(parseEventLogs([eventLog("SomethingElse", Buffer.alloc(64))])).toHaveLength(0);
    expect(parseEventLogs([eventLog("ClaimCreated", Buffer.alloc(10))])).toHaveLength(0);
  });

  it("accepts announcement events only from the configured program invocation", () => {
    const expected = "Expected111111111111111111111111111111111";
    const foreign = "Foreign1111111111111111111111111111111111";
    const expectedData = "Program data: ZXhwZWN0ZWQ=";
    const foreignData = "Program data: Zm9yZWlnbg==";
    const scoped = logsScopedToProgram(
      [
        `Program ${expected} invoke [1]`,
        expectedData,
        `Program ${foreign} invoke [2]`,
        foreignData,
        `Program ${foreign} success`,
        expectedData,
        `Program ${expected} success`,
      ],
      expected,
    );
    expect(scoped).toEqual([expectedData, expectedData]);
  });
});
