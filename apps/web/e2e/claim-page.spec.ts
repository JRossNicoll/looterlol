import { expect, test, type Page } from "@playwright/test";

/**
 * Claim-page e2e. The API is mocked at the network layer so these specs run
 * without a validator or database — the on-chain path is covered by the
 * Anchor test suite. The crucial assertion here is browser behavior: the URL
 * fragment (the bearer seed) must never appear in ANY outgoing request.
 *
 * PROGRAM_ID + SECRET + CLAIM_ID are a real matching triple taken from the
 * committed cross-language vectors (the "ascending" bearer seed), so the
 * page's local seed→PDA validation resolves to "valid".
 */
const PROGRAM_ID = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";
const CLAIM_ID = "2wVoKNWQgrYx7P5XRBDFaNv2coSRZgiJCqkEvbJKjuTV";
const SECRET = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

function claimFixture(overrides: Record<string, unknown> = {}) {
  return {
    publicId: CLAIM_ID,
    network: "localnet",
    status: "created",
    assetMint: "11111111111111111111111111111111",
    isNativeSol: true,
    amountRaw: "1500000000",
    tokenDecimals: 9,
    tokenSymbol: "SOL",
    createdAt: 1_750_000_000,
    expiresAt: Math.floor(Date.now() / 1000) + 86_400,
    creator: "6yKHERk8rsbmJxvMpPuwPs1ct3hRiP7xaJF2tpnGzWs1",
    claimSignature: null,
    refundSignature: null,
    ...overrides,
  };
}

async function mockApi(page: Page, fixture: Record<string, unknown>) {
  await page.route("**/api/v1/claims/**", (route) => route.fulfill({ json: fixture }));
  await page.route("**/api/v1/config", (route) =>
    route.fulfill({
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
}

test("the bearer seed is never sent to any server", async ({ page }) => {
  await mockApi(page, claimFixture());
  const requests: string[] = [];
  page.on("request", (req) => {
    requests.push(req.url() + " " + (req.postData() ?? ""));
  });

  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("1.5", { exact: false }).first()).toBeVisible();

  // The fragment must be stripped from the visible URL/history…
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  expect(page.url()).not.toContain(SECRET);

  // …and must not appear in any request URL, body, or referrer.
  for (const entry of requests) {
    expect(entry).not.toContain(SECRET);
  }
});

test("valid claim shows the amount and a claim action", async ({ page }) => {
  await mockApi(page, claimFixture());
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("You received a Looter Link")).toBeVisible();
  await expect(page.getByText("1.5", { exact: false }).first()).toBeVisible();
});

test("missing fragment shows the incomplete-link message", async ({ page }) => {
  await mockApi(page, claimFixture());
  await page.goto(`/claim/${CLAIM_ID}`);
  await expect(page.getByText(/Private link portion missing/i)).toBeVisible();
});

test("already-claimed state", async ({ page }) => {
  await mockApi(page, claimFixture({ status: "claimed" }));
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText(/Already claimed/i)).toBeVisible();
});

test("expired state", async ({ page }) => {
  await mockApi(page, claimFixture({ expiresAt: Math.floor(Date.now() / 1000) - 60 }));
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText(/This link has expired/i)).toBeVisible();
});

test("refunded state", async ({ page }) => {
  await mockApi(page, claimFixture({ status: "refunded" }));
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText(/Funds were refunded/i)).toBeVisible();
});

test("mobile layout renders the claim summary", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "mobile project only");
  await mockApi(page, claimFixture());
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("1.5", { exact: false }).first()).toBeVisible();
  // No horizontal overflow on mobile.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(overflow).toBe(true);
});
