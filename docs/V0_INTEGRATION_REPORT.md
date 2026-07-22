# v0 design integration — final report

Integrated the `ghost-links-v0-design` (Tornado-inspired) frontend into the
working Ghost Links application. Behavior, security, and on-chain logic are
unchanged; only the presentation layer was replaced.

Restore point: git tag `pre-v0-integration` (commit `a7845c6`).

## 1. Integration summary

The v0 project turned out to be a set of ~30 purely presentational,
prop-driven components plus demo hosts. I adopted its design tokens
wholesale, ported the components into `apps/web/src/components/ghost-links/`,
and rebuilt each production page to render those components driven by the
existing real logic (wallet-adapter, `@ghost-links/sdk`, the v1 API, the
recovery vault, chain verification). The v0 demo hosts and fabricated data
were relocated to a single `/design-preview` route (noindex). No frozen area
(program, shared, SDK, IDL, message format, DB schema, indexer, relayer) was
modified.

## 2. Files changed

Added (ported components): `apps/web/src/components/ghost-links/*` (30
components incl. `ui/button.tsx`), plus `real-wallet-control.tsx` (new, wires
`useWallet`).
Added (libs): `src/lib/utils.ts` (cn), `src/lib/ghost-links/{types,formatting,
app-config,tx-errors,demo-data}.ts`.
Rewrote (real pages): `src/app/layout.tsx`, `app/page.tsx`, `app/create/page.tsx`,
`app/claim/[claimId]/page.tsx`, `app/dashboard/page.tsx`, `app/docs/page.tsx`,
`app/security/page.tsx`, `app/globals.css`.
Added (preview): `src/app/design-preview/{page,preview-gallery}.tsx`.
Removed: old `src/components/{header,footer}.tsx`.
Tests: rewrote `e2e/{claim-page,pages}.spec.ts`, added `e2e/screenshots.spec.ts`.
Deps added (UI only): `lucide-react`, `qrcode.react`, `clsx`, `tailwind-merge`,
`tw-animate-css`. Dropped `@vercel/analytics` (never added).

## 3. v0 components reused

All of: AppHeader, AppFooter, WalletControl, NetworkBadge, GhostLinksLogo,
TokenSelector, AmountInput, ExpirySelector, PrivateNoteField, StepIndicator,
TransactionSummary, TransactionProgress, PrimaryActionButton,
CreateSuccessPanel, ClaimLinkDisplay, QRCodePanel, ClaimPanel, DashboardView,
ClaimCard, ConfirmDialog, StatusBadge, InlineAlert, EmptyState,
AddressDisplay, CopyButton, PageContainer/PageHeader, DocsLayout, CodeBlock,
TechnicalDetails. Two components were extended with optional props (no
breaking change): `CreateSuccessPanel` (`qrDownloadHref` for the PNG claim
card) and `ClaimPanel` (`claimErrorMessage` for distinct normalized errors).
The unused `components/ui/button.tsx` (base-ui + cva) was **not** wired, so
`@base-ui/react` and `class-variance-authority` were not added.

## 4. Existing handlers connected

- **Wallet**: `useWallet` + `useWalletModal`; real SOL balance in the header;
  network + program address from `NEXT_PUBLIC_` env.
- **Create**: `api.config`/`api.tokens`, real per-token balances,
  **bigint-only** amount validation (`uiToRaw` + bigint compare — no
  floating-point money math), real quote (`protocolFee` + rent + network),
  `GhostLinksClient.createSol/SplClaim` (local bearer-key generation + signing),
  `wallet.sendTransaction`, confirmation, on-chain account verification,
  `api.register`, `vaultStore`, real claim URL + QR + `vaultExport`.
- **Claim**: fragment read once → `history.replaceState` strips it → local
  seed→PDA validation → recipient-bound `buildClaimMessage`/`signClaimMessage`
  → `buildClaimSolTransaction`/`claimSplInstruction` → confirm → `api.confirm`.
- **Dashboard**: `api.walletClaims`, status mapping, refund tx
  (`decodeGhostClaim` → `refundSol/SplInstruction`), `vaultGet` (copy link),
  `vaultExport`/`vaultImport` (recovery), explorer links.
- **Errors**: `normalizeTxError` maps rejected-signature / blockhash-expired /
  RPC-unavailable / simulation-failure / insufficient-balance / generic into
  distinct states and messages.

## 5. Demo logic removed

All fabricated data (`demo-data.ts`: balances, claims, signatures, program
address, private notes) is imported **only** by `/design-preview`
(`grep` confirms zero production imports). The v0 demo hosts' simulated
`setTimeout` transaction timelines and "simulate failure" toggles exist only
in the preview gallery. No production page fabricates balances, amounts,
signatures, status, program address, or protocol statistics — the footer's
placeholder "Protocol status: Operational" line and hardcoded program address
were removed and replaced with real env-derived values.

## 6. Test results

| Check | Result |
|---|---|
| `pnpm build:packages` | pass |
| repo unit — `@ghost-links/shared` | 20 passed |
| repo unit — `@ghost-links/sdk` | 21 passed |
| `@ghost-links/web` typecheck | 0 errors |
| `@ghost-links/web` lint | 0 errors/warnings |
| `@ghost-links/web` unit (Vitest) | 12 passed (+7 DB tests skipped without DATABASE_URL) |
| `@ghost-links/web` build | pass — 15 routes incl. `/design-preview` |
| Playwright e2e (desktop + mobile) | 25 passed, 1 skipped |

Playwright covers: home copy + no-anonymity-claims, security headers +
no-store claim pages, no horizontal overflow at 390/768/1024/1440, create
requires wallet, dashboard connect prompt, docs/security render, valid claim,
missing fragment, already-claimed, expired, refunded, mobile layout, and
**the bearer seed never appears in any outgoing request**. The unchanged
secret-hygiene unit test (seed never reaches the API) still passes.

## 7. Screenshot paths

`apps/web/screenshots/`: `home-desktop.png`, `home-mobile.png`,
`create-desktop.png`, `create-mobile.png`, `claim-valid.png`,
`claim-expired.png`, `docs-desktop.png`, `security-desktop.png`,
`design-preview-gallery.png` (creation success, valid/expired/successful
claim, dashboard populated + empty, refund dialog). Regenerate with
`pnpm --filter @ghost-links/web exec playwright test e2e/screenshots.spec.ts --project=desktop`.

Visual review: no horizontal overflow, no clipped addresses (all truncated
with `title` tooltips + `select-all`), mobile dialogs fit the viewport, focus
outlines preserved (`:focus-visible`), forms keyboard-accessible, status
changes use `aria-live`, and reduced-motion is respected via the globals.css
media query.

## 8. Remaining visual issues

None blocking. Minor notes: the header does not surface a distinct
"wrong-network" state (Solana wallet-adapter does not reliably expose the
wallet's cluster), so the wallet control shows connected/connecting/
disconnected only; the `wrong-network` and `unsupported` visual variants exist
in the component but are currently unused in production.

## 9. Manual Phantom / Backpack tests still required

Automated tests mock the API and cannot drive real browser wallet extensions.
Before calling the frontend production-ready, manually verify against the
devnet program (`FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc`,
`NEXT_PUBLIC_SOLANA_NETWORK=devnet`) with **Phantom** and **Backpack**:
connect/disconnect + balance, create (SOL and an allowlisted SPL) through
sign + confirm + success, claim into both a connected wallet and a pasted
address, refund an expired link from the dashboard, recovery export/import,
and user-rejected-signature handling. This manual pass has **not** been
performed. The frontend is **not** production-ready until it is.
