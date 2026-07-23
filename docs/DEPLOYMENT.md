# Deployment

## Environments

| Stage | Cluster | Program authority | Relayer key | Gate |
|---|---|---|---|---|
| 1 | Local validator | committed dev keypair | env var (dev key) | — |
| 2 | Devnet | dev/team keypair | env var (dev key) | CI green |
| 3 | Mainnet-beta | **multisig (e.g. Squads), mandatory** | **KMS-backed signer, mandatory** | **external audit, mandatory** |

### Deployed program ids

| Cluster | Program id |
|---|---|
| Localnet (committed dev keypair) | `3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy` |
| Devnet (fresh keypair, hardening verification) | `FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc` |

The devnet id was generated fresh for this deployment — the committed localnet
keypair is never deployed beyond localnet.

## Program deployment

### Devnet

```bash
solana config set --url devnet
solana-keygen new -o ~/.config/solana/devnet-deployer.json   # fund it
mkdir -p target/deploy
cp programs/ghost_links/keys/ghost_links-dev-keypair.json target/deploy/ghost_links-keypair.json
anchor build
anchor deploy --provider.cluster devnet
GHOST_LINK_FEE_RECIPIENT=<pubkey> pnpm --filter @ghost-links/web init:config
```

Update `.env`: `NEXT_PUBLIC_SOLANA_NETWORK=devnet`, devnet RPC URLs, devnet
USDC mint in `SUPPORTED_SPL_TOKENS`.

### Mainnet-beta (only after audit)

1. Generate a **fresh** program keypair on an air-gapped machine; never reuse
   the committed dev key. Update `declare_id!`, `Anchor.toml`, `.env`,
   regenerate vectors (`pnpm gen:vectors`) and run the full test matrix.
2. `anchor build --verifiable` and publish the build hash.
3. Deploy with a funded deployer, then **immediately** transfer upgrade
   authority to the multisig:
   `solana program set-upgrade-authority <PROGRAM_ID> --new-upgrade-authority <MULTISIG>`.
4. Have the multisig vault execute the SDK's `initializeConfigInstruction`
   directly so the config admin is the multisig from the first transaction.
   Do **not** run `init:config` with a hot key on mainnet. Initialization pins
   the mainnet **genesis hash** into the config account;
   verify it matches `solana genesis-hash` for mainnet-beta. This value is
   immutable and anchors cross-network replay protection for claims.
5. Verify: `solana program show <PROGRAM_ID>` must list the multisig as
   authority. The web UI displays the program id; cross-check explorers.
6. Populate every `MAINNET_*` release-evidence variable and run
   `pnpm preflight:mainnet`. It verifies the reviewed commit, program artifact,
   cluster, authorities, config, and mint allowlist against live mainnet state.
7. Consider burning the upgrade authority once the program is stable (this
   requires a corresponding immutable-authority preflight policy change).

The upgrade authority is the strongest trust assumption in the system
(see THREAT_MODEL.md #12). It must never be a hot wallet in production.

## Web app

Any Node 22 host works (Vercel, Fly, containers):

```bash
pnpm install --frozen-lockfile
pnpm build:packages
pnpm --filter @ghost-links/web build
pnpm --filter @ghost-links/web start
```

- Run `pnpm db:migrate` against the production PostgreSQL before first boot.
- Run the indexer (`pnpm indexer`) as one singleton worker process.
- Set `REDIS_URL`; mainnet API routes fail closed with 503 when distributed
  rate limiting is unavailable.
- Set `CLIENT_IP_HEADER` to the one header your edge proxy overwrites. Never
  expose the app directly while trusting a client-supplied forwarding header.
- Configure `SENTRY_DSN`, `LOG_LEVEL=info`.

## Relayer key management (production)

`RELAYER_LOCAL_KEYPAIR` is for local development only. In production the
signing call in `apps/web/src/lib/relayer.ts` (`relayerKeypair()`) is the
single integration point to replace with a KMS/HSM signer (AWS KMS ed25519,
GCP KMS, or Turnkey-style signing service): keep the private key
non-exportable, fund the fee wallet with a small float, alert on balance
drops, and rate-limit at the edge in addition to app limits.

## Checklists

The authoritative release gate and launch sequence are in
[`MAINNET_READINESS.md`](MAINNET_READINESS.md).

Pre-devnet: CI green (all five jobs) · `anchor test` green · `.env` has no
real secrets · program id consistent across `declare_id!`/Anchor.toml/env.

Pre-mainnet: external audit completed and findings resolved · multisig
authority verified on-chain · verifiable build hash published · fee recipient
is a treasury (not a hot wallet) · relayer disabled or KMS-backed ·
compliance hooks decision documented · incident-response runbook +
emergency-pause drill (pause blocks deposits only — verify claims/refunds
still work while paused).
