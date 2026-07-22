# @ghost-links/sdk

TypeScript SDK for the ghost_links program. Framework-free (no React, no
@coral-xyz/anchor); depends only on `@solana/web3.js`, `@solana/spl-token`
and `@ghost-links/shared`.

```bash
pnpm add @ghost-links/sdk @solana/web3.js
```

## Client

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { GhostLinksClient } from "@ghost-links/sdk";

const client = new GhostLinksClient({
  connection: new Connection("https://api.devnet.solana.com"),
  programId: new PublicKey("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy"),
  network: "devnet",
  appOrigin: "https://app.example.com", // optional: enables claimUrl output
});

// CREATE — generates the secret locally; nothing leaves the process
const prepared = await client.createSolClaim({
  amountLamports: 500_000_000n,
  expiresAt: BigInt(Math.floor(Date.now() / 1000) + 86_400), // 0n = never
  creator: wallet.publicKey,
});
prepared.claimUrl;     // https://app.example.com/claim/<pda>#<secret>
prepared.transaction;  // unsigned Transaction — sign with the creator wallet
prepared.protocolFee;  // bigint quote

// CLAIM (bearer — the seed signs a recipient-bound message locally;
// the SDK emits [ed25519 verify, claim] and never puts the seed on-chain)
const tx = await client.buildClaimSolTransaction({ secret, recipient });

// REFUND (creator-signed, after expiry)
const refundTx = await client.buildRefundSolTransaction({ bearerPubkey, creator });

// READ
const claim = await client.getClaim(claimPda);       // decoded account or null
const config = await client.getConfig();             // on-chain ProtocolConfig
```

SPL variants: `createSplClaim`, `buildClaimSplTransaction`,
`buildRefundSplTransaction` — same shapes plus `mint` /
`recipientTokenAccount` where applicable. Amounts are always raw units
(bigint); convert with `uiToRaw`/`rawToUi` from `@ghost-links/shared`.

## Primitives

```ts
generateSecret(): ClaimSecret                    // 32 CSPRNG bytes (bearer seed)
generateNonce(): bigint                          // non-zero u64 per-claim nonce
deriveBearerKeypair(seed) / deriveBearerPubkey(seed)  // Ed25519 from the seed
buildClaimMessage({genesisHash, programId, claimPda, recipient, nonce, expiresAt})
signClaimMessage(seed, message)                  // detached Ed25519 signature
ed25519VerifyInstruction({bearerPubkey, message, signature})  // native precompile ix
encodeSecret(secret) / decodeSecret(str)         // base64url, length-checked
deriveClaimPda(bearerPubkey, programId)          // ["ghost-link", bearerPubkey]
deriveConfigPda(programId)                       // ["config"]
createClaimUrl(origin, publicId, secret)
parseClaimUrl(url)   // { publicClaimId, secret | null } — null on stripped fragments
decodeGhostClaim(bytes) / decodeProtocolConfig(bytes)
```

The high-level `buildClaim*Transaction` helpers do the message-building and
signing for you; the primitives are exposed for callers composing custom
transactions (e.g. the relayer path).

Instruction-level builders (`createSolClaimInstruction`, `claimSolInstruction`,
`refundSolInstruction`, SPL variants, and the admin instructions) are exported
for callers composing their own transactions.

## Branded types

`Lamports`, `RawTokenAmount`, `UiAmount`, `UnixSeconds`, `Commitment`,
`ClaimSecret`, `EncodedSecret`, `PublicClaimId` — thin brands over
bigint/number/string/Uint8Array that stop unit-confusion bugs at compile
time. Constructors (`lamports()`, `unixSeconds()`, …) validate at runtime.

## Handling secrets responsibly

- Never send `secret`/`encodedSecret` to any server, logger, or analytics.
- Never place the encoded secret anywhere in a URL except the fragment.
- `PreparedClaim.secret` is the only copy — if you drop it before the user
  saved the link, the funds are locked until expiry.

## Compatibility

The SDK pins the Anchor instruction/account discriminators of program
version 1 and verifies them in its test suite. A program interface change
requires a coordinated SDK release.
