import { expect, test } from "@playwright/test";

/**
 * Security-header / CSP smoke tests. These assert the response contract the
 * middleware and next.config.ts promise, so a regression that (for example)
 * reintroduces `unsafe-inline` scripts or drops the per-request nonce fails
 * the suite rather than silently shipping.
 */
test("CSP is present, nonce-based, and free of unsafe-inline scripts", async ({ page }) => {
  const response = await page.goto("/");
  const csp = response?.headers()["content-security-policy"] ?? "";
  expect(csp, "CSP header present").not.toBe("");
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("base-uri 'self'");
  // script-src must be nonce + strict-dynamic, never 'unsafe-inline'.
  const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
  expect(scriptSrc).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
  expect(scriptSrc).toContain("'strict-dynamic'");
  expect(scriptSrc).not.toContain("'unsafe-inline'");
});

test("the CSP nonce is per-request (two loads get different nonces)", async ({ page }) => {
  const nonceOf = async () => {
    const res = await page.goto("/?cache-bust=" + Math.random());
    const csp = res?.headers()["content-security-policy"] ?? "";
    return /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1] ?? "";
  };
  const first = await nonceOf();
  const second = await nonceOf();
  expect(first).not.toBe("");
  expect(second).not.toBe("");
  expect(first, "nonce must not be reused across requests").not.toBe(second);
});

test("baseline security headers are applied", async ({ page }) => {
  const response = await page.goto("/");
  const h = response?.headers() ?? {};
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["cross-origin-opener-signature"]).toBeUndefined(); // sanity: no typo'd header
  expect(h["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
  expect(h["cross-origin-resource-policy"]).toBe("same-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  // The app must not advertise its framework.
  expect(h["x-powered-by"]).toBeUndefined();
});

test("claim pages are never cached", async ({ page }) => {
  const res = await page.goto("/claim/3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");
  expect(res?.headers()["cache-control"]).toContain("no-store");
});
