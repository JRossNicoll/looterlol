# Security model

## Claim authorization scheme (v2, signature-bound)

Claims are authorized by an **Ed25519 signature**, not by revealing a hash
preimage. This closes the front-running class that a hashlock scheme has
(where presenting the preimage in the claim transaction lets an observer race
it).

- At creation the browser generates a fresh Ed25519 **bearer keypair**. The
  32-byte private seed lives only in the URL fragment; the **public** key is
  stored in the `GhostClaim` account and the claim PDA is derived from it
  (`["ghost-link", bearer_pubkey]`).
- To claim, the browser signs a **canonical authorization message** with the
  bearer private key:
  `"ghost-links-claim-v1" || genesis_hash || program_id || claim_pda ||
   recipient || nonce (u64 LE) || expires_at (i64 LE)`.
- The transaction includes the **native Ed25519 program**'s
  signature-verification instruction. The `ghost_links` program then inspects
  the **instructions sysvar** and verifies, on-chain, that:
  the immediately-preceding instruction is the real ed25519 program (not a
  look-alike); it carries exactly one signature; its public key equals the
  claim's `bearer_pubkey`; and its verified message is byte-identical to the
  message the program itself reconstructs from the claim + requested recipient.
  All three ed25519 data references must point at that instruction (no
  cross-instruction indirection).
- Because only a **signature** — never the seed — appears on-chain, an
  observer (including a malicious RPC) learns nothing that authorizes a
  different recipient. The message binds the recipient, so a captured
  transaction cannot be rewritten to redirect funds.

## Custody

Escrowed funds are controlled exclusively by the `ghost_links` program:

- SOL is held as lamports on the claim PDA (seeds `["ghost-link", bearer_pubkey]`).
- SPL tokens are held in an associated token account whose authority is the
  claim PDA.
- The only paths that move funds are `claim_*` (valid bearer-key signature,
  verified on-chain as above) and `refund_*` (creator signature, only after
  expiry).
- Every claim MUST expire within a configurable maximum (default 30 days, hard
  cap 366 days on-chain), so no transfer can be permanently trapped — a lost
  link always becomes refundable.
- Claim accounts are **closed on settlement**; escrow + rent are returned (see
  docs/ACCOUNT_STORAGE.md). Replay is prevented by per-claim keys and the
  nonce-bound signature, not by retaining spent accounts.
- The backend holds no key with any authority over escrow. The optional
  relayer key can only pay network fees.
- The admin (multisig in production) can pause **new deposits**, tune fees
  (hard-capped at 500 bps on-chain), and edit the mint allowlist. It has no
  instruction that touches escrowed funds, and pause does not affect
  `claim_*` / `refund_*`. There is no administrative redirect path.

## Secret lifecycle

The "secret" is now the Ed25519 bearer **private seed**.

| Stage | Where the seed exists |
|---|---|
| Generation | Browser memory (`crypto.getRandomValues`, 32 bytes) |
| Sharing | URL fragment (`#…`) — never transmitted by browsers |
| Optional recovery | AES-GCM-encrypted IndexedDB record; passphrase-encrypted export file v2 (PBKDF2 600k iterations) |
| Claim | Used locally to produce a **signature**; the seed itself is **never** put in any instruction or transaction |

The seed never becomes public — only the bearer public key (stored on-chain at
creation) and per-claim signatures (published at claim time) are ever visible.

Server-side guarantees, each covered by tests:

- API request schemas are `strict` — payloads carrying unknown fields
  (e.g. a smuggled `secret`/`seed`) are rejected (shared + web unit tests).
  Only the public bearer key transits the API.
- Claim pages: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`,
  CSP with connect-src restricted to the RPC origins; fragment stripped from
  history immediately after being read (Playwright asserts no request ever
  contains it).
- Structured logs redact secret-shaped keys and never log request bodies on
  claim endpoints; the error reporter redacts before shipping envelopes.

## Program-level protections

Every item is enforced in `programs/ghost_links` and covered in
`tests/ghost_links.test.ts` (run on a real local validator — see the hardening
report):

- signature authorization attacks: recipient substitution, claim-PDA
  substitution, cross-program replay, cross-network replay (genesis hash),
  altered message fields, wrong bearer key, cryptographically invalid
  signature, missing verification instruction, fake verification instruction
  (foreign program in the ed25519 slot), substituted instructions sysvar
- double claim / double refund / claim-after-refund (settlement closes the
  account; a second attempt hits account-not-found)
- signature replay across claim re-creation (nonce-bound message)
- claim after expiry; refund before expiry; mandatory bounded expiry
- duplicate live bearer key / account re-initialization (PDA `init`)
- PDA substitution (`seeds` + `bump` constraints re-derived from stored
  bearer key)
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
  one `setComputeUnitLimit`, then the native Ed25519 verification instruction,
  then exactly one `claim_sol`/`claim_spl` instruction of our program id, claim
  account pinned to the requested PDA, no signers besides the relayer fee
  payer, exactly one required signature.
- Simulates first; enforces compute-unit and fee ceilings; per-IP and
  per-claim rate limits; refuses expired claims.
- Under the signature-bound scheme the sponsored transaction contains only a
  bearer **signature**, never the seed, so the relayer (like the chain) cannot
  redirect the claim. The default wallet-paid flow involves no server at all.
- Local dev key via env var; production requires a KMS-backed signer
  (docs/DEPLOYMENT.md).

## Known residual risks

- **Bearer-instrument reality:** anyone with the link owns the funds until it
  expires. This is inherent to walletless links.
- **Malicious/compromised frontend:** a tampered claim page could sign a
  message binding an attacker's recipient. Mitigations are the usual web
  supply-chain controls (CSP, minimal deps, pinned lockfile, SRI before
  mainnet) — the signature scheme protects the *transport*, not a hostile
  signer. Verify the domain and program id.
- **RPC/network availability**, not integrity: an RPC can censor or delay a
  claim, but can no longer redirect it (the recipient is signed over).
- See docs/THREAT_MODEL.md for the full matrix.
