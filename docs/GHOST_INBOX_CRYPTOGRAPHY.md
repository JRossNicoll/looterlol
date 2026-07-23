# Looter Inbox cryptography

## Selected implementation

The browser implementation uses direct dependencies from the maintained Noble
suite: `@noble/curves` for X25519, `@noble/hashes` for HKDF-SHA-256, and
`@noble/ciphers` for XChaCha20-Poly1305. Random 32-byte private keys and 24-byte
nonces come from `crypto.getRandomValues`. No wallet seed derivation or custom
curve arithmetic is used.

## Envelope v1

For each delivery the sender generates a fresh ephemeral X25519 keypair and
computes `shared = X25519(ephemeralPrivate, recipientPublic)`. The 32-byte AEAD
key is:

```text
HKDF-SHA-256(
  ikm = shared,
  salt = SHA-256(canonical associated data),
  info = UTF8("ghost-inbox-envelope-key-v1"),
  length = 32
)
```

The view tag is the first 8 bytes of:

```text
HMAC-SHA-256(shared, UTF8("ghost-inbox-view-tag-v1") || ephemeralPublicKey)
```

The payload is canonical UTF-8 JSON encrypted with XChaCha20-Poly1305 using a
fresh 24-byte nonce and the complete canonical associated-data bytes. The AAD
is a length-prefixed encoding of:

```text
ghost-inbox-envelope-v1
network genesis hash
Ghost Links program ID
claim PDA
creation transaction signature
ephemeral public key
key version
```

Length-prefixing prevents field-boundary ambiguity. Every decoded payload is
strictly validated and cross-checked against AAD and live chain state. Altering
any bound field, nonce, ciphertext, or key causes authentication failure.

## Registration v1

Wallets sign a deterministic length-prefixed UTF-8 message containing the
fixed `ghost-inbox-register-v1` domain, network genesis hash, application
origin, normalized handle, owner wallet, Inbox public key, key version, nonce,
issued-at, and expiry. The server reconstructs the exact bytes, verifies the
Ed25519 signature, checks origin/network/time, atomically consumes a stored
nonce hash, and applies uniqueness and monotonic-version constraints.

The fixed legacy-looking domains are compatibility identifiers. Public copy
uses Looter Inbox.

## Key storage and recovery

Inbox private keys exist only in browser memory and encrypted IndexedDB. Local
records are AES-256-GCM encrypted under a non-extractable browser-generated
key. Recovery files contain all active and retired Inbox private keys encrypted
with a passphrase-derived PBKDF2-SHA-256 key (600,000 iterations) and
AES-256-GCM. Losing every copy of those private keys makes old and future
announcements for those versions unreadable.
