# Looter

Public product: **Looter** at **https://looter.lol**. The one-time claim product
is **Looter Links** and reusable encrypted identities are **Looter Inbox**.

> Compatibility note: the Anchor program, SDK packages, PDA/domain strings,
> database history, and several internal code identifiers retain the legacy
> Ghost Links name. Those identifiers are protocol-sensitive and intentionally
> remain unchanged so existing devnet claims continue to work.

Non-custodial payment links on Solana. Deposit SOL or SPL tokens into a
program-controlled escrow and share a one-time claim link; whoever holds the
link chooses the destination wallet. Expired links are refundable by their
creator.

**What this is:** a private claim link / walletless payment link / one-time
bearer claim, with the recipient address not selected at creation.

**What this is not:** an anonymity tool. Deposits, claims and refunds are
ordinary public Solana transactions. The basic escrow version does **not**
provide cryptographic unlinkability between deposits and withdrawals. See
[docs/PRIVACY_LIMITATIONS.md](docs/PRIVACY_LIMITATIONS.md).

## How it works

```
seed       = 32 CSPRNG bytes → Ed25519 bearer keypair (generated in the browser)
claim PDA  = find_program_address(["ghost-link", bearer_pubkey], program_id)
claim URL  = https://<host>/claim/<claim-pda>#<base64url(seed)>
authorize  = Ed25519 signature over a canonical message binding
             (genesis, program, claim PDA, recipient, nonce, expiry)
```

The bearer seed travels only in the URL fragment, which browsers never send
to servers. Claiming publishes only a signature (verified on-chain via the
native Ed25519 program) — never the seed — so no off-chain party, and no
transaction observer, can move or redirect escrowed funds. Every claim expires
within a configurable maximum (default 30 days), so unclaimed funds always
become refundable.

## Repository layout

```
apps/web              Next.js 15 app: UI, versioned API, indexer, relayer
programs/ghost_links  Anchor program (Rust)
packages/shared       commitment/encoding primitives + cross-language vectors
packages/sdk          @ghost-links/sdk — tx builders, PDA math, claim URLs
tests/                Anchor localnet integration tests
docs/                 architecture, security, threat model, deployment
```

## Quick start

Prerequisites: Node 22+, pnpm 10, Rust 1.85, Solana CLI 2.1.x, Anchor 0.31.1
(see [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md) for install
commands; on Windows use WSL for the Solana toolchain).

```bash
pnpm install
pnpm build:packages
cp .env.example .env

# terminal 1 — validator + program
mkdir -p target/deploy
cp programs/ghost_links/keys/ghost_links-dev-keypair.json target/deploy/ghost_links-keypair.json
anchor build
anchor localnet          # or: solana-test-validator + anchor deploy

# terminal 2 — one-time config, then the app
pnpm --filter @ghost-links/web init:config
pnpm dev                 # http://localhost:3000

# optional: database + indexer (requires PostgreSQL)
pnpm db:migrate
pnpm indexer
```

## Tests

```bash
pnpm test:unit                       # shared + sdk + web unit suites (Vitest)
cargo test                           # Rust host tests incl. cross-language vectors
anchor test                          # full on-chain suite on a local validator
pnpm --filter @ghost-links/web test:e2e   # Playwright (build + start first)
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md)
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- [docs/PRIVACY_LIMITATIONS.md](docs/PRIVACY_LIMITATIONS.md)
- [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- [docs/SDK.md](docs/SDK.md)
- [docs/API.md](docs/API.md)

## Status

Release-hardened with a fail-closed mainnet configuration and live preflight.
**Mainnet release remains blocked until the independent audit and operational
gates are complete**; see [docs/MAINNET_READINESS.md](docs/MAINNET_READINESS.md).
