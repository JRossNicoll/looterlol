# v0 design integration plan

Integrating the `ghost-links-v0-design` frontend (Tornado-inspired visual
design) into the working Ghost Links application.

**Restore point:** git tag `pre-v0-integration` (commit `a7845c6`) — the
original working frontend, all suites green.

## Governing rule

- Working repo = source of truth for **behavior** (wallet, SDK, signing, API,
  chain verification, secret hygiene).
- v0 project = source of truth for **appearance** (layout, components,
  tokens, states).
- v0 demo logic/data is preview-only; production routes use real data.

## Frozen (untouched)

`programs/ghost_links`, `packages/shared`, `packages/sdk`, the Anchor IDL, the
claim authorization message format, the DB schema, the indexer, and the
relayer security behavior. No changes to Ed25519 bearer authorization,
URL-fragment handling, recipient-bound signatures, expiry/refund rules,
recovery-vault encryption, chain verification, or secret hygiene.

## What the v0 project provides

- **Design tokens** (`app/globals.css`): dark green/mint theme with semantic
  tokens (background/surface/surface-raised/border/foreground/text-secondary/
  text-muted/accent/success/warning/danger/info). Adopted wholesale.
- **~30 prop-driven components** under `components/ghost-links/` — every one
  takes typed props + callbacks, no embedded logic. Ideal for wiring.
- **Demo hosts** (`*-flow.tsx`) with fabricated data + simulated timelines —
  these are the preview layer, relocated to `/design-preview`.
- Its own `lib/ghost-links/types.ts` + `formatting.ts` (display-only, no
  float math) and `demo-data.ts` (clearly isolated, "never import in prod").

Notably the v0 `components/ui/button.tsx` (base-ui + cva) is unused by any
ghost-links component, so `@base-ui/react` and `class-variance-authority` are
**not** added.

## New dependencies (UI only — no wallet/state/styling framework added)

`lucide-react` (icons), `qrcode.react` (inline SVG QR), `clsx` +
`tailwind-merge` (the `cn` class helper), `tw-animate-css` (dialog animation
classes; reduced-motion already respected). `qrcode` is kept for the
downloadable PNG claim card.

## Component → real-logic mapping

| v0 component | Real wiring |
|---|---|
| `AppHeader` / `WalletControl` / `NetworkBadge` | `useWallet` + `useWalletModal`; real SOL balance; network from `NEXT_PUBLIC_SOLANA_NETWORK` (`mainnet-beta`→`mainnet` badge) |
| `TokenSelector` | `GET /api/v1/tokens` → `TokenOption`, real balances (getBalance / getAccount) formatted via `rawToUi` |
| `AmountInput` | display string; validation via `uiToRaw` + **bigint** compare vs balance/min/max — never `parseFloat` for money |
| `ExpirySelector` | maps to `EXPIRATION_OPTIONS` (1h/24h/7d/30d — no "never") |
| `PrivateNoteField` | memo, kept local (vault only) |
| `TransactionSummary` | real `protocolFee` (bigint), rent, network-fee estimate, total via string math |
| `TransactionProgress` / `PrimaryActionButton` | mapped from real tx lifecycle + normalized errors |
| `CreateSuccessPanel` | real claim URL, signature, QR of claim URL, `vaultExport` |
| `ClaimPanel` | real fragment/seed handling in the page (seed never passed as a prop), recipient-bound signature, real claim tx, all states |
| `DashboardView` / `ClaimCard` / `ConfirmDialog` | real `walletClaims`, status mapping, refund tx, `vaultGet`/`vaultExport`/`vaultImport` |

## Status mapping (real → v0 `ClaimStatus`)

`created`+active → `active`; `created`+expired → `refundable`; `claimed` →
`claimed`; `refunded` → `refunded`. (Dashboard DB rows are only
created/claimed/refunded, so no `unknown` reaches the dashboard.) Claim-page
single-claim `unknown` (closed account) → a settled terminal state.

## Error taxonomy (normalized, distinct — never a generic message)

wallet disconnected · connection rejected · wrong network · invalid amount ·
insufficient balance · user rejected signature · simulation failure ·
blockhash expired · RPC unavailable · submitted · confirming · confirmed ·
failed · missing fragment · invalid claim · already claimed · expired ·
refunded. Centralized in a `normalizeTxError` helper feeding
`PrimaryActionButton`/`TransactionProgress`/`InlineAlert`.

## Secret hygiene (unchanged, re-verified)

Bearer seed read from the URL fragment in the browser only; stripped from
history; validated locally; never a component prop, never server-rendered,
never in API requests/logs/analytics/query params/demo data. `@vercel/analytics`
from the v0 layout is **dropped**. A Playwright test asserts the seed never
appears in any outgoing request.

## Structure

```
apps/web/src/components/ghost-links/   ← ported v0 components
apps/web/src/lib/ghost-links/          ← types.ts, formatting.ts (display only)
apps/web/src/lib/ui.ts                 ← cn helper
apps/web/src/app/(pages)               ← real pages using v0 components
apps/web/src/app/design-preview/       ← v0 demo flows + demo-data (noindex)
```

## Phases

- [ ] P1 — plan, safety tag, deps, tokens, cn
- [ ] P2 — port components, shell (layout/header/footer/wallet)
- [ ] P3 — home, docs, security
- [ ] P4 — create page (real logic)
- [ ] P5 — claim page (security-preserving)
- [ ] P6 — dashboard (real claims/refund/recovery)
- [ ] P7 — isolate demo under /design-preview
- [ ] P8 — tests, verification, screenshots, report
