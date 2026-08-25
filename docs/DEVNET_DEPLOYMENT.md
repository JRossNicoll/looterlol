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
| **pnpm version** | 10.6.4 (pinned by root `packageManager`; Vercel honours it via corepack) |

Also enable **"Include files outside the root directory in the Build Step"**
(Vercel Settings → General). It is on by default for monorepos and is required
so `apps/web` can reach `packages/*` and the workspace lockfile.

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

## Choosing an RPC endpoint

`NEXT_PUBLIC_SOLANA_RPC_URL` is a **public** value: Next.js inlines every
`NEXT_PUBLIC_*` variable into the client bundle, and the browser connects to
the RPC directly. Consequences:

- **Do not** put a provider URL that embeds an API key (e.g.
  `https://solana-devnet.g.alchemy.com/v2/<KEY>`) in `NEXT_PUBLIC_SOLANA_RPC_URL`
  unless you accept that the key is public and rate-limited/abusable by anyone.
  Treat such a key as disposable, restrict it by allowed origin/domain in the
  provider dashboard, and rotate it if it leaks.
- The safe default for the public devnet beta is the free public endpoint
  `https://api.devnet.solana.com` (used in the table above).
- If you want a keyed provider without exposing the key, that requires a
  server-side RPC proxy route — **not implemented today**; treat it as future
  work rather than assuming the key is hidden.

The same applies to `SOLANA_WS_URL` when a websocket URL embeds a key: it is
server-side only today (the indexer uses it), so it is not inlined into the
bundle, but keep it out of any `NEXT_PUBLIC_*` variable.

## Running the Anchor suite after a devnet deploy

`anchor test` deploys the program using `target/deploy/ghost_links-keypair.json`
and the program asserts its own `declare_id!`. A devnet deploy overwrites that
file with the devnet keypair, so a later `anchor test` fails every case with
`DeclaredProgramIdMismatch (0x1004)`. Restore the committed localnet dev key
first:

Restoring the keypair alone is **not** enough: the devnet deploy also rewrote
`declare_id!` before building, so the cached `.so` still embeds the devnet id
and `anchor build` will not recompile it (the sources look unchanged). Force
the program crate to rebuild:

```bash
cp programs/ghost_links/keys/ghost_links-dev-keypair.json target/deploy/ghost_links-keypair.json
anchor keys list            # must print 3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy
touch programs/ghost_links/src/lib.rs
cargo clean -p ghost_links  # forces a fresh SBF .so
anchor build && anchor test # 23/23 pass
```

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

---

## Live devnet status (verified 2026-08-25)

The public beta is deployed and serving devnet.

| Item | Value |
|---|---|
| Vercel project | `looterlol-web` (team `team-ee393c2c`) |
| Production URL | `https://www.looter.lol` (apex `https://looter.lol` 308-redirects to it) |
| Network | `devnet` |
| Program | `FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc` |
| On-chain config PDA | `FytqN8b8kAeu4f9AfwykLUCnRmn4pJZR9BLHpeLHGiiC` |
| Protocol fee | 25 bps · not paused · 30-day max claim lifetime |
| `/api/v1/config` | HTTP 200, `rpcHealthy: true`, `availability: "ok"` |
| Sponsored claims | disabled |

`DEVNET BETA · Test assets only · Independent audit pending` is confirmed
rendering on all eight required surfaces: home, create, claim, dashboard,
inbox, inbox/create, inbox/manage and the public inbox send page.

### Verified devnet transactions (real, current code)

| Flow | Escrow PDA | Result |
|---|---|---|
| SOL create → claim | `77in9QEyAUtSvwAi2owasfUPrQBktqjCSAz8yYCkv8Wu` | delivered 5,000,000 / 5,000,000 lamports, account closed |
| SOL create → refund | `42AQnT6J8Uw8xPuqtcftKk4xwiUG3NMgKVdwg5KgWxF5` | refunded, account closed |
| SPL create → claim | `FawtEWTtpmbepsRzHHSjFwqnDBxEybdvEwhwM8XjXSby` | delivered 10,000,000 / 10,000,000 tokens, escrow closed |

Signatures: SOL claim `3fbMqPRqLFLuHhvebAwmVkEJdVRJmrxmC3NWtDZn2un42nqebXQ4nG298A89LGijZavA1CWp5LS3HhJevD4xUxZ3`,
SOL refund `3yDY3JxM3teQFKWntKTfYknstcjmnS7yHWtAaa5vHGdS67SfVZ6vdeEQnozroinQFnB4D8D7iD1BJnHYKBQq24aK`,
SPL claim `3cAR8mnqkG56uhVjVtrstZUgo6CnvWAWqdWBC5iSQSHqWtmE9Rj1sBD4DzuzDVta3MaNuZEQssjqaAHk9jmy5Z2s`.

### Known deployment notes

- **Apex vs www.** The site serves from `www.looter.lol`; the apex redirects to
  it. `NEXT_PUBLIC_APP_URL` is the apex (`https://looter.lol`), matching
  `BRANDING.appOrigin` and the mainnet gate. This is functionally safe: Inbox
  registration signatures bind to the **server-issued** `appOrigin` (the client
  signs `challenge.appOrigin`), and claim links are built from
  `window.location.origin`, so both are self-consistent. If you want canonical
  URLs to match the serving host exactly, make the apex the primary domain in
  Vercel rather than changing the code.
- **SOL only, by choice.** `SUPPORTED_SPL_TOKENS` is intentionally unset. The
  mint allowlisted on-chain is a throwaway devnet test mint that only the admin
  holds, so listing it would show every other user a 0 balance. To offer a real
  SPL asset: allowlist its mint on-chain, then set `SUPPORTED_SPL_TOKENS`.
- **Database: Neon Postgres, provisioned via the Vercel Marketplace.** The
  resource is `neon-charcoal-garden` (free plan, `iad1`, Neon Auth disabled —
  Looter authenticates with wallet signatures, not Neon). It sets
  `DATABASE_URL` plus the usual `POSTGRES_*` aliases across Production,
  Preview and Development; the app reads `DATABASE_URL` only.

  Both migrations are applied. Run DDL over `DATABASE_URL_UNPOOLED` — the
  pooled endpoint is for queries:

  ```bash
  DATABASE_URL="$DATABASE_URL_UNPOOLED" pnpm --filter @ghost-links/web db:migrate
  ```

  Env vars are injected at deploy time, so a **redeploy is required** after
  provisioning; until then the routes keep returning `503`.

  Verified after redeploy: `inbox/registration-challenge` returns a live nonce
  bound to the devnet genesis hash, `inbox/resolve/<unknown>` returns a clean
  `404 Looter Inbox not found`, and the 13 database integration tests pass
  against the real instance (they skip when `DATABASE_URL` is unset).
