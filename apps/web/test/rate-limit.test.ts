import { describe, expect, it } from "vitest";
import { clientIp, mustUseDistributedRateLimit } from "../src/lib/rate-limit";

describe("rate-limit deployment safety", () => {
  it("requires distributed rate limiting on mainnet", () => {
    expect(mustUseDistributedRateLimit("mainnet-beta")).toBe(true);
    expect(mustUseDistributedRateLimit("devnet")).toBe(false);
  });

  it("reads only the explicitly configured proxy header", () => {
    const request = new Request("https://looter.lol", {
      headers: {
        "x-forwarded-for": "203.0.113.10, 10.0.0.4",
        "cf-connecting-ip": "198.51.100.20",
      },
    });
    expect(clientIp(request, "x-forwarded-for")).toBe("203.0.113.10");
    expect(clientIp(request, "cf-connecting-ip")).toBe("198.51.100.20");
    expect(clientIp(request, "x-real-ip")).toBe("unknown");
  });

  it("rejects malformed or oversized proxy values", () => {
    expect(
      clientIp(
        new Request("https://looter.lol", { headers: { "x-real-ip": "x".repeat(129) } }),
        "x-real-ip",
      ),
    ).toBe("unknown");
  });
});
