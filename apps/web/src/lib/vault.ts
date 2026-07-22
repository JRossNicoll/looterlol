"use client";

import { decodeSecret, encodeSecret, toBase64Url, fromBase64Url } from "@ghost-links/shared";
import type { ClaimSecret } from "@ghost-links/shared";

/**
 * Local link-recovery vault.
 *
 * Claim secrets exist only in the creator's browser. With the user's explicit
 * consent we keep an AES-GCM-encrypted copy in IndexedDB so the dashboard can
 * re-surface a link. The AES key is generated locally, never leaves the
 * browser, and is stored (non-extractable where possible) alongside the data.
 * Clearing browser data destroys the vault — the UI warns about this.
 *
 * Export/import produces a versioned, passphrase-encrypted file (PBKDF2 +
 * AES-GCM) so users can move links between browsers.
 */

const DB_NAME = "ghost-links-vault";
const DB_VERSION = 1;
const STORE_SECRETS = "secrets";
const STORE_KEYS = "keys";
// v2: stored 32 bytes are the Ed25519 bearer SEED (signature-bound claims).
// v1 exports carried hash-preimage secrets for the retired scheme and are
// rejected on import with a clear error.
const EXPORT_VERSION = 2;
const PBKDF2_ITERATIONS = 600_000;

export interface VaultRecord {
  publicId: string;
  createdAt: number;
  network: string;
  /** Optional short memo, never sent to any server. */
  memo?: string;
}

interface StoredSecret extends VaultRecord {
  iv: number[];
  ciphertext: number[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SECRETS)) {
        db.createObjectStore(STORE_SECRETS, { keyPath: "publicId" });
      }
      if (!db.objectStoreNames.contains(STORE_KEYS)) {
        db.createObjectStore(STORE_KEYS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getVaultKey(): Promise<CryptoKey> {
  const db = await openDb();
  const existing = await tx<CryptoKey | undefined>(db, STORE_KEYS, "readonly", (s) =>
    s.get("vault-key"),
  );
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await tx(db, STORE_KEYS, "readwrite", (s) => s.put(key, "vault-key"));
  return key;
}

export async function vaultStore(
  record: VaultRecord,
  secret: ClaimSecret,
): Promise<void> {
  const key = await getVaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, secret);
  const stored: StoredSecret = {
    ...record,
    iv: Array.from(iv),
    ciphertext: Array.from(new Uint8Array(ciphertext)),
  };
  const db = await openDb();
  await tx(db, STORE_SECRETS, "readwrite", (s) => s.put(stored));
}

export async function vaultGet(publicId: string): Promise<ClaimSecret | null> {
  const db = await openDb();
  const stored = await tx<StoredSecret | undefined>(db, STORE_SECRETS, "readonly", (s) =>
    s.get(publicId),
  );
  if (!stored) return null;
  try {
    const key = await getVaultKey();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Uint8Array.from(stored.iv) },
      key,
      Uint8Array.from(stored.ciphertext),
    );
    return new Uint8Array(plain) as ClaimSecret;
  } catch {
    return null;
  }
}

export async function vaultList(): Promise<VaultRecord[]> {
  const db = await openDb();
  const all = await tx<StoredSecret[]>(db, STORE_SECRETS, "readonly", (s) => s.getAll());
  return all.map(({ iv: _iv, ciphertext: _c, ...record }) => record);
}

export async function vaultDelete(publicId: string): Promise<void> {
  const db = await openDb();
  await tx(db, STORE_SECRETS, "readwrite", (s) => s.delete(publicId));
}

// ── Encrypted recovery file ──────────────────────────────────────────────────

interface ExportFile {
  version: number;
  kdf: { name: "PBKDF2"; iterations: number; salt: string; hash: "SHA-256" };
  cipher: { name: "AES-GCM"; iv: string };
  /** base64url AES-GCM ciphertext of the JSON payload. */
  data: string;
}

interface ExportPayload {
  records: (VaultRecord & { encodedSecret: string })[];
}

async function deriveExportKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", iterations: PBKDF2_ITERATIONS, salt, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function vaultExport(passphrase: string): Promise<string> {
  if (passphrase.length < 8) throw new Error("passphrase must be at least 8 characters");
  const db = await openDb();
  const all = await tx<StoredSecret[]>(db, STORE_SECRETS, "readonly", (s) => s.getAll());
  const records: ExportPayload["records"] = [];
  for (const stored of all) {
    const secret = await vaultGet(stored.publicId);
    if (!secret) continue;
    const { iv: _iv, ciphertext: _c, ...record } = stored;
    records.push({ ...record, encodedSecret: encodeSecret(secret) });
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveExportKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify({ records } satisfies ExportPayload));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const file: ExportFile = {
    version: EXPORT_VERSION,
    kdf: { name: "PBKDF2", iterations: PBKDF2_ITERATIONS, salt: toBase64Url(salt), hash: "SHA-256" },
    cipher: { name: "AES-GCM", iv: toBase64Url(iv) },
    data: toBase64Url(new Uint8Array(ciphertext)),
  };
  return JSON.stringify(file, null, 2);
}

export async function vaultImport(fileContents: string, passphrase: string): Promise<number> {
  let file: ExportFile;
  try {
    file = JSON.parse(fileContents) as ExportFile;
  } catch {
    throw new Error("not a valid recovery file");
  }
  if (file.version !== EXPORT_VERSION) {
    throw new Error(`unsupported recovery file version ${file.version}`);
  }
  const key = await deriveExportKey(passphrase, fromBase64Url(file.kdf.salt));
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(file.cipher.iv) },
      key,
      fromBase64Url(file.data),
    );
  } catch {
    throw new Error("wrong passphrase or corrupted file");
  }
  const payload = JSON.parse(new TextDecoder().decode(plaintext)) as ExportPayload;
  let imported = 0;
  for (const { encodedSecret, ...record } of payload.records) {
    await vaultStore(record, decodeSecret(encodedSecret));
    imported++;
  }
  return imported;
}
