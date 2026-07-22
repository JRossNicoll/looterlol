import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CLAIM_AUTH_DOMAIN,
  CLAIM_MESSAGE_LENGTH,
  EXPIRATION_OPTIONS,
  SECRET_LENGTH,
  bytesEqual,
  decodeSecret,
  encodeSecret,
  fromHex,
  generateNonce,
  generateSecret,
  toHex,
} from "../src/index.js";
import type { ClaimSecret } from "../src/index.js";

const vectorsPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "test-vectors",
  "bearer-claims.json",
);
const file = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  domain: string;
  vectors: {
    name: string;
    seedHex: string;
    encodedSecret: string;
    expectedMessageHex: string;
  }[];
};

describe("bearer seed generation", () => {
  it("produces exactly 32 bytes", () => {
    expect(generateSecret().length).toBe(SECRET_LENGTH);
  });

  it("uses CSPRNG output (no duplicates across 100 draws)", () => {
    const seen = new Set(Array.from({ length: 100 }, () => toHex(generateSecret())));
    expect(seen.size).toBe(100);
  });

  it("nonces are non-zero u64 and unique", () => {
    const nonces = Array.from({ length: 50 }, () => generateNonce());
    for (const n of nonces) {
      expect(n).toBeGreaterThan(0n);
      expect(n).toBeLessThanOrEqual(0xffffffffffffffffn);
    }
    expect(new Set(nonces.map(String)).size).toBe(50);
  });
});

describe("protocol constants", () => {
  it("pins the authorization domain and message length", () => {
    expect(CLAIM_AUTH_DOMAIN).toBe("ghost-links-claim-v1");
    expect(file.domain).toBe(CLAIM_AUTH_DOMAIN);
    for (const v of file.vectors) {
      expect(v.expectedMessageHex.length / 2).toBe(CLAIM_MESSAGE_LENGTH);
    }
  });

  it("offers no never-expiring option and caps at 30 days", () => {
    const ids = EXPIRATION_OPTIONS.map((o) => o.id);
    expect(ids).not.toContain("never");
    for (const o of EXPIRATION_OPTIONS) {
      expect(o.seconds).toBeGreaterThan(0);
      expect(o.seconds).toBeLessThanOrEqual(2_592_000);
    }
  });
});

describe("secret encoding", () => {
  it("round-trips through base64url for every vector", () => {
    for (const v of file.vectors) {
      const secret = fromHex(v.seedHex) as ClaimSecret;
      const encoded = encodeSecret(secret);
      expect(encoded).toBe(v.encodedSecret);
      expect(bytesEqual(decodeSecret(encoded), secret)).toBe(true);
    }
  });

  it("is URL-safe (no characters needing percent-encoding)", () => {
    for (let i = 0; i < 50; i++) {
      const encoded = encodeSecret(generateSecret());
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(encodeURIComponent(encoded)).toBe(encoded);
    }
  });

  it("rejects malformed or wrong-length input", () => {
    expect(() => decodeSecret("not base64url!!")).toThrow();
    expect(() => decodeSecret("AAAA")).toThrow();
    expect(() => decodeSecret("")).toThrow();
  });
});
