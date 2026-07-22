import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  COMMITMENT_DOMAIN,
  SECRET_LENGTH,
  bytesEqual,
  createCommitment,
  decodeSecret,
  encodeSecret,
  fromHex,
  generateSecret,
  toHex,
} from "../src/index.js";
import type { ClaimSecret } from "../src/index.js";

const vectorsPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "test-vectors",
  "commitments.json",
);
const { vectors } = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  vectors: {
    name: string;
    secretHex: string;
    encodedSecret: string;
    domain: string;
    commitmentHex: string;
  }[];
};

describe("secret generation", () => {
  it("produces exactly 32 bytes", () => {
    expect(generateSecret().length).toBe(SECRET_LENGTH);
  });

  it("uses CSPRNG output (no duplicates across 100 draws)", () => {
    const seen = new Set(Array.from({ length: 100 }, () => toHex(generateSecret())));
    expect(seen.size).toBe(100);
  });
});

describe("commitment", () => {
  it("uses the pinned domain prefix", () => {
    expect(COMMITMENT_DOMAIN).toBe("ghost-links-v1");
  });

  it("matches every cross-language test vector (WebCrypto path)", async () => {
    expect(vectors.length).toBeGreaterThanOrEqual(6);
    for (const v of vectors) {
      expect(v.domain).toBe(COMMITMENT_DOMAIN);
      const secret = fromHex(v.secretHex) as ClaimSecret;
      const commitment = await createCommitment(secret);
      expect(toHex(commitment)).toBe(v.commitmentHex);
    }
  });

  it("agrees with node:crypto independently", async () => {
    const secret = generateSecret();
    const expected = createHash("sha256")
      .update(Buffer.concat([Buffer.from(COMMITMENT_DOMAIN, "ascii"), secret]))
      .digest("hex");
    expect(toHex(await createCommitment(secret))).toBe(expected);
  });

  it("rejects wrong-length secrets", async () => {
    await expect(createCommitment(new Uint8Array(31) as ClaimSecret)).rejects.toThrow();
  });
});

describe("secret encoding", () => {
  it("round-trips through base64url for every vector", () => {
    for (const v of vectors) {
      const secret = fromHex(v.secretHex) as ClaimSecret;
      const encoded = encodeSecret(secret);
      expect(encoded).toBe(v.encodedSecret);
      expect(bytesEqual(decodeSecret(encoded), secret)).toBe(true);
    }
  });

  it("is URL-safe (no +, /, =, or characters needing percent-encoding)", () => {
    for (let i = 0; i < 50; i++) {
      const encoded = encodeSecret(generateSecret());
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(encodeURIComponent(encoded)).toBe(encoded);
    }
  });

  it("rejects malformed or wrong-length input", () => {
    expect(() => decodeSecret("not base64url!!")).toThrow();
    expect(() => decodeSecret("AAAA")).toThrow(); // too short
    expect(() => decodeSecret("")).toThrow();
  });
});
