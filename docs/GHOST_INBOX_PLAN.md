# Looter Inbox implementation plan

## Compatibility boundary

Looter is the public product name. The existing `ghost_links` Anchor program,
program ID, PDA seeds, account layouts, IDL, SDK package names, claim URL
fragment encoding, and `ghost-links-claim-v1` authorization domain remain
unchanged. Looter Inbox creates ordinary one-time claims through the existing
SDK and adds encrypted delivery and discovery around them.

Internal Inbox registration and envelope domains intentionally retain the
legacy `ghost-inbox-*-v1` strings specified by the design. They are protocol
identifiers, not public copy, and changing them would require a versioned
migration.

## Baseline at `pre-ghost-inbox`

Captured on 2026-07-23 from commit `1dd2e5a` before feature changes:

| Command | Result |
| --- | --- |
| `pnpm build:packages` | Exit 0, but the repository filter matched no projects |
| `pnpm typecheck` | Pass |
| `pnpm test:unit` | 53 pass; 7 PostgreSQL-gated tests skipped |
| `pnpm --filter @ghost-links/web lint` | Pass |
| `pnpm --filter @ghost-links/web build` | Pass with existing wallet dependency warnings |
| `pnpm --filter @ghost-links/web test:e2e` | 28 launch failures: Playwright Chromium was not installed |
| `cargo fmt --check` | Fail: pre-existing formatting diffs in `ed25519.rs` and `lib.rs` |
| `cargo test` | 8 pass, with existing Anchor cfg/deprecation warnings |
| `anchor build` | Not run by Windows shim: Anchor CLI unavailable |
| `anchor test` | Not run by Windows shim: Anchor CLI unavailable |

Solana CLI was also unavailable. Tag `pre-ghost-inbox` points at the baseline;
work continues on `feat/ghost-inbox`.

## Architecture

1. A wallet signs a canonical, expiring registration challenge. Only the
   handle, wallet, network, public X25519 key, key version, and signature are
   stored.
2. The sender resolves the current public key and funds a normal claim through
   `GhostLinksClient`.
3. After on-chain confirmation, the browser encrypts the bearer seed and claim
   metadata to the Inbox key and posts only the envelope.
4. The API independently verifies the creation transaction and live claim
   before appending the envelope to a recipient-agnostic global feed.
5. A Web Worker scans feed pages, rejects non-matching view tags, decrypts
   locally, and hands discoveries to encrypted IndexedDB storage.
6. Claiming reuses the existing claim page/SDK. No server learns the bearer
   seed or chosen destination wallet.

## Delivery phases

- Centralize public Looter branding and remove hard-coded public Ghost copy.
- Add crypto, canonical registration/envelope encoding, handles, and vectors.
- Add isolated Inbox tables and migration.
- Add challenge, registration, rotation, revocation, resolution, and global
  announcement routes.
- Add local key vault, recovery, scanner worker, Inbox pages, and send flow.
- Add unit/integration/E2E coverage, then run local and devnet verification.

No mainnet deployment is part of this work. Independent cryptographic and
application security review remains required before production use.
