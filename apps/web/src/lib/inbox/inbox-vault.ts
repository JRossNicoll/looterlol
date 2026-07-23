"use client";

import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import type { GhostInboxPayloadV1 } from "./types";

const DB_NAME = "looter-inbox-vault";
const DB_VERSION = 1;
const KEY_STORE = "inbox-keys";
const DISCOVERY_STORE = "discoveries";
const META_STORE = "meta";
const EXPORT_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;

export interface InboxLocalKey {
  handle: string;
  ownerWallet: string;
  network: string;
  keyVersion: number;
  publicEncryptionKey: string;
  privateKey: Uint8Array;
  createdAt: number;
  retiredAt?: number;
}

export type InboxLocalKeyInfo = Omit<InboxLocalKey, "privateKey">;

interface StoredKey extends InboxLocalKeyInfo {
  id: string;
  iv: string;
  ciphertext: string;
}

export interface InboxDiscovery {
  payload: GhostInboxPayloadV1;
  announcementId: string;
  discoveredAt: number;
}

interface StoredDiscovery {
  claimPda: string;
  iv: string;
  ciphertext: string;
}

function keyId(handle: string, network: string, keyVersion: number): string {
  return `${network}:${handle}:${keyVersion}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(DISCOVERY_STORE)) {
        db.createObjectStore(DISCOVERY_STORE, { keyPath: "claimPda" });
      }
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function request<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  operation: (value: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const result = operation(transaction.objectStore(store));
    result.onsuccess = () => resolve(result.result);
    result.onerror = () => reject(result.error);
  });
}

async function localEncryptionKey(): Promise<CryptoKey> {
  const db = await openDb();
  const stored = await request<CryptoKey | undefined>(db, META_STORE, "readonly", (s) =>
    s.get("encryption-key"),
  );
  if (stored) return stored;
  const generated = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await request(db, META_STORE, "readwrite", (s) => s.put(generated, "encryption-key"));
  return generated;
}

async function encryptLocal(plaintext: Uint8Array): Promise<{ iv: string; ciphertext: string }> {
  const key = await localEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { iv: toBase64Url(iv), ciphertext: toBase64Url(new Uint8Array(encrypted)) };
}

async function decryptLocal(iv: string, ciphertext: string): Promise<Uint8Array> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(iv) },
    await localEncryptionKey(),
    fromBase64Url(ciphertext),
  );
  return new Uint8Array(plain);
}

export async function inboxKeyStore(value: InboxLocalKey): Promise<void> {
  if (value.privateKey.length !== 32) throw new Error("Inbox private key must be 32 bytes");
  const encrypted = await encryptLocal(value.privateKey);
  const { privateKey: _privateKey, ...info } = value;
  const stored: StoredKey = { ...info, ...encrypted, id: keyId(value.handle, value.network, value.keyVersion) };
  const db = await openDb();
  await request(db, KEY_STORE, "readwrite", (s) => s.put(stored));
}

export async function inboxKeyList(): Promise<InboxLocalKey[]> {
  const db = await openDb();
  const all = await request<StoredKey[]>(db, KEY_STORE, "readonly", (s) => s.getAll());
  const out: InboxLocalKey[] = [];
  for (const { id: _id, iv, ciphertext, ...info } of all) {
    out.push({ ...info, privateKey: await decryptLocal(iv, ciphertext) });
  }
  return out.sort((a, b) => b.keyVersion - a.keyVersion);
}

export async function inboxMarkKeyRetired(
  handle: string,
  network: string,
  keyVersion: number,
): Promise<void> {
  const db = await openDb();
  const id = keyId(handle, network, keyVersion);
  const stored = await request<StoredKey | undefined>(db, KEY_STORE, "readonly", (s) => s.get(id));
  if (stored) await request(db, KEY_STORE, "readwrite", (s) => s.put({ ...stored, retiredAt: Date.now() }));
}

export async function inboxStoreDiscovery(value: InboxDiscovery): Promise<void> {
  const encrypted = await encryptLocal(new TextEncoder().encode(JSON.stringify(value)));
  const stored: StoredDiscovery = { claimPda: value.payload.claimPda, ...encrypted };
  const db = await openDb();
  await request(db, DISCOVERY_STORE, "readwrite", (s) => s.put(stored));
}

export async function inboxDiscoveryList(): Promise<InboxDiscovery[]> {
  const db = await openDb();
  const all = await request<StoredDiscovery[]>(db, DISCOVERY_STORE, "readonly", (s) => s.getAll());
  const result: InboxDiscovery[] = [];
  for (const stored of all) {
    const json = new TextDecoder().decode(await decryptLocal(stored.iv, stored.ciphertext));
    result.push(JSON.parse(json) as InboxDiscovery);
  }
  return result.sort((a, b) => b.discoveredAt - a.discoveredAt);
}

async function recoveryKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function inboxRecoveryExport(passphrase: string): Promise<string> {
  if (passphrase.length < 10) throw new Error("passphrase must be at least 10 characters");
  const keys = await inboxKeyList();
  const payload = keys.map((key) => ({ ...key, privateKey: toBase64Url(key.privateKey) }));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await recoveryKey(passphrase, salt),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return JSON.stringify(
    {
      product: "Looter Inbox",
      version: EXPORT_VERSION,
      kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: toBase64Url(salt) },
      cipher: { name: "AES-256-GCM", iv: toBase64Url(iv) },
      data: toBase64Url(new Uint8Array(ciphertext)),
    },
    null,
    2,
  );
}

export async function inboxRecoveryImport(contents: string, passphrase: string): Promise<number> {
  const file = JSON.parse(contents) as {
    version: number;
    kdf: { salt: string; iterations: number };
    cipher: { iv: string };
    data: string;
  };
  if (file.version !== EXPORT_VERSION || file.kdf.iterations !== PBKDF2_ITERATIONS) {
    throw new Error("unsupported Looter Inbox recovery file");
  }
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(file.cipher.iv) },
      await recoveryKey(passphrase, fromBase64Url(file.kdf.salt)),
      fromBase64Url(file.data),
    );
  } catch {
    throw new Error("wrong passphrase or corrupted recovery file");
  }
  const keys = JSON.parse(new TextDecoder().decode(plaintext)) as (InboxLocalKeyInfo & {
    privateKey: string;
  })[];
  for (const key of keys) await inboxKeyStore({ ...key, privateKey: fromBase64Url(key.privateKey) });
  return keys.length;
}
