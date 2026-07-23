# Looter Inbox threat model

## Protected assets

- Inbox X25519 private keys and historical retired keys
- One-time claim bearer seeds and private notes
- The recipient's chosen settlement wallet before on-chain claim
- Integrity of registrations, rotations, and ciphertext announcements

## Trust boundaries

The wallet authorizes profile ownership but does not derive or custody the
Inbox key. The browser creates and decrypts envelopes. The API is untrusted for
confidentiality and must enforce replay, size, rate, and chain-validity checks.
Solana remains the settlement source of truth. RPC providers, hosting, Redis,
PostgreSQL, and network observers can retain metadata.

## Primary threats and controls

- Registration takeover: canonical wallet-signed, network/origin-bound,
  expiring messages and single-use nonces.
- Replay and rollback: consumed nonce hashes, unique signatures/claims, and
  monotonically increasing key versions.
- Ciphertext tampering: XChaCha20-Poly1305 with claim- and transaction-bound
  associated data.
- Feed abuse: strict schemas/body limits, rate limiting, deduplication, minimum
  claim value, independent on-chain verification, and cursor pagination.
- Server-side recipient graph: no recipient identifier or Inbox foreign key on
  announcements; discovery happens locally.
- Key loss: explicit warning plus encrypted export/import retaining old keys.
- Post-funding delivery failure: retain the ordinary claim link locally and
  expose retry/export paths; never report successful delivery early.
- XSS/browser compromise: CSP and no analytics reduce exposure but cannot
  protect keys in a compromised execution environment.

## Out of scope / residual risk

Traffic analysis, sender disclosure, malicious browser extensions, endpoint
compromise, destination-wallet reuse, on-chain timing/amount correlation, RPC
metadata, denial of service, and compromised supply-chain dependencies remain
possible. Independent review is required before production or mainnet use.
