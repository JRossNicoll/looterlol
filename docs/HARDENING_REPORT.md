# Looter — hardening phase report

Internal program, SDK, and protocol identifiers in this historical report may
retain the legacy Ghost Links name for devnet compatibility.

Date: 2026-07-23. This report covers the six hardening items and captures the
**actual** results of running the real Solana, database, and browser suites.
It deliberately does **not** call the system production-ready or mainnet-ready.

## 1. Signature-bound bearer claims (replaces hashlock)

The hash-preimage claim scheme is gone. Claims are now authorized by an
Ed25519 signature from a per-claim bearer keypair:

- Creation generates a fresh Ed25519 keypair in the browser; the private seed
  lives only in the URL fragment, the public key is stored on-chain, and the
  claim PDA is derived from the public key (`["ghost-link", bearer_pubkey]`).
- Claiming signs a canonical message —
  `"ghost-links-claim-v1" || genesis_hash || program_id || claim_pda ||
   recipient || nonce (u64 LE) || expires_at (i64 LE)` — and includes the
  native Ed25519 program's verification instruction.
- The program reads the **instructions sysvar** (via the checked loader, with
  the sysvar address also pinned by an `address =` constraint) and verifies the
  preceding instruction is the real ed25519 program, single-signature, with the
  claim's bearer key and a byte-identical message, and that all three ed25519
  data references point at that instruction (no cross-instruction indirection).

Because only a signature — never the seed — appears on-chain, an observer
(including a malicious RPC) cannot redirect a claim. Raw-secret claim
instructions were removed from the program, SDK, frontend, and vault; the
cross-language test vectors were regenerated (`bearer-claims.json`, with
signatures verified by `ed25519-dalek` in Rust).

## 2. No-expiration links removed

`create_*` requires `expires_at > now` and `expires_at - now <=
max_claim_lifetime_seconds` (config default 30 days, on-chain hard cap 366
days). There is no "never" option in the program, SDK, API, or UI. Every
unclaimed transfer therefore becomes refundable after expiry — proven by
`expiry_is_mandatory_and_bounded` (Rust) and the localnet refund tests.

## 3. Account storage / rent (see docs/ACCOUNT_STORAGE.md)

- Claim account is exactly **146 bytes** (asserted by a unit test).
- Rent ≈ **0.00191 SOL** (claim) / **0.00204 SOL** (SPL escrow ATA).
- **Fully recoverable**: every settlement path (`claim_*`, `refund_*`) closes
  the claim account with `close = creator`; SPL escrow ATAs are closed with
  `token::close_account`. Localnet tests assert the exact lamport deltas —
  recipient gets exactly the amount, creator gets the rent back.
- **No unbounded state growth**: on-chain footprint is bounded by currently
  unsettled claims, not cumulative. Replay safety comes from per-claim keys +
  nonce-bound signatures, not from retaining spent accounts.

## 4. Real Anchor integration suite

Toolchain (WSL2 Ubuntu): **Solana CLI 2.1.21**, **Anchor CLI 0.31.1**, host
**rustc 1.85.1** (BPF toolchain rust 1.79). Transitive dependencies were pinned
so the 1.79 BPF cargo can parse all manifests (see LOCAL_DEVELOPMENT.md).

```
anchor build     → target/deploy/ghost_links.so + target/idl/ghost_links.json
                   program id 3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy
cargo test       → 8 passed; 0 failed  (vectors, ed25519 layout, expiry, size)
anchor test      → 23 passed; 0 failed  (real local validator)
```

The 23 localnet tests prove, with real transactions: SOL create/claim/refund,
SPL create/claim/refund, exact delivered amounts, exact protocol fees, account
closure with rent to creator, mandatory bounded expiry, and the full
authorization-attack matrix — recipient substitution, claim-PDA substitution,
cross-program replay, cross-network (genesis) replay, altered message fields,
wrong bearer key, cryptographically invalid signature, missing verification
instruction, fake verification instruction (foreign program), substituted
instructions sysvar, signature replay across re-creation, double claim/refund,
mint substitution, escrow-account substitution, fee-recipient substitution,
overflow.

## 5. SDK-versus-IDL drift test

`scripts/sync-idl.sh` copies the generated `target/idl/ghost_links.json` into
`packages/sdk/idl/`. `packages/sdk/test/idl-drift.test.ts` verifies every SDK
instruction/account discriminator, the `GhostClaim`/`ProtocolConfig` field
order, and the `claim_sol` account ordering against that IDL. Result:
**21 passed; 0 failed**. CI runs it right after `anchor build`.

## 6. Real database test

Real PostgreSQL 16.14. `drizzle-kit migrate` applied the generated migration
(3 tables: `claims`, `indexer_cursors`, `supported_tokens`). Integration suite
`test/db/constraints.integration.test.ts`: **7 passed; 0 failed** — unique
bearer-key / PDA / creation-signature constraints, idempotent indexer replay,
cursor persistence + recovery, and settlement reconciliation. CI runs this in a
dedicated Postgres-service job.

## 7. Devnet verification

Deployed with a **freshly generated** program keypair (never the committed
localnet key) to Solana devnet.

- Program id: **`FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc`**
- Deploy signature: `3D39FYJ9qzsUdzr7F3PLqnUSao52NHhr3wH9maRZ8Z4wmsBJwedErJCGGQfjGxatNybwuToDTNJCDeo5SJurLzHY`
- Deployer/admin: `z3Sty1FiYkmA4cexYEsGe6TZnzTPJwyKCmuPepf2S7M`
- Devnet genesis hash pinned in config: `ce59db5080fc2c6d3bcf7ca90712d3c2e5e6c28f27f0dfbb9953bdb0894c03ab`
- init_config signature: `3bpMU54UmsH5Xm56Cu5UUWpYWPhAbdnp71W69v2hx27PptEwm2CtFucy9B3KYQET9ShZd9tFKAgTR8AyMckKyHnW`

Real transaction flows (keypair-driven; exact amounts and account closure
verified against chain state):

| Flow | Escrow PDA | Signatures | Result |
|---|---|---|---|
| SOL create → claim | `DNPjVcD1C2YCcQyJHyMJmu9ZwVeZTymHZPnejBVTxQiM` | create `3eEnxTKQDng…gJaVYv`, claim `5EenPSBCJDY…HjYRh` | delivered 5,000,000 / 5,000,000 lamports; account closed |
| SOL create → refund (after expiry) | `2QfGj5e26b3GTjid8VJbcgwArRHTWv4WRWZXzKZ71wRS` | create `kL3tXEF3JdE…UxMt`, refund `rbz8vjQWvVB…GbUr` | refunded; account closed |
| SPL create → claim | `EvHrcKLfTuvczuHZQZ6XF6JtkWZVGGue1UoxJD5aqE3C` (mint `2uD4q7s1JjnQ6fDyW62LodP5oae88iQrREodGGx8Jkci`) | create `5zxTgComoXv…fWm6J`, claim `3wgHSFe2UrS…MdoSa` | delivered 10,000,000 / 10,000,000 tokens; escrow closed |

**Wallet testing note (honest scope):** the flows above were driven by a
keypair signer and exercise the exact instructions Phantom/Backpack would
sign. Interactive testing with the real Phantom and Backpack browser
extensions cannot be automated headlessly and is a **manual step** — run the
web app against this devnet program id (`NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID`)
and connect each wallet. That manual pass was **not** performed in this
automated run and remains outstanding.

## Test totals (final)

| Suite | Result |
|---|---|
| `@ghost-links/shared` (Vitest) | 20 passed |
| `@ghost-links/sdk` (Vitest, incl. IDL drift) | 21 passed |
| `@ghost-links/web` unit (Vitest) | 12 passed (+7 DB tests, run in the DB job) |
| DB integration (real Postgres) | 7 passed |
| Rust host (`cargo test`) | 8 passed |
| Anchor localnet (`anchor test`) | 23 passed |
| Playwright e2e (desktop + mobile) | 17 passed, 1 skipped |

## Security changes completed

- Front-running-resistant signature-bound claims (recipient bound in the signed
  message; seed never on-chain).
- Mandatory bounded expiry; no permanently-trappable funds.
- Full account closure on settlement; rent returned; no unbounded state growth.
- Cross-network replay protection via genesis-hash binding (immutable in config).
- Instructions-sysvar verification hardened against fake/substituted
  verification instructions and cross-instruction indirection.
- Relayer template updated to require the ed25519 verification instruction;
  sponsored transactions carry signatures, never seeds.

## Remaining audit requirements (before any mainnet consideration)

- Independent third-party security audit of the program, with emphasis on the
  ed25519 instructions-sysvar verification and the CPI/close flows.
- Formal review of the fee/rent arithmetic and all `close` destinations.
- Verifiable (reproducible) build published; upgrade authority set to a
  multisig; genesis hash cross-checked for mainnet.
- Frontend supply-chain review (SRI, dependency provenance) — the signature
  scheme secures transport, not a malicious signer.

## Exact unresolved risks

- **Malicious/compromised frontend** can still sign a claim binding an
  attacker's recipient — the signature scheme does not protect against a hostile
  signer. Mitigation is web supply-chain hardening, not cryptography.
- **Bearer-instrument exposure**: anyone with the link can claim until expiry.
- **RPC censorship** (not redirection) remains possible.
- **Allowlisted SPL mints with freeze/transfer-fee authorities** can still
  freeze or short-pay escrow; vet mints before listing. Token-2022 is rejected.
- **No cryptographic deposit/withdrawal unlinkability** — unchanged; on-chain
  activity is fully visible.
- **Program upgrade authority** is the strongest trust assumption; it is a dev
  key until a multisig is configured for production.
