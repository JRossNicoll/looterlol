import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { parseNativeAmount, paymentRequestUrl, parseNativeRecipient } from "./native-payment";
describe("native payments", () => {
  it("preserves exact base units", () => {
    expect(parseNativeAmount("0.000000001", "SOL")).toBe(1n);
    expect(parseNativeAmount("1.234567", "USDC")).toBe(1234567n);
    for (const invalid of ["0", "-1", "1e3", "1.0000001", "18446744073710"]) expect(() => parseNativeAmount(invalid, "USDC")).toThrow();
  });
  it("creates an unfunded payment request with no secret", () => {
    const recipient = Keypair.generate().publicKey.toBase58();
    const url = new URL(paymentRequestUrl("https://looter.lol", recipient, "0.1", "SOL"));
    expect(url.pathname).toBe("/native");
    expect(url.searchParams.get("recipient")).toBe(recipient);
    expect(url.searchParams.get("amount")).toBe("0.1");
    expect(url.hash).toBe("");
    expect(parseNativeRecipient(recipient).toBase58()).toBe(recipient);
    expect(() => parseNativeRecipient("not an address")).toThrow();
  });
});
