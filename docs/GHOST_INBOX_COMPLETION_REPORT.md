# Looter Inbox implementation report

## Status

The repository now contains an isolated Looter Inbox implementation over the
existing one-time claim protocol. It is **not production-ready or
mainnet-ready**. Local web, cryptographic, database, and browser suites pass;
Anchor/SBF and devnet verification remain blocked as documented below.

## Architecture and reused settlement logic

The wallet registers a handle and X25519 public key with a canonical,
network/origin-bound signature. Senders resolve only public profile data,
create an ordinary claim with `GhostLinksClient`, wait for confirmation, save
the ordinary claim locally, encrypt its bearer package, and post an opaque
recipient-agnostic announcement. A Web Worker scans the global feed, checks
view tags, decrypts locally, and stores discoveries in encrypted IndexedDB.
Claiming hands the recovered seed to the existing `/claim/[claimId]` and SDK
flow.

The Anchor program, program ID, IDL, account layouts/discriminators, PDA seeds,
claim authorization domain/message, SDK transaction semantics, and database
history were not changed. `git diff` over those protocol-sensitive sources is
empty.

## Encryption construction

Direct maintained Noble dependencies provide X25519, HKDF-SHA-256, HMAC-SHA-256,
and XChaCha20-Poly1305. Each send uses a new ephemeral X25519 private key and
24-byte nonce from browser CSPRNG. HKDF salt is SHA-256 of canonical AAD; AAD
binds the legacy v1 envelope domain, genesis hash, program ID, claim PDA,
creation signature, ephemeral public key, and key version. The 64-bit view tag
is HMAC-derived from the shared secret. A language-neutral fixed vector is in
`apps/web/test-vectors/inbox-envelope-v1.json`.

## Data and APIs

Migration `apps/web/drizzle/0001_tan_slayback.sql` adds:

- `ghost_inboxes`
- `inbox_registration_nonces`
- `inbox_announcements`

The announcement table has no Inbox foreign key or recipient/handle/wallet,
amount, mint, note, destination, private key, or bearer-seed column.

Added routes:

- `GET /api/v1/inbox/registration-challenge`
- `POST /api/v1/inbox/register`
- `POST /api/v1/inbox/rotate-key`
- `POST /api/v1/inbox/revoke`
- `GET /api/v1/inbox/resolve/:handle`
- `POST /api/v1/inbox/announcements`
- `GET /api/v1/inbox/announcements?cursor=...`
- `POST /api/v1/inbox/announcements/report`

Announcement POST independently verifies network/program, active claim owner,
expiry, configurable minimum value, configured-program invocation, scoped
creation event, claim PDA, amount, bearer public key, and uniqueness before
storage. Requests are strictly parsed with streaming size limits and shared
rate limits; bodies are never logged.

## Frontend

Added `/inbox`, `/inbox/create`, `/inbox/manage`, and `/inbox/[handle]` plus
Inbox navigation. The browser vault encrypts current and historical Inbox keys
and discoveries at rest; passphrase recovery exports use PBKDF2-SHA-256
(600,000 iterations) plus AES-256-GCM. Rotation retains old private keys.
Post-funding delivery failure retains the ordinary claim in the existing vault
and exposes retry, claim-link copy, and recovery export.

Public branding is centralized in `packages/shared/src/branding.ts`. Production
UI, metadata/Open Graph, titles, examples, recovery filenames, and public docs
use Looter/Looter Links/Looter Inbox/looter.lol. Legacy internal identifiers are
documented compatibility boundaries.

## Verification totals

- Shared package unit: 20 passed.
- SDK unit/IDL drift: 21 passed.
- Web unit + PostgreSQL integration: 45 passed on PostgreSQL 16.14.
- TypeScript/lint/production web build: passed (build retains an existing wallet dependency warning).
- Playwright desktop/mobile: 32 passed, 2 intentionally skipped.
- Rust `cargo test`: 8 passed at baseline; program sources were not changed.
- `cargo fmt --check`: pre-existing failure in two program formatting locations; left unchanged to respect the program freeze.
- `anchor build`: parallel run OOM; serialized run timed out after 20 minutes. It emitted an SBF artifact but did not return success.
- `anchor test --skip-build`: reached the unchanged 23-test suite; setup transaction expired and cancelled the cases. Not a pass.
- PostgreSQL temporary cluster was stopped and removed after the green run.

## Privacy guarantees and limitations

The server receives no Inbox private key, plaintext bearer seed/note,
destination wallet, or recipient-specific discovery query. It stores a global
opaque feed without recipient identifiers and should not know which records a
browser can decrypt.

The server still sees registrations, lookups, feed ciphertext, public claim
PDAs/signatures, timestamps, IP/operational metadata. Senders know whom they
paid and may retain bearer seeds. Solana observers see creation and settlement;
timing/amount correlation and destination reuse remain. Browser compromise,
malicious extensions, supply-chain compromise, RPC metadata, denial of service,
traffic analysis, and key loss remain risks. This is not a mixer or ZK pool.

## Manual and external work required

- Phantom and Backpack: message signing, registration, SOL/SPL send, retry,
  scan, claim-to-new-wallet, recovery import, rotation, revocation, and mobile.
- Authorized devnet redeployment/configuration, then every scenario in
  `GHOST_INBOX_DEVNET_REPORT.md`; there are currently no Inbox transaction signatures.
- Independent review of canonical encodings, Noble usage, wallet authorization,
  nonce/rotation races, feed verification, metadata leakage, IndexedDB/recovery,
  XSS/CSP, rate limiting, abuse response, and deployment configuration.
- Load testing for global scanning/pagination and multi-instance Redis behavior.

## Exact unresolved risks

1. The configured program is absent from current devnet, so real SOL/SPL Inbox flows are unverified.
2. Local Anchor SBF build/test did not return a pass under this WSL environment.
3. Wallet-adapter flows require real Phantom and Backpack testing; E2E uses mocked public APIs and no wallet extension.
4. The 64-bit view tag intentionally trades negligible false-positive risk for scan cost; its metadata behavior needs audit.
5. A global feed can grow faster than clients scan; retention, batching, and denial-of-service economics need operational design.
6. Local key storage and recovery cannot protect against a compromised browser context.
7. Registration plus local storage cannot be transactionally atomic across PostgreSQL and IndexedDB; interrupted retries may leave a harmless orphan local key.
8. No independent cryptographic/application audit has occurred.
