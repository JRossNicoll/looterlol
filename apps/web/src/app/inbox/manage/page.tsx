"use client";

import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { InlineAlert } from "@/components/ghost-links/inline-alert";
import { api } from "@/lib/client-api";
import { createInboxAuthorization } from "@/lib/inbox/client-auth";
import { generateInboxKeypair } from "@/lib/inbox/crypto";
import {
  inboxDiscoveryList,
  inboxKeyList,
  inboxKeyStore,
  inboxMarkKeyRetired,
  inboxRecoveryExport,
  inboxRecoveryImport,
  inboxStoreDiscovery,
  type InboxDiscovery,
  type InboxLocalKey,
} from "@/lib/inbox/inbox-vault";
import { INBOX_REVOKE_DOMAIN, INBOX_ROTATE_DOMAIN } from "@/lib/inbox/registration";
import type { GhostInboxPayloadV1, InboxAnnouncement } from "@/lib/inbox/types";

type ScanState = "idle" | "scanning" | "done" | "error";

function scanBatch(
  announcements: InboxAnnouncement[],
  keys: InboxLocalKey[],
  genesisHash: string,
  programId: string,
): Promise<{ announcementId: string; payload: GhostInboxPayloadV1 }[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../../../lib/inbox/inbox-scanner.worker.ts", import.meta.url));
    worker.onmessage = (event) => {
      worker.terminate();
      resolve(event.data.matches as { announcementId: string; payload: GhostInboxPayloadV1 }[]);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage({
      announcements,
      keys: keys.map((key) => ({ keyVersion: key.keyVersion, privateKey: key.privateKey })),
      genesisHash,
      programId,
    });
  });
}

export default function ManageInboxPage() {
  const wallet = useWallet();
  const [keys, setKeys] = useState<InboxLocalKey[]>([]);
  const [discoveries, setDiscoveries] = useState<InboxDiscovery[]>([]);
  const [publicStates, setPublicStates] = useState<Record<string, string>>({});
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const latest = useMemo(() => keys.reduce<InboxLocalKey | null>((a, b) => (!a || b.keyVersion > a.keyVersion ? b : a), null), [keys]);

  async function reloadLocal() {
    const [localKeys, localDiscoveries] = await Promise.all([inboxKeyList(), inboxDiscoveryList()]);
    setKeys(localKeys);
    setDiscoveries(localDiscoveries);
    setLastScan(localStorage.getItem("looter-inbox-last-scan"));
    const states = await Promise.all(
      localDiscoveries.map(async ({ payload }) => {
        try {
          const value = await api.claim(payload.claimPda);
          const status = value.status === "created" && value.expiresAt <= Math.floor(Date.now() / 1000) ? "expired" : value.status;
          return [payload.claimPda, status] as const;
        } catch {
          return [payload.claimPda, "unknown"] as const;
        }
      }),
    );
    setPublicStates(Object.fromEntries(states));
  }

  useEffect(() => { reloadLocal().catch(() => setMessage("Could not open the encrypted local Inbox vault.")); }, []);

  async function scan() {
    if (!keys.length) return;
    setScanState("scanning");
    setMessage(null);
    try {
      const config = await api.config();
      const genesisHash = config.genesisHash;
      let cursor: string | undefined;
      let batches = 0;
      let found = 0;
      do {
        const page = await api.inboxAnnouncements(cursor);
        const matches = await scanBatch(page.announcements, keys, genesisHash, config.programId);
        for (const match of matches) {
          await inboxStoreDiscovery({ ...match, discoveredAt: Date.now() });
          found++;
        }
        cursor = page.nextCursor ?? undefined;
        batches++;
      } while (cursor && batches < 20);
      const now = new Date().toISOString();
      localStorage.setItem("looter-inbox-last-scan", now);
      setLastScan(now);
      setMessage(`Scan complete. ${found} decryptable announcement${found === 1 ? "" : "s"} found.`);
      setScanState("done");
      await reloadLocal();
    } catch (reason) {
      setScanState("error");
      setMessage(reason instanceof Error ? reason.message : "Scan failed");
    }
  }

  async function exportRecovery() {
    const passphrase = window.prompt("Choose a recovery passphrase (at least 10 characters):");
    if (!passphrase) return;
    const contents = await inboxRecoveryExport(passphrase);
    const href = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `looter-inbox-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(href);
  }

  async function importRecovery(file: File) {
    const passphrase = window.prompt("Enter the recovery passphrase:");
    if (!passphrase) return;
    const count = await inboxRecoveryImport(await file.text(), passphrase);
    setMessage(`Imported ${count} current and historical Inbox key${count === 1 ? "" : "s"}.`);
    await reloadLocal();
  }

  async function rotate() {
    if (!latest || !wallet.publicKey || !wallet.signMessage) throw new Error("Connect the owner wallet with message signing enabled.");
    if (wallet.publicKey.toBase58() !== latest.ownerWallet) throw new Error("The connected wallet does not own this Inbox.");
    const next = generateInboxKeypair();
    const publicEncryptionKey = toBase64Url(next.publicKey);
    const authorization = await createInboxAuthorization({
      handle: latest.handle,
      ownerWallet: latest.ownerWallet,
      publicEncryptionKey,
      keyVersion: latest.keyVersion + 1,
      signMessage: wallet.signMessage,
      domain: INBOX_ROTATE_DOMAIN,
    });
    await inboxKeyStore({ ...latest, publicEncryptionKey, privateKey: next.privateKey, keyVersion: latest.keyVersion + 1, createdAt: Date.now(), retiredAt: undefined });
    await api.inboxRotate(authorization);
    await inboxMarkKeyRetired(latest.handle, latest.network, latest.keyVersion);
    setMessage("Inbox key rotated. The previous private key remains encrypted locally for old announcements.");
    await reloadLocal();
  }

  async function revoke() {
    if (!latest || !wallet.publicKey || !wallet.signMessage) throw new Error("Connect the owner wallet with message signing enabled.");
    if (!window.confirm("Revoke this public Inbox? Existing Looter Links are not cancelled.")) return;
    const authorization = await createInboxAuthorization({
      handle: latest.handle,
      ownerWallet: latest.ownerWallet,
      publicEncryptionKey: latest.publicEncryptionKey,
      keyVersion: latest.keyVersion,
      signMessage: wallet.signMessage,
      domain: INBOX_REVOKE_DOMAIN,
    });
    await api.inboxRevoke(authorization);
    setMessage("Inbox revoked. Local keys were retained and existing claims were not changed.");
  }

  return (
    <PageContainer>
      <PageHeader title="Manage Looter Inbox" description="Everything below is reconstructed from encrypted state in this browser plus public Solana verification." />
      <FlowStatusBanner />
      <div className="space-y-6">
      {!keys.length ? <InlineAlert tone="warning" title="No local Inbox key">Create an Inbox here or import an encrypted recovery file. The server cannot return a recipient-specific payment list.</InlineAlert> : null}
      {latest ? (
        <section className="surface-raise rounded-lg border border-border bg-surface p-4">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div><span className="text-text-muted">Handle</span><p className="font-medium">@{latest.handle}</p></div>
            <div><span className="text-text-muted">Public key fingerprint</span><p className="font-mono">{latest.publicEncryptionKey.slice(0, 10)}…{latest.publicEncryptionKey.slice(-8)}</p></div>
            <div><span className="text-text-muted">Key version</span><p>{latest.keyVersion} ({keys.length} historical key{keys.length === 1 ? "" : "s"} retained)</p></div>
            <div><span className="text-text-muted">Last scan</span><p>{lastScan ? new Date(lastScan).toLocaleString() : "Never"}</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={scan} disabled={scanState === "scanning"} className="h-10 rounded-md bg-accent px-4 text-sm text-accent-foreground disabled:opacity-50">{scanState === "scanning" ? "Scanning global feed…" : "Scan for payments"}</button>
            <button type="button" onClick={() => rotate().catch((reason) => setMessage(reason.message))} className="h-10 rounded-md border border-border px-4 text-sm text-text-secondary">Rotate Inbox key</button>
            <button type="button" onClick={() => revoke().catch((reason) => setMessage(reason.message))} className="h-10 rounded-md border border-danger/40 px-4 text-sm text-danger">Revoke Inbox</button>
          </div>
        </section>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" onClick={() => exportRecovery().catch((reason) => setMessage(reason.message))} disabled={!keys.length} className="inline-flex h-10 items-center justify-center rounded-md border border-border px-4 text-sm text-text-secondary disabled:opacity-50">Export recovery</button>
        <label className="inline-flex h-10 cursor-pointer items-center justify-center rounded-md border border-border px-4 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground">Import recovery<input type="file" accept="application/json" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) importRecovery(file).catch((reason) => setMessage(reason.message)); }} /></label>
      </div>
      <InlineAlert tone="warning" title="Historical keys are required">
        Old keys are retained so earlier announcements remain decryptable. Do not delete an old local key unless you have a verified encrypted recovery export; deletion can be irreversible.
      </InlineAlert>
      </div>
      {message ? <p className="my-4 text-sm text-text-secondary">{message}</p> : null}
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Encrypted announcements discovered in this browser</h2>
        <p className="mt-1 text-xs text-text-muted">The service did not select these records for your Inbox. This browser scanned the recipient-agnostic feed and decrypted matches locally.</p>
        <div className="mt-4 grid gap-3">
          {discoveries.map(({ payload, announcementId, discoveredAt }) => (
            <article key={payload.claimPda} className="surface-raise rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-mono text-sm">{payload.amountRaw} raw units</p><p className="text-xs text-text-muted">{payload.privateNote ?? "No private note"}</p></div>
                <button type="button" onClick={() => { window.location.href = `/claim/${payload.claimPda}#${payload.bearerSeed}`; }} className="h-9 rounded-md bg-accent px-3 text-xs font-medium text-accent-foreground">Claim to a wallet</button>
              </div>
              <dl className="mt-3 grid gap-1 text-[11px] text-text-muted sm:grid-cols-2">
                <div><dt>Discovery</dt><dd>{new Date(discoveredAt).toLocaleString()}</dd></div>
                <div><dt>Announcement</dt><dd className="font-mono">{announcementId.slice(0, 8)}…</dd></div>
                <div><dt>Encrypted expiry</dt><dd>{new Date(payload.expiresAt * 1000).toLocaleString()}</dd></div>
                <div><dt>Public Looter Link state verified on Solana</dt><dd className="font-medium text-foreground">{publicStates[payload.claimPda] ?? "checking"}</dd></div>
              </dl>
            </article>
          ))}
          {!discoveries.length ? <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-text-muted">No decryptable announcements stored in this browser.</p> : null}
        </div>
      </section>
    </PageContainer>
  );
}
