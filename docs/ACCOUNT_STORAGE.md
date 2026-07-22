# Account storage, rent, and state growth

This document answers the hardening review's questions about permanent
account storage precisely.

## Claim account allocation size

`GhostClaim` (programs/ghost_links/src/state.rs) serialized layout:

| Field | Type | Bytes |
|---|---|---|
| (Anchor discriminator) | — | 8 |
| version | u8 | 1 |
| creator | Pubkey | 32 |
| asset_mint | Pubkey | 32 |
| bearer_pubkey | Pubkey | 32 |
| nonce | u64 | 8 |
| amount | u64 | 8 |
| protocol_fee | u64 | 8 |
| created_at | i64 | 8 |
| expires_at | i64 | 8 |
| bump | u8 | 1 |
| **Total** | | **146 bytes** |

Asserted in a unit test (`claim_account_size_is_documented`) so it can never
drift silently.

For SPL claims there is additionally one escrow associated token account
(165 bytes, the standard SPL token account size), created at deposit.

## Rent paid per claim

Solana rent-exemption is `(128 + data_len) * lamports_per_byte_year * 2` at
current parameters (`lamports_per_byte_year = 3480`, 2-year minimum):

- Claim account (146 bytes): `(128 + 146) * 3480 * 2 = 1,906,560` lamports
  ≈ **0.001907 SOL**.
- SPL escrow ATA (165 bytes): `(128 + 165) * 3480 * 2 = 2,039,280` lamports
  ≈ **0.002039 SOL** (SPL claims only).

(Exact lamports are whatever `Rent::minimum_balance` returns on the target
cluster; the integration test reads the real value rather than hard-coding it.)

## Is that rent permanently unrecoverable?

**No — this is the key change in the hardening phase.** In the current design
every claim account is fully **closed** on settlement:

- `claim_sol` / `claim_spl` / `refund_sol` / `refund_spl` all carry Anchor's
  `close = creator` constraint on the claim account. When the instruction
  succeeds, the account is deallocated and **all** its lamports — the escrowed
  amount plus the ~0.0019 SOL rent — are returned (amount to the recipient on
  claim, everything to the creator on refund; rent always to the creator).
- SPL escrow ATAs are explicitly closed via `token::close_account` with the
  creator as the rent destination.

The integration test `create → claim ... rent to creator` and the refund
tests assert the exact lamport deltas: the recipient receives exactly the
deposited amount, and the creator receives exactly the rent back.

The only lamports that leave the sender permanently are the protocol fee
(intended) and the network transaction fees (unavoidable).

## Long-term state-growth implications

Because accounts are closed at settlement, the program's on-chain footprint is
bounded by the number of **currently unsettled** claims, not the cumulative
number ever created. A claim that is never claimed still expires (mandatory
expiry, ≤ 30 days by default) and can then be refunded, which closes it.
There is therefore no unbounded ledger-state growth attributable to this
program, and no accumulation of dust accounts.

### How replay protection survives account closure

The previous (retired) design kept accounts open forever specifically to
prevent commitment/secret reuse. The signature-bound design does not need
that:

- Each claim has its own Ed25519 bearer key, and the claim PDA is derived
  from that public key. Re-creating a claim at the same PDA requires the
  original creator to fund a brand-new deposit.
- The authorization signature covers a per-claim `nonce` (plus `expires_at`,
  recipient, PDA, program id and genesis hash). A signature captured from a
  settled claim cannot authorize a newly-created claim at the same PDA,
  because the new claim issues a fresh random nonce (and new expiry) that the
  old signature does not cover. The integration test
  `signature replay: settled claim ... recreated claim needs a fresh signature`
  demonstrates exactly this.

So the system gets replay safety from cryptographic binding, not from
retaining spent accounts — closure is safe.

### Considered alternative: compact nullifier

A nullifier/marker account (keeping a tiny "spent" record after closing the
escrow) was considered and deemed unnecessary here: the nonce-bound signature
already prevents replay without retaining any per-claim state. Reintroducing a
persistent nullifier would bring back exactly the unbounded-growth problem
this change eliminates. It would only be needed if the PDA seed stopped being
unique per bearer key, which it is not.
