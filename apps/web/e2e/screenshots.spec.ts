import { test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

/**
 * Screenshot capture for visual review. Run only in the "desktop" project:
 *   pnpm exec playwright test e2e/screenshots.spec.ts --project=desktop
 * Outputs to apps/web/screenshots/.
 */
const OUT = "screenshots";
const PROGRAM_ID = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";
const CLAIM_ID = "2wVoKNWQgrYx7P5XRBDFaNv2coSRZgiJCqkEvbJKjuTV";
const SECRET = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

const DESKTOP = { width: 1440, height: 1000 };
const MOBILE = { width: 390, height: 844 };

function configJson() {
  return {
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
  };
}

async function mock(page: Page, claimOverrides: Record<string, unknown> = {}) {
  await page.route("**/api/v1/config", (r) => r.fulfill({ json: configJson() }));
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
  await page.route("**/api/v1/claims/**", (r) =>
    r.fulfill({
      json: {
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
        ...claimOverrides,
      },
    }),
  );
}

test("capture screenshots", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop project only");
  mkdirSync(OUT, { recursive: true });
  const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });

  await mock(page);

  // Home — desktop + mobile
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await shot("home-desktop");
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await shot("home-mobile");

  // Create — desktop + mobile (configure step, wallet-less)
  await page.setViewportSize(DESKTOP);
  await page.goto("/create");
  await page.waitForLoadState("networkidle");
  await shot("create-desktop");
  await page.setViewportSize(MOBILE);
  await page.goto("/create");
  await page.waitForLoadState("networkidle");
  await shot("create-mobile");

  // Valid claim
  await page.setViewportSize(DESKTOP);
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  await shot("claim-valid");

  // Expired claim
  await mock(page, { expiresAt: Math.floor(Date.now() / 1000) - 60 });
  await page.goto(`/claim/${CLAIM_ID}#${SECRET}`);
  await page.waitForLoadState("networkidle");
  await shot("claim-expired");

  // Docs + security
  await page.goto("/docs");
  await page.waitForLoadState("networkidle");
  await shot("docs-desktop");
  await page.goto("/security");
  await page.waitForLoadState("networkidle");
  await shot("security-desktop");

  // Design preview gallery (creation success, dashboard, refund dialog states)
  await page.goto("/design-preview");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  await shot("design-preview-gallery");
});
