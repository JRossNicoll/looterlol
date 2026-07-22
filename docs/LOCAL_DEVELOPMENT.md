# Local development

## Prerequisites

| Tool | Version (pinned) | Install |
|---|---|---|
| Node.js | 22.x | https://nodejs.org |
| pnpm | 10.6.4 | `corepack enable` |
| Rust | 1.85.1 | `rustup toolchain install 1.85.1` |
| Solana CLI | 2.1.21 | `sh -c "$(curl -sSfL https://release.anza.xyz/v2.1.21/install)"` |
| Anchor CLI | 0.31.1 | `cargo install --git https://github.com/coral-xyz/anchor --tag v0.31.1 anchor-cli --locked` |
| PostgreSQL | 16+ (optional) | dashboard/indexer only |
| Redis | 7+ (optional) | distributed rate limits only |

**Windows:** the Solana/Anchor toolchain does not run natively — use WSL2 for
`anchor build` / `anchor test` / the validator. Everything TypeScript (web
app, SDK, unit tests, Playwright) plus `cargo check|clippy|test` for the
program runs natively on Windows.

## First run

```bash
pnpm install
pnpm build:packages          # shared + sdk
cp .env.example .env         # defaults target the local validator
```

### Program

The repo ships a **development-only** program keypair
(`programs/ghost_links/keys/ghost_links-dev-keypair.json`) so every dev
deploys to the same localnet address
`3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy`. It must never be used beyond
localnet/devnet.

```bash
mkdir -p target/deploy
cp programs/ghost_links/keys/ghost_links-dev-keypair.json target/deploy/ghost_links-keypair.json
anchor build
anchor test        # spins a validator, deploys, runs tests/ghost_links.test.ts
```

For a long-lived environment instead of `anchor test`:

```bash
solana-test-validator --reset          # terminal 1
anchor deploy                          # terminal 2
pnpm --filter @ghost-links/web init:config
```

`init:config` initializes the on-chain ProtocolConfig from your `.env`
(fee bps, SOL bounds, fee recipient, SPL mint allowlist).

### Web app

```bash
pnpm dev            # http://localhost:3000
```

Runs in pure-chain mode without a database: create/claim/refund all work; the
dashboard history list and indexer need PostgreSQL:

```bash
createdb ghost_links
pnpm db:migrate
pnpm indexer        # separate terminal
```

### Devnet USDC

Set `SUPPORTED_SPL_TOKENS` in `.env` (format `mint:symbol:decimals`) and run
`init:config` again to allowlist the mint on-chain. For localnet SPL testing,
`anchor test` creates its own throwaway mint.

## Test matrix

```bash
pnpm test:unit                            # Vitest: shared, sdk, web
cargo test && cargo clippy --all-targets  # Rust host tests + lints
anchor test                               # on-chain integration suite
pnpm --filter @ghost-links/web build && pnpm --filter @ghost-links/web test:e2e
```

## Regenerating cross-language vectors

Only when protocol constants change (a breaking protocol version bump):

```bash
pnpm gen:vectors
cargo test          # must still pass — Rust reads the same JSON
```
