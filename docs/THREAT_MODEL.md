# Threat model

Scope: the v1 hash-commitment escrow, web app, API, indexer, relayer.

> Ghost Links protect the recipient-selection process and allow bearer-style
> claims, but the basic escrow version does not provide cryptographic
> unlinkability between deposits and withdrawals.

| # | Threat | Impact | Mitigations | Residual risk |
|---|---|---|---|---|
| 1 | Stolen claim link | Total loss of that claim | Bearer design is explicit; UI says "treat like cash"; expirations bound exposure; no public link directory | High if link leaks — inherent to bearer instruments |
| 2 | Browser history exposure | Link recoverable from history DB | Secret lives in the fragment and is stripped via `history.replaceState` immediately on claim-page load; `no-store` caching | Sender's own address bar/history before first open; OS-level history sync |
| 3 | Clipboard exposure | Clipboard managers/sync capture the link | User-initiated copy only; guidance in UI | High on shared machines — documented |
| 4 | Screenshot / QR leakage | Anyone scanning claims | QR screen warns explicitly; QR rendered client-side only | User behavior |
| 5 | Malicious browser extension | Can read page memory incl. secret | CSP limits injection vectors; no third-party scripts at all | Extensions with full DOM access can't be stopped — documented |
| 6 | Server compromise | Attacker controls API/DB | Server never holds secrets or escrow keys; registration is chain-verified so forged rows can't move funds; DB has no secret column | Metadata exposure (creator addresses, amounts); availability |
| 7 | RPC provider observation | RPC sees claim tx incl. secret pre-broadcast | Documented; users may set their own RPC; v2 signature-bound claims planned | Front-run window between submission and confirmation |
| 8 | Timing/amount correlation | Deposits linkable to claims by observation | None in v1 — explicitly out of scope, stated on the home page, /security and here | High — do not market otherwise |
| 9 | Frontend supply-chain attack | Malicious JS exfiltrates secrets | Minimal dependency set; no analytics/third-party scripts; CSP `connect-src` allowlist; pinned lockfile; CI audit + secret scan | npm ecosystem risk remains; consider SRI + reproducible builds pre-mainnet |
| 10 | Relayer compromise | Attacker signs with fee-payer key | Relayer key funds fees only; strict template check + simulation caps; cannot touch escrow | Fee-budget drain of the relayer wallet |
| 11 | Database compromise | Read/write claim metadata | No secrets stored; chain-verified writes; unique constraints stop duplicates; reconciliation restores truth from chain | Metadata privacy |
| 12 | Program upgrade-authority compromise | Malicious program upgrade could steal escrow | Localnet: dev key. Mainnet requirement: multisig authority, audit before deploy, published verifiable build; consider eventual authority burn | Strongest trust assumption in the system — prominently documented |
| 13 | Token mint quirks (freeze/transfer-fee/Token-2022) | Escrow could be frozen or short-pay | On-chain mint allowlist (admin-gated); Token-2022 rejected wholesale in v1; `transfer_checked` with exact amounts; escrow balance asserted before settlement | Allowlisted mints with freeze authority can still freeze — vet before listing |
| 14 | Lost secrets | Funds stuck until expiry | Encrypted local vault (opt-in), passphrase-protected export/import, refund path after expiry; "never expires" warned as unrefundable | Permanent loss for lost never-expiring links |
| 15 | Fake frontend domains / phishing | Users deposit via attacker UI or paste links into fake claim pages | Program address displayed prominently; docs tell users to verify domain + program id; wallet tx preview shows the real program | User vigilance; register lookalike domains defensively |
| 16 | Guessing secrets | Brute-force a claim | 256-bit CSPRNG secrets; commitment domain-separated; no near-miss oracle (uniform errors; the only oracle is tx failure) | Negligible |
| 17 | Malicious recipient account (SOL) | Claim into a program-owned account, breaking invariants | Recipient constrained to system-owned accounts; recipient ≠ claim account | Claimer's own choice of destination |
| 18 | Reorg / confirmation rollback | DB shows claimed when chain rolled back | Indexer records at confirmed level, reconciles against live account state; UI links to explorer | Brief inconsistency windows |

## Abuse considerations

Deposit bounds, asset allowlist, per-IP rate limits, and compliance-screening
hooks (`ENABLE_COMPLIANCE_SCREENING`, off in local dev) reduce bulk abuse.
None of these are claimed to eliminate abuse. Abuse contact is published in
the footer. There is deliberately no public directory or enumeration endpoint
for claim links, and memos never leave the sender's browser.
