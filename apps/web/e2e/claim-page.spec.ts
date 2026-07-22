import { expect, test, type Page } from "@playwright/test";

/**
 * Claim-page e2e. The API is mocked at the network layer so these specs run
 * without a validator or database — the on-chain path is covered by the
 * Anchor test suite. The crucial assertion here is browser behavior:
 * the URL fragment (claim secret) must never appear in ANY outgoing request.
 */

const CLAIM_ID = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";
// A syntactically valid 32-byte base64url secret (not a real claim).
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
  await page.route("**/api/v1/claims/**", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.route("**/api/v1/config", (route) =>
    route.fulfill({
      json: {
        network: "localnet",
        programId: CLAIM_ID,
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
}

test("the secret fragment is never sent to any server", async ({ page }) => {
  await mockApi(page, claimFixture());
  const requests: string[] = [];
  page.on("request", (req) => {
    requests.push(req.url() + " " + (req.postData() ?? ""));
  });

  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("1.5 SOL")).toBeVisible();

  // The fragment must be stripped from the visible URL/history…
  await expect
    .poll(() => page.evaluate(() => window.location.hash))
    .toBe("");
  expect(page.url()).not.toContain(SECRET);

  // …and must not appear in any request URL, body, or referrer.
  for (const entry of requests) {
    expect(entry).not.toContain(SECRET);
  }
});

test("missing fragment shows the incomplete-link message", async ({ page }) => {
  await mockApi(page, claimFixture());
  await page.goto(`/claim/${CLAIM_ID}`);
  await expect(page.getByText(/This claim link is incomplete/)).toBeVisible();
});

test("already-claimed state", async ({ page }) => {
  await mockApi(page, claimFixture({ status: "claimed" }));
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("This Ghost Link has already been claimed.")).toBeVisible();
});

test("expired state", async ({ page }) => {
  await mockApi(page, claimFixture({ expiresAt: Math.floor(Date.now() / 1000) - 60 }));
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(
    page.getByText("This Ghost Link has expired and can now be refunded by its creator."),
  ).toBeVisible();
});

test("mobile layout renders the claim summary", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "mobile project only");
  await mockApi(page, claimFixture());
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await expect(page.getByText("1.5 SOL")).toBeVisible();
  await expect(page.getByRole("button", { name: /connect a wallet/i })).toBeVisible();
});
