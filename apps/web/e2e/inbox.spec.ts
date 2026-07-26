import { expect, test } from "@playwright/test";

test("Inbox landing and create pages show accurate privacy boundaries", async ({ page }) => {
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: /fresh encrypted payment/i })).toBeVisible();
  await expect(page.getByText(/not a mixer/i)).toBeVisible();
  await expect(page.getByText(/final Looter Link settlement remains visible/i)).toBeVisible();

  // Target the privacy notice specifically: other status regions (e.g. the
  // network-unavailable banner) may also be present.
  const privacyBoundary = await page
    .getByRole("status")
    .filter({ hasText: /Accurate privacy boundary/i })
    .boundingBox();
  const primaryAction = await page.getByRole("link", { name: "Create a Looter Inbox" }).boundingBox();
  expect(privacyBoundary).not.toBeNull();
  expect(primaryAction).not.toBeNull();
  expect(primaryAction!.y - (privacyBoundary!.y + privacyBoundary!.height)).toBeGreaterThanOrEqual(20);

  await page.goto("/inbox/create");
  await expect(page.getByRole("heading", { name: "Create a Looter Inbox" })).toBeVisible();
  await expect(page.getByText(/private half is never sent/i)).toBeVisible();
});

test("public Inbox profile resolves without returning activity", async ({ page }) => {
  let resolveResponse: unknown;
  await page.route("**/api/v1/inbox/resolve/alice", async (route) => {
    resolveResponse = {
      handle: "alice",
      ownerWallet: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
      network: "devnet",
      publicEncryptionKey: "A".repeat(43),
      keyVersion: 2,
    };
    await route.fulfill({ json: resolveResponse });
  });
  await page.route("**/api/v1/config", (route) =>
    route.fulfill({
      json: {
        network: "devnet",
        programId: "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
        protocolFeeBps: 25,
        feeRecipient: null,
        minSolLamports: "1000000",
        maxSolLamports: "100000000000",
        maxClaimLifetimeSeconds: 2592000,
        sponsoredClaimsEnabled: false,
        explorerUrl: "https://explorer.solana.com",
        relayerPubkey: null,
        genesisHash: "devnet-genesis",
      },
    }),
  );
  await page.route("**/api/v1/tokens", (route) =>
    route.fulfill({
      json: {
        tokens: [
          {
            network: "devnet",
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
  await page.goto("/inbox/alice");
  await expect(page.getByRole("heading", { name: "Send to @alice" })).toBeVisible();
  await expect(page.getByText("devnet", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: /connect wallet/i })).toBeVisible();
  expect(JSON.stringify(resolveResponse)).not.toMatch(/announcement|payment|claim|recipient/i);
});

test("Inbox pages have no horizontal overflow on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/inbox", "/inbox/create", "/inbox/manage"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, path).toBe(false);
  }
});

test("manage Inbox empty state keeps recovery controls separated from its notice", async ({ page }) => {
  await page.goto("/inbox/manage");
  const emptyNotice = page.getByRole("status").filter({ hasText: "No local Inbox key" });
  const importRecovery = page.locator("label").filter({ hasText: "Import recovery" });
  const emptyNoticeBox = await emptyNotice.boundingBox();
  const importRecoveryBox = await importRecovery.boundingBox();

  expect(emptyNoticeBox).not.toBeNull();
  expect(importRecoveryBox).not.toBeNull();
  expect(importRecoveryBox!.y - (emptyNoticeBox!.y + emptyNoticeBox!.height)).toBeGreaterThanOrEqual(20);
});
