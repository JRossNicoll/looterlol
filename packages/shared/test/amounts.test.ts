import { describe, expect, it } from "vitest";
import { protocolFee, rawToUi, totalWithFee, uiToRaw } from "../src/index.js";

describe("uiToRaw / rawToUi", () => {
  it("converts SOL amounts (9 decimals)", () => {
    expect(uiToRaw("1", 9)).toBe(1_000_000_000n);
    expect(uiToRaw("0.000000001", 9)).toBe(1n);
    expect(uiToRaw("1.5", 9)).toBe(1_500_000_000n);
  });

  it("converts USDC amounts (6 decimals)", () => {
    expect(uiToRaw("12.34", 6)).toBe(12_340_000n);
    expect(rawToUi(12_340_000n, 6)).toBe("12.34");
  });

  it("round-trips", () => {
    for (const [ui, dec] of [["0.1", 9], ["123456.789", 6], ["1", 0]] as const) {
      expect(rawToUi(uiToRaw(ui, dec), dec)).toBe(ui);
    }
  });

  it("rejects excess precision, negatives, and junk", () => {
    expect(() => uiToRaw("1.1234567", 6)).toThrow();
    expect(() => uiToRaw("-1", 9)).toThrow();
    expect(() => uiToRaw("1e9", 9)).toThrow();
    expect(() => uiToRaw("abc", 9)).toThrow();
  });

  it("rejects u64 overflow", () => {
    expect(() => uiToRaw("18446744073709551616", 0)).toThrow();
    expect(uiToRaw("18446744073709551615", 0)).toBe(0xffffffffffffffffn);
  });
});

describe("protocolFee", () => {
  it("computes 25 bps with floor division", () => {
    expect(protocolFee(1_000_000_000n, 25)).toBe(2_500_000n);
    expect(protocolFee(399n, 25)).toBe(0n); // floors to zero on dust
  });

  it("caps bps and rejects bad input", () => {
    expect(() => protocolFee(1n, 501)).toThrow();
    expect(() => protocolFee(1n, -1)).toThrow();
    expect(() => protocolFee(-1n, 25)).toThrow();
  });

  it("totalWithFee guards u64 overflow", () => {
    expect(totalWithFee(1_000_000_000n, 25)).toBe(1_002_500_000n);
    expect(() => totalWithFee(0xffffffffffffffffn, 25)).toThrow();
  });
});
