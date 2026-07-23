"use strict";

const assert = require("node:assert/strict");
const { toBigIntBE, toBigIntLE, toBufferBE, toBufferLE } = require("./index.js");

for (const width of [0, 1, 8, 16, 32]) {
  const samples = width === 0 ? [0n] : [0n, 1n, (1n << BigInt(width * 8)) - 1n];
  for (const value of samples) {
    assert.equal(toBigIntBE(toBufferBE(value, width)), value);
    assert.equal(toBigIntLE(toBufferLE(value, width)), value);
  }
}

assert.throws(() => toBigIntLE("not bytes"), TypeError);
assert.throws(() => toBufferBE(-1n, 8), TypeError);
assert.throws(() => toBufferBE(256n, 1), RangeError);
assert.throws(() => toBufferBE(0n, 4097), RangeError);

console.log("safe bigint-buffer compatibility tests passed");
