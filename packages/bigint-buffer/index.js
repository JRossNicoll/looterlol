"use strict";

// The abandoned bigint-buffer package routes conversions through a native
// addon that is vulnerable to an out-of-bounds write (CVE-2025-3194). Looter
// needs only the four public conversion functions used by Solana's fixed-size
// buffer layouts, so this compatibility module deliberately has no native
// code or install scripts.

const MAX_WIDTH = 4096;

function bytes(value) {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError("expected a Buffer or Uint8Array");
  }
  return Buffer.from(value);
}

function checkedWidth(width) {
  if (!Number.isSafeInteger(width) || width < 0 || width > MAX_WIDTH) {
    throw new RangeError(`width must be an integer between 0 and ${MAX_WIDTH}`);
  }
  return width;
}

function checkedBigInt(value, width) {
  if (typeof value !== "bigint" || value < 0n) {
    throw new TypeError("expected a non-negative BigInt");
  }
  const limit = 1n << BigInt(width * 8);
  if (width === 0 ? value !== 0n : value >= limit) {
    throw new RangeError("BigInt does not fit in the requested width");
  }
  return value;
}

function toBigIntBE(value) {
  const hex = bytes(value).toString("hex");
  return hex.length === 0 ? 0n : BigInt(`0x${hex}`);
}

function toBigIntLE(value) {
  const copy = bytes(value);
  copy.reverse();
  return toBigIntBE(copy);
}

function toBufferBE(value, requestedWidth) {
  const width = checkedWidth(requestedWidth);
  const number = checkedBigInt(value, width);
  if (width === 0) return Buffer.alloc(0);
  return Buffer.from(number.toString(16).padStart(width * 2, "0"), "hex");
}

function toBufferLE(value, requestedWidth) {
  const result = toBufferBE(value, requestedWidth);
  result.reverse();
  return result;
}

exports.toBigIntBE = toBigIntBE;
exports.toBigIntLE = toBigIntLE;
exports.toBufferBE = toBufferBE;
exports.toBufferLE = toBufferLE;
