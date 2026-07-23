# Looter Inbox privacy limitations

Looter Inbox removes the need to reveal a recipient's ordinary wallet address
to a sender and encrypts claim details to a recipient-held key. It is not a
mixer, a zero-knowledge anonymity pool, or a guarantee of unlinkability.

The service sees Inbox registrations and handle lookups. It also sees the
global ciphertext feed, public claim PDAs and creation signatures, timestamps,
request IP metadata, and normal operational metadata. Announcements contain no
handle, recipient wallet, Inbox ID, public Inbox key, plaintext amount, token,
note, destination wallet, or bearer seed. The service should not learn which
records a recipient can decrypt because clients scan the same global feed.

A sender knows which Inbox was paid and may retain the bearer seed. Solana
observers see claim creation and eventual settlement. Timing, amount, RPC, and
network metadata can correlate those events. Reusing a destination wallet can
link payments. A compromised browser can expose Inbox keys and decrypted
claims. Loss of the Inbox keys prevents decryption. Revocation does not cancel
or destroy already-funded claims.
