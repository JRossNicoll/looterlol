# REST API v1

Base path: `/api/v1`. JSON only. All responses carry `Cache-Control:
no-store`. Errors are `{ "error": string }` with 4xx/5xx status — sanitized,
no stack traces. All endpoints are rate-limited per IP (429 on excess).

**No endpoint accepts a claim secret.** Mutating endpoints use strict schemas
that reject unknown fields, and registration state is verified against the
chain — the API cannot be used to forge claim state.

## GET /config

Public configuration.

```json
{
  "network": "devnet",
  "programId": "3tcaW…VjHy",
  "protocolFeeBps": 25,
  "feeRecipient": "…",
  "minSolLamports": "1000000",
  "maxSolLamports": "100000000000",
  "sponsoredClaimsEnabled": false,
  "explorerUrl": "https://explorer.solana.com",
  "relayerPubkey": null
}
```

## GET /tokens

`{ "tokens": TokenInfo[] }` — SOL plus the environment-configured SPL
allowlist (`mint`, `symbol`, `decimals`, `tokenProgram`, …).

## POST /claims/prepare

Transaction-building metadata. Body:
`{ network, asset: "SOL" | mint, amountRaw, expiration: "1h"|"24h"|"7d"|"30d", creator, bearerPubkey }`
(bearerPubkey = base58 Ed25519 public key; the private seed must never be sent).

Returns `{ expectedPda, protocolFeeBps, protocolFee, totalDebit, expiresAt,
blockhash, lastValidBlockHeight, feeRecipient, token }`.
400 on invalid asset/amount/expiration.

## POST /claims/register

Registers public metadata after a deposit. Body:
`{ network, publicId, bearerPubkey, creator, assetMint, amountRaw, expiresAt, creationSignature }`.

The server loads the claim account from chain and rejects (422) any mismatch
of bearer key, creator, mint, amount, or expiry — client values are never
trusted. 201 on success; 202 in pure-chain mode (no database).

## GET /claims/:publicId

Chain-first claim status (the DB only contributes stored signatures):

```json
{
  "publicId": "…", "network": "devnet", "status": "created",
  "assetMint": "111…111", "isNativeSol": true,
  "amountRaw": "1500000000", "tokenDecimals": 9, "tokenSymbol": "SOL",
  "createdAt": 1750000000, "expiresAt": 1750086400,
  "creator": "…", "claimSignature": null, "refundSignature": null
}
```

404 if the claim account does not exist. Responses are shape-identical for
all claims — no oracle beyond on-chain reality.

## GET /wallets/:address/claims

`{ claims: [...], degraded: boolean }` — claims created by the wallet,
newest first (max 200). `degraded: true` when no database is configured.

## POST /transactions/confirm

`{ network, signature, publicId, kind: "create"|"claim"|"refund" }`.
Records the signature only if the on-chain account state already reflects
the asserted transition (409 otherwise).

## POST /claims/sponsor  (feature-flagged)

404 unless `ENABLE_SPONSORED_CLAIMS=true`. Body:
`{ publicId, transaction }` — base64 legacy transaction with the relayer as
fee payer. The relayer verifies a strict [ed25519 verify, claim] template, simulates
within compute/fee caps, signs as fee payer only, submits, and returns
`{ signature }`. Additional per-IP and per-claim hourly limits apply.
