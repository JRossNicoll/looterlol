import { BPS_DENOMINATOR, MAX_PROTOCOL_FEE_BPS } from "./constants.js";

/**
 * Protocol fee in basis points, computed with bigint arithmetic (floor
 * division, matching the Rust program's checked u128 math exactly).
 * Fee model: sender pays `amount + fee`; recipient receives `amount`.
 */
export function protocolFee(amount: bigint, feeBps: number): bigint {
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > MAX_PROTOCOL_FEE_BPS) {
    throw new RangeError(`feeBps must be an integer in [0, ${MAX_PROTOCOL_FEE_BPS}]`);
  }
  if (amount < 0n) throw new RangeError("amount must be non-negative");
  return (amount * BigInt(feeBps)) / BPS_DENOMINATOR;
}

/** Total the sender pays into the create transaction (excl. network fee). */
export function totalWithFee(amount: bigint, feeBps: number): bigint {
  const total = amount + protocolFee(amount, feeBps);
  if (total > 0xffffffffffffffffn) throw new RangeError("amount overflows u64");
  return total;
}
