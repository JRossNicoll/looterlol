import type { ClaimSecret, EncodedSecret } from "./brand.js";
import { SECRET_LENGTH } from "./constants.js";

/**
 * base64url (RFC 4648 §5, unpadded) — URL-safe so the encoded secret can live
 * in a URL fragment without percent-encoding surprises.
 */
export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const base64 =
    typeof btoa === "function" ? btoa(bin) : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(encoded: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded)) {
    throw new Error("invalid base64url input");
  }
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  if (typeof atob === "function") {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, "base64"));
}

export function encodeSecret(secret: ClaimSecret): EncodedSecret {
  if (secret.length !== SECRET_LENGTH) {
    throw new Error(`secret must be exactly ${SECRET_LENGTH} bytes`);
  }
  return toBase64Url(secret) as EncodedSecret;
}

export function decodeSecret(encoded: string): ClaimSecret {
  const bytes = fromBase64Url(encoded);
  if (bytes.length !== SECRET_LENGTH) {
    throw new Error("encoded secret has wrong length");
  }
  return bytes as ClaimSecret;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error("invalid hex input");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
