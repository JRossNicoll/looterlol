# Looter — devnet deployment (looter.lol)

Deploy target: **Solana devnet only** (test assets, no real value). Mainnet is
blocked by the release gates in `apps/web/src/lib/env.ts` and is out of scope
here. The program is **not independently audited**.

## Vercel project settings

| Setting | Value |
|---|---|
| **Root Directory** | `apps/web` |
| **Framework Preset** | Next.js |
| **Build Command** | `pnpm run vercel-build` (or leave blank — Vercel auto-runs the `vercel-build` script) |
| **Install Command** | default (`pnpm install`) — leave blank |
| **Output Directory** | default (`.next`) — leave blank |
| **Node.js Version** | 22.x |

`vercel-build` (in `apps/web/package.json`) builds the workspace packages
`@ghost-links/shared` and `@ghost-links/sdk` (their `dist/`) **before**
`next build`, which is why a Root Directory of `apps/web` now builds cleanly.
It is non-recursive: it calls `next build` directly, never the web `build` or
root `build` script.

## Environment variables

Set these in **Vercel → Project → Settings → Environment Variables**
(Production, and Preview if you want preview deploys to work). Do not put
secrets in `.env.example` or in the repo.

### Required — public config (NEXT_PUBLIC_ are inlined at build; set before building)

| Variable | Value | Notes |
|---|---|---|
| `NEXT_PUBLIC_SOLANA_NETWORK` | `devnet` | Production rejects `localnet` at runtime. |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | `https://api.devnet.solana.com` | Must be non-loopback HTTPS. |
| `NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID` | `FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc` | Deployed devnet program. Localnet dev key is rejected in production. |
| `NEXT_PUBLIC_EXPLORER_URL` | `https://explorer.solana.com` | Has a default; set explicitly for clarity. |
| `NEXT_PUBLIC_APP_URL` | `https://looter.lol` | Origin used for claim links **and** Inbox registration-signature binding. Must be the exact canonical origin, no path. |

### Required — server config

| Variable | Value | Notes |
|---|---|---|
| `SOLANA_WS_URL` | `wss://api.devnet.solana.com` | Non-loopback WSS. Used by the indexer log subscription. |
| `CLIENT_IP_HEADER` | `x-forwarded-for` | Trust the header your edge overwrites (Vercel = `x-forwarded-for`). Powers rate limiting. |

### Required for the dashboard + Inbox features (secret — create in Vercel)

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | `postgres://…` (your managed Postgres) | **Secret.** Required for dashboard link history, the indexer, and **all** Inbox routes (register/resolve/announcements). Basic create/claim work without it (pure-chain), but Inbox does not. Run `pnpm --filter @ghost-links/web db:migrate` against it once before first use. |

### Optional (features degrade cleanly if unset)

| Variable | Default | Effect if unset |
|---|---|---|
| `REDIS_URL` | *(empty)* | **Secret if set.** Falls back to per-instance in-memory rate limiting. Set for multi-instance correctness. |
| `SENTRY_DSN` | *(empty)* | **Secret-ish if set.** No error reporting when empty. |
| `SUPPORTED_SPL_TOKENS` | *(empty)* | `mint:symbol:decimals,…`; enables SPL assets. SOL always works. Use a devnet mint. |
| `GHOST_LINK_FEE_RECIPIENT` | *(empty)* | Display only — the SDK reads the fee recipient from the on-chain config. Set to the on-chain config's fee recipient for accurate quotes. |
| `GHOST_LINK_PROTOCOL_FEE_BPS` | `25` | Display quote; should match the on-chain config. |
| `GHOST_LINK_MIN_SOL_LAMPORTS` / `GHOST_LINK_MAX_SOL_LAMPORTS` | `1000000` / `100000000000` | Deposit bounds shown/checked in the UI. |
| `GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS` | `2592000` | 30-day default UI cap (program hard cap 366d). |
| `LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error`. |
| `INBOX_REGISTRATION_CHALLENGE_SECONDS` | `300` | Inbox tuning; defaults fine. |
| `INBOX_ANNOUNCEMENT_MIN_SOL_LAMPORTS` / `INBOX_ANNOUNCEMENT_MIN_TOKEN_RAW` | `1000000` / `1` | Inbox anti-spam minimums. |
| `INBOX_ANNOUNCEMENT_MAX_CIPHERTEXT_BYTES` / `INBOX_ANNOUNCEMENT_PAGE_SIZE` | `18000` / `100` | Inbox limits. |

### Must remain disabled (do not enable for the devnet beta)

| Variable | Value | Enforced by |
|---|---|---|
| `ENABLE_SPONSORED_CLAIMS` | `false` | Keep false. Enabling requires a relayer key, which is forbidden in production env validation. |
| `RELAYER_LOCAL_KEYPAIR` | *(empty)* | `env.ts` rejects any value when `NODE_ENV=production`. |
| `ENABLE_COMPLIANCE_SCREENING` | `false` | `env.ts` rejects `true` (no-op control not implemented). |

### Mainnet-only — leave UNSET for devnet

`MAINNET_RELEASE_ACKNOWLEDGED`, `MAINNET_AUDIT_REPORT_URL`,
`MAINNET_VERIFIABLE_BUILD_SHA256`, `MAINNET_RELEASE_COMMIT_SHA`,
`MAINNET_EXPECTED_UPGRADE_AUTHORITY`, `MAINNET_EXPECTED_ADMIN`,
`MAINNET_EXPECTED_PAUSED`, `MAINNET_COMPLIANCE_DECISION` — only consumed when
`NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta`. Leave all unset on devnet.

## Redeploy steps

1. In Vercel, set **Root Directory = `apps/web`** and **Build Command =
   `pnpm run vercel-build`** (or leave the Build Command blank).
2. Add the Required env vars above (Production scope). Add `DATABASE_URL`
   (+ `REDIS_URL`/`SENTRY_DSN` if used) as secrets.
3. If using the database: provision Postgres, then run
   `DATABASE_URL=… pnpm --filter @ghost-links/web db:migrate` once.
4. Push to `main` (or trigger a redeploy). Vercel runs `vercel-build`.
5. Verify `https://looter.lol/api/v1/config` returns HTTP 200 with
   `"network":"devnet"` and `"rpcHealthy":true`, and that the create page shows
   the **DEVNET BETA** banner and a working "Review transfer" flow with a
   funded devnet wallet.

## Caveats / remaining blockers

- **Indexer worker**: the dashboard history and Inbox announcement feed are
  populated by the long-running indexer (`pnpm --filter @ghost-links/web
  indexer`). Vercel serverless cannot host a persistent worker — run it
  separately (a small always-on host / container) pointed at the same
  `DATABASE_URL` and devnet RPC. Create/claim/refund work without it; history
  and Inbox discovery lag or stay empty without it.
- **Manual wallet testing** with Phantom/Backpack on devnet is still required
  before treating the flows as verified end-to-end (automated tests mock the
  API and cannot drive extensions).
- **No independent audit.** Do not point this at mainnet or use real funds.
