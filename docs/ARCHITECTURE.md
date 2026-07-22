# Architecture

## Components

```
Browser (Next.js client)
 ├─ generates secret, derives commitment, builds+signs transactions
 ├─ IndexedDB vault (AES-GCM) for optional local link recovery
 └─ talks to: Solana RPC (direct) + Ghost Links API (public metadata only)

Next.js route handlers (/api/v1/*)
 ├─ config/tokens: environment-driven metadata
 ├─ prepare: fee quote, blockhash, expected PDA (receives commitment only)
 ├─ register/confirm: store public metadata AFTER verifying on-chain state
 ├─ sponsor: feature-flagged fee-payer relayer (strict template verification)
 └─ PostgreSQL via Drizzle; Redis (optional) for rate limits

Indexer worker (pnpm indexer)
 └─ program logs → events → re-read accounts → upsert DB; cursor + reconcile

ghost_links Anchor program
 ├─ ProtocolConfig PDA ["config"]
 └─ GhostClaim PDA ["ghost-link", commitment] (+ escrow ATA for SPL)
```

## Key decisions

1. **Public claim id = claim PDA address.** The claim page can resolve status
   directly from chain even if the API/database is down (pure-chain mode).
2. **Claim accounts are never closed.** The `init` constraint on the
   commitment-derived PDA makes duplicate commitments and re-initialization
   impossible, and preserves an audit record. Cost: ~0.002 SOL rent per link,
   disclosed in the UI. SPL escrow ATAs *are* closed after settlement (rent
   back to the creator).
3. **Native SOL sentinel** for `asset_mint` is the System Program id
   (`11111111111111111111111111111111`), mirrored as `NATIVE_SOL_SENTINEL` in
   TypeScript. SOL escrow is held as lamports on the claim account itself.
4. **Fee model:** sender pays `amount + fee(bps) + network fee + rent`;
   recipient receives exactly `amount`. Fees transfer to the config fee
   recipient at creation (SOL: lamports; SPL: same token into the recipient's
   ATA).
5. **Chain is the source of truth.** The DB is an index. `register`/`confirm`
   verify account state before writing; the indexer re-reads accounts rather
   than trusting parsed events; reconciliation forces DB status to chain
   status, never the reverse.
6. **Expiry semantics:** claimable while `now <= expires_at`; refundable when
   `now > expires_at`; `expires_at == 0` means never expires and never
   refundable (UI warns loudly).
7. **The SDK encodes instructions manually** (pinned discriminators + minimal
   borsh writer) instead of depending on @coral-xyz/anchor — smaller surface,
   and the Anchor test suite exercises the same builders end-to-end.

## Data flow: create

1. Browser generates secret → commitment → PDA.
2. Browser calls `POST /claims/prepare` (commitment only) for quotes.
3. Browser builds the create instruction (SDK), wallet signs, sends.
4. Browser waits for confirmation **and** verifies the claim account exists.
5. Browser calls `POST /claims/register`; server re-verifies against chain.
6. Optional: secret stored in the encrypted local vault.

## Data flow: claim

1. Page loads; fragment read into memory and stripped from history.
2. Status fetched from `GET /claims/:pda` (chain-first).
3. Secret validated locally (commitment → PDA must equal the claim id).
4. Claim instruction built locally; wallet pays fee, or the relayer sponsors
   (SOL only, feature-flagged).
5. After confirmation, `POST /transactions/confirm` records the signature —
   accepted only if the on-chain account state agrees.

## Indexer

- Poll loop over `getSignaturesForAddress` from a persisted signature cursor
  (oldest-first, page-walked), plus a WS log subscription as a wake signal.
- Events are pointers; every write re-reads the claim account first.
- All writes are idempotent upserts; unique constraints on
  (network, commitment), (network, pda), creation signature.
- Reconciliation pass every 60s re-reads non-final + stale rows.
- Failed transactions advance the cursor but write nothing.
