import { expect, test, type Page } from "@playwright/test";

const PROGRAM_ID = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";

async function mockConfigAndTokens(page: Page) {
  await page.route("**/api/v1/config", (r) =>
    r.fulfill({
      json: {
        network: "localnet",
        programId: PROGRAM_ID,
        protocolFeeBps: 25,
        feeRecipient: null,
        minSolLamports: "1000000",
        maxSolLamports: "100000000000",
        maxClaimLifetimeSeconds: 2_592_000,
        sponsoredClaimsEnabled: false,
        explorerUrl: "https://explorer.solana.com",
        relayerPubkey: null,
        rpcHealthy: true,
        availability: "ok",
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
            tokenProgram: "11111111111111111111111111111111",
          },
        ],
      },
    }),
  );
}

test("home page renders honest copy and makes no anonymity or audit claims", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Send crypto with a link." })).toBeVisible();
  await expect(page.getByText(/not an anonymity mixer/i).first()).toBeVisible();
  const body = (await page.textContent("body")) ?? "";
  // No anonymity claims.
  expect(body).not.toMatch(/untraceable|fully anonymous|invisible|unlinkable/i);
  // No claim that the program is audited or production/mainnet ready.
  expect(body).not.toMatch(
    /audited-scope|audit-approved|is audited|been audited|fully audited|production-ready|mainnet-ready/i,
  );
  // The honest "Unaudited software" disclosure IS present (footer).
  expect(body).toMatch(/unaudited/i);
});

test("DEVNET BETA banner is hidden on localnet builds (shown only on devnet)", async ({ page }) => {
  await mockConfigAndTokens(page);
  await page.goto("/create");
  await expect(page.getByRole("heading", { name: "Create a Looter Link" })).toBeVisible();
  // The test server builds with the localnet default, so the public devnet
  // banner must not appear in local/automated runs.
  await expect(page.getByText(/DEVNET BETA/i)).toHaveCount(0);
});

test("security headers are applied and claim pages are no-store", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
  const claimResponse = await page.goto(`/claim/${PROGRAM_ID}`);
  expect(claimResponse?.headers()["cache-control"]).toContain("no-store");
});

test("no page-body horizontal overflow at desktop and mobile widths", async ({ page }) => {
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(noOverflow, `overflow at ${width}px`).toBe(true);
  }
});

test("create page shows the configure form and requires a wallet", async ({ page }) => {
  await mockConfigAndTokens(page);
  await page.goto("/create");
  await expect(page.getByRole("heading", { name: "Create a Looter Link" })).toBeVisible();
  await expect(page.getByText(/Wallet not connected/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /connect wallet/i }).first()).toBeVisible();
});

test("dashboard prompts for wallet connection", async ({ page }) => {
  await mockConfigAndTokens(page);
  await page.goto("/dashboard");
  await expect(page.getByText(/Connect a wallet to see your links/i)).toBeVisible();
});

test("docs and security pages render", async ({ page }) => {
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "Documentation" })).toBeVisible();
  await page.goto("/security");
  await expect(page.getByRole("heading", { name: "Security", exact: true })).toBeVisible();
  await expect(page.getByText(/does not provide cryptographic unlinkability/i)).toBeVisible();
});

test("home quick-start carries its values into the create page", async ({ page }) => {
  await mockConfigAndTokens(page);
  await page.goto("/");

  // The hero card is a real form, not an illustration.
  const amount = page.getByLabel(/Amount in/i);
  await amount.fill("1.25");
  await page.getByLabel("Expires").selectOption("7d");

  // "Recipient receives" mirrors the entered amount (fee is charged on top).
  await expect(page.getByText("1.25 SOL")).toBeVisible();

  await page.getByRole("button", { name: /Review transfer/i }).click();

  await page.waitForURL(/\/create\?/);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/create");
  expect(url.searchParams.get("amount")).toBe("1.25");
  expect(url.searchParams.get("expiry")).toBe("7d");
  expect(url.searchParams.get("asset")).toBe("SOL");

  // …and the create page opens pre-filled with exactly those values.
  await expect(page.getByRole("heading", { name: "Create a Looter Link" })).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("1.25");
  await expect(page.getByRole("radio", { name: "7 days" })).toHaveAttribute("aria-checked", "true");
});

test("create page ignores a malformed prefill instead of trusting it", async ({ page }) => {
  await mockConfigAndTokens(page);
  await page.goto("/create?asset=not-a-mint&amount=abc&expiry=999y");
  await expect(page.getByRole("heading", { name: "Create a Looter Link" })).toBeVisible();
  // Falls back to safe defaults: empty amount, 24h expiry, SOL.
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("");
  await expect(page.getByRole("radio", { name: "24 hours" })).toHaveAttribute("aria-checked", "true");
});
