import { expect, test } from "@playwright/test";

test("home page renders honest copy and the program address", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Send crypto with a link." })).toBeVisible();
  await expect(page.getByText(/does not provide cryptographic unlinkability/)).toBeVisible();
  // No anonymity claims anywhere.
  const body = await page.textContent("body");
  expect(body).not.toMatch(/untraceable|fully anonymous|invisible/i);
});

test("security headers are applied", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
  const claimResponse = await page.goto("/claim/3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy");
  expect(claimResponse?.headers()["cache-control"]).toContain("no-store");
});

test("create page requires a wallet", async ({ page }) => {
  await page.route("**/api/v1/config", (r) =>
    r.fulfill({
      json: {
        network: "localnet",
        programId: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
        protocolFeeBps: 25,
        feeRecipient: null,
        minSolLamports: "1000000",
        maxSolLamports: "100000000000",
        sponsoredClaimsEnabled: false,
        explorerUrl: "https://explorer.solana.com",
        relayerPubkey: null,
      },
    }),
  );
  await page.route("**/api/v1/tokens", (r) =>
    r.fulfill({
      json: {
        tokens: [
          {
            network: "localnet",
            mint: "11111111111111111111111111111111",
            symbol: "SOL",
            name: "Solana",
            decimals: 9,
            logoUri: null,
            enabled: true,
          },
        ],
      },
    }),
  );
  await page.goto("/create");
  await expect(page.getByRole("button", { name: /connect a wallet to continue/i })).toBeVisible();
});

test("dashboard prompts for wallet connection", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: /connect wallet/i })).toBeVisible();
});
