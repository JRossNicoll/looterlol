# Mainnet readiness

The repository is designed to fail closed when configured for `mainnet-beta`.
That does not make an unaudited deployment safe. Production may be enabled only
after every external and operational gate below has evidence and an owner.

## Automated release gate

Run from the exact reviewed commit after producing
`target/deploy/ghost_links.so` with the verifiable build process:

```bash
pnpm install --frozen-lockfile
pnpm audit --prod --audit-level high
pnpm test:unit
cargo test
anchor test
pnpm build
pnpm preflight:mainnet
```

`preflight:mainnet` refuses to pass unless:

- the environment is production and all release-evidence fields are present;
- the Git checkout is clean and matches `MAINNET_RELEASE_COMMIT_SHA`;
- the local program artifact matches `MAINNET_VERIFIABLE_BUILD_SHA256`;
- the RPC reports the Solana mainnet-beta genesis hash;
- the program is executable and owned by the upgradeable loader;
- its live upgrade authority is the expected multisig;
- the config PDA is owned by the program and its admin, treasury, fees,
  deposit bounds, expiry bound, genesis hash, and pause state match the release;
- the on-chain mint allowlist exactly matches the configured list, and every
  mint uses the classic SPL Token program with the reviewed decimals.

Mint freeze authorities are reported as warnings. Each warning needs a written
risk acceptance because an issuer can freeze token accounts independently of
Looter.

## External blockers

- Independent smart-contract and web/SDK audit complete; all critical/high
  findings fixed and retested. Publish the final report at the configured URL.
- Resolve or obtain auditor-approved remediation for the RustSec warnings
  inherited through Anchor/Solana (`RUSTSEC-2025-0141`, `RUSTSEC-2025-0161`,
  and `RUSTSEC-2026-0097`). CI intentionally denies advisory warnings; do not
  add ignores without a dated, scoped risk acceptance from the auditor.
- Fresh mainnet program identity generated and controlled using the documented
  ceremony. Never deploy the committed local/devnet identity.
- Upgrade authority and protocol admin are reviewed multisig vaults. No hot key
  may hold either authority.
- Reproducible/verifiable program build independently reproduced and its hash
  signed by release approvers.
- Legal/compliance decision recorded. `ENABLE_COMPLIANCE_SCREENING` cannot be
  used as a checkbox: the app rejects it because no screening integration is
  currently implemented.
- Sponsored claims remain disabled. They may be enabled only after implementing
  and reviewing a non-exportable KMS/HSM signer; production rejects env-stored
  relayer private keys.

## Operations gate

- Production PostgreSQL and Redis use TLS, least-privilege credentials,
  encryption at rest, tested backups, alerts, and a completed restore drill.
- At least two independently operated mainnet RPC providers are contracted and
  a failover drill has completed. The indexer runs as a singleton per database.
- The edge proxy enforces TLS and overwrites `CLIENT_IP_HEADER`; direct origin
  access is blocked. WAF/edge limits supplement the app's Redis limits.
- Error reporting and structured logs are live without request bodies, claim
  secrets, wallet signatures, or database credentials. Alerts cover RPC lag,
  indexer lag, Redis failures, elevated 5xx rates, treasury changes, program
  upgrades, and multisig proposals.
- Emergency pause, unpause, claim-while-paused, refund-while-paused, RPC
  failover, database restore, and rollback drills have named owners and dated
  evidence.

## Launch sequence

1. Deploy and initialize the program through the multisig, initially paused.
2. Run the preflight with `MAINNET_EXPECTED_PAUSED=true` and archive its output.
3. Deploy the web/API/indexer build by immutable commit and artifact digest.
4. Perform low-value SOL and each-token create/claim/refund canaries.
5. Unpause through the multisig, change the expected pause state to `false`,
   rerun preflight, and archive the output.
6. Start with conservative deposit limits and 24/7 alert coverage. Raise limits
   only through a reviewed multisig proposal after the observation window.

No DNS cutover to `looter.lol` should happen before these gates pass.
