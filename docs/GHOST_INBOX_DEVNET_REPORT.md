# Looter Inbox devnet report

Date: 2026-07-23 (Australia/Sydney)

## Environment check

- Devnet RPC responded with cluster version `4.2.0-beta.1`.
- Local test wallet: `z3Sty1FiYkmA4cexYEsGe6TZnzTPJwyKCmuPepf2S7M`.
- Wallet balance at check time: `4.034023 SOL`.
- Configured claim program: `3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy`.
- `solana account ... --url devnet` returned `AccountNotFound` for that program.

## Result

The requested end-to-end Inbox verification was not started because the
authoritative settlement program is absent from current devnet. Registering a
handle alone would not make it possible to create or independently verify a
valid Looter Link announcement. Redeploying the program changes external state
and was not inferred from this feature-build request.

No Inbox private key or bearer seed was written to this report or committed.
No devnet transaction signatures were produced.

| Scenario | Result | Signature |
| --- | --- | --- |
| Register new Inbox | Blocked before execution | — |
| Resolve from isolated client | Blocked before execution | — |
| SOL create → announce → scan → claim | Blocked: program account absent | — |
| SPL create → announce → scan → claim | Blocked: program account absent | — |
| Rotate key and resolve latest | Blocked before execution | — |
| Decrypt old announcement after rotation | Blocked before execution | — |

## Required rerun

After an authorized devnet deployment of the unchanged program ID and config:

1. Run the PostgreSQL migration and start the web/API with devnet RPC settings.
2. Use a fresh browser profile to register a new Inbox and export its encrypted recovery file.
3. Use an isolated sender profile for SOL and a configured supported SPL mint.
4. Record creation, announcement acceptance, claim, and rotation signatures.
5. Verify old-key discovery after rotation and new-key resolution for new senders.
6. Confirm no private key or bearer seed appears in network capture, server HTML, or logs.

This report is not a devnet pass and does not support production/mainnet readiness.
