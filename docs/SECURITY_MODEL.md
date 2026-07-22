# Security model

## Custody

Escrowed funds are controlled exclusively by the `ghost_links` program:

- SOL is held as lamports on the claim PDA (seeds `["ghost-link", commitment]`).
- SPL tokens are held in an associated token account whose authority is the
  claim PDA.
- The only paths that move funds are `claim_*` (valid secret preimage,
  verified **on-chain** by recomputing `SHA-256("ghost-links-v1" || secret)`)
  and `refund_*` (creator signature, only after expiry).
- The backend holds no key with any authority over escrow. The optional
  relayer key can only pay network fees.
- The admin (multisig in production) can pause **new deposits**, tune fees
  (hard-capped at 500 bps on-chain), and edit the mint allowlist. It has no
  instruction that touches escrowed funds, and pause does not affect
  `claim_*` / `refund_*`. There is no administrative redirect path.

## Secret lifecycle

| Stage | Where the secret exists |
|---|---|
| Generation | Browser memory (`crypto.getRandomValues`, 32 bytes) |
| Sharing | URL fragment (`#…`) — never transmitted by browsers |
| Optional recovery | AES-GCM-encrypted IndexedDB record; passphrase-encrypted export file (PBKDF2 600k iterations) |
| Claim | Instruction data of the claim transaction → public on-chain from that moment |

Server-side guarantees, each covered by tests:

- API request schemas are `strict` — payloads carrying unknown fields
  (e.g. a smuggled `secret`) are rejected (shared + web unit tests).
- Claim pages: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`,
  CSP with connect-src restricted to the RPC origins; fragment stripped from
  history immediately after being read (Playwright asserts no request ever
  contains it).
- Structured logs redact secret-shaped keys and never log request bodies on
  claim endpoints; the error reporter redacts before shipping envelopes.

## Program-level protections

Every item is enforced in `programs/ghost_links` and covered in
`tests/ghost_links.test.ts`:

- double claim / double refund / claim-after-refund / refund-after-claim
  (single `status` field, strict `Created → Claimed|Refunded` transitions)
- claim after expiry; refund before expiry; never-expiring links unrefundable
- duplicate commitment / account re-initialization (PDA `init`)
- PDA substitution (`seeds` + `bump` constraints re-derived from stored
  commitment)
- token/mint substitution (`associated_token` constraints re-derive the
  canonical escrow ATA; mint pinned to `claim.asset_mint`; classic
  `Token` program only → Token-2022 rejected, documented limitation)
- fee-recipient substitution (`address = config.fee_recipient`)
- zero amounts, min/max bounds, ≤ 500 bps fee cap, checked math everywhere
  (`overflow-checks = true` in release profile as well)
- recipient must be a system account and not the claim account itself
- escrow balance equality asserted before SPL settlement
- escrow ATA closed only **after** funds transfer, rent to the creator
- no catch-all error conversion: unexpected failures abort the transaction

## Relayer (sponsored claims, off by default)

- Builds nothing from client intent: it verifies a strict template — at most
  one `setComputeUnitLimit` plus exactly one `claim_sol`/`claim_spl`
  instruction of our program id, claim account pinned to the requested PDA, no
  signers besides the relayer fee payer, exactly one required signature.
- Simulates first; enforces compute-unit and fee ceilings; per-IP and
  per-claim rate limits; refuses inactive claims.
- Trade-off (explicit): a sponsored claim transaction contains the secret
  being spent (it becomes public on-chain moments later anyway). The relayer
  never parses, stores, or logs it. The default wallet-paid flow involves no
  server at all.
- Local dev key via env var; production requires a KMS-backed signer
  (docs/DEPLOYMENT.md).

## Known residual risks

- **RPC front-running at claim time.** Presenting the preimage reveals it; a
  malicious RPC could race the claim with its own transaction to a different
  recipient. Mitigation: claim via trusted RPCs. Planned v2: bearer keypair
  (ed25519) commitments where the recipient is bound by signature, removing
  this class entirely.
- **Bearer-instrument reality:** anyone with the link owns the funds.
- See docs/THREAT_MODEL.md for the full matrix.
