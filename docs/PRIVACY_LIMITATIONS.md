# Privacy limitations

Ghost Links is honest about what it does and does not protect. Use these
words in product copy; avoid the words in the right column.

| Accurate | Never claim |
|---|---|
| Private claim link | Anonymous transfer |
| Walletless payment link | Untraceable payment |
| One-time bearer claim | Cryptographically unlinkable |
| Recipient address not selected at creation | Invisible / leaves no trace |
| Non-custodial escrow | Mixer |

## What an on-chain observer sees

- The creator's wallet funding a claim PDA, with amount and timestamp.
- The protocol fee payment to the fee recipient.
- The claim transaction: the claim PDA, the revealed secret (spent), the
  recipient address, amount, timestamp.
- Refunds back to the creator.

Therefore: **deposits and withdrawals are linkable** by anyone. The privacy
Ghost Links adds is narrow and real: at creation time no recipient exists
anywhere — on-chain or off — so the sender does not need to know the
recipient's address, and the link bearer decides the destination later.

## What the Ghost Links operator sees

- Public claim metadata (PDA, creator, amounts, status) — the same things the
  chain shows — plus standard web-server metadata (IPs, user agents) subject
  to the logging policy (no request bodies on claim endpoints, no fragments).
- Never: claim secrets, memos, or recovery-vault contents. These exist only
  in users' browsers.

## Browser-side residues and mitigations

- The full link exists wherever the sender shares it (chat apps, email —
  most of which store it in plaintext and may generate link previews;
  consider disabling previews when sharing).
- The claim page strips the fragment from the URL/history on load. Trade-off:
  refreshing the claim page afterwards loses the secret from that tab and the
  visitor must reopen the original link. We chose this deliberately — a
  history entry that outlives the visit is the larger risk.
- External links on claim pages carry `rel="noopener noreferrer"` and the
  whole app sends `Referrer-Policy: no-referrer`, so the claim URL (even
  without its fragment) is never exposed to third-party sites.
- The optional recovery vault is AES-GCM encrypted at rest, but any script
  running with full access to the same origin/profile (e.g. a malicious
  extension) could use it. Clearing site data deletes it.

## Roadmap note

True deposit/withdrawal unlinkability requires different cryptography
(e.g. note-based shielded pools). If that ships, it will be a separate,
clearly-labeled protocol version — v1 will never be marketed as private
beyond what is written here.
