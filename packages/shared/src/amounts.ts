/**
 * Decimal-string ↔ raw amount conversion without floating point.
 * "1.5" with 9 decimals → 1_500_000_000n; refuses excess precision.
 */
export function uiToRaw(ui: string, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError("decimals out of range");
  }
  const trimmed = ui.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error("amount must be a positive decimal number");
  }
  const [whole = "0", frac = ""] = trimmed.split(".");
  if (frac.length > decimals) {
    throw new Error(`amount has more than ${decimals} decimal places`);
  }
  const raw = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  if (raw > 0xffffffffffffffffn) throw new RangeError("amount overflows u64");
  return raw;
}

export function rawToUi(raw: bigint, decimals: number): string {
  if (raw < 0n) throw new RangeError("raw amount must be non-negative");
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = (raw % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac.length > 0 ? `${whole}.${frac}` : whole.toString();
}
