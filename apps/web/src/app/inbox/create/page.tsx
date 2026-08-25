"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { toBase64Url } from "@ghost-links/shared";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { InlineAlert } from "@/components/ghost-links/inline-alert";
import { api } from "@/lib/client-api";
import { createInboxAuthorization } from "@/lib/inbox/client-auth";
import { generateInboxKeypair } from "@/lib/inbox/crypto";
import { normalizeInboxHandle } from "@/lib/inbox/handles";
import { inboxKeyStore, inboxRecoveryExport } from "@/lib/inbox/inbox-vault";

export default function CreateInboxPage() {
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [handle, setHandle] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "signing" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function createInbox() {
    if (!wallet.publicKey) return setVisible(true);
    if (!wallet.signMessage) return setError("This wallet does not support message signing.");
    setError(null);
    try {
      const normalized = normalizeInboxHandle(handle);
      setState("checking");
      await api.inboxResolve(normalized).then(
        () => Promise.reject(new Error("That handle is already registered.")),
        (reason: unknown) => {
          if (reason instanceof Error && !/not found/i.test(reason.message)) throw reason;
        },
      );
      const keypair = generateInboxKeypair();
      const publicEncryptionKey = toBase64Url(keypair.publicKey);
      setState("signing");
      const authorization = await createInboxAuthorization({
        handle: normalized,
        ownerWallet: wallet.publicKey.toBase58(),
        publicEncryptionKey,
        keyVersion: 1,
        signMessage: wallet.signMessage,
      });
      setState("saving");
      await inboxKeyStore({
        handle: normalized,
        ownerWallet: wallet.publicKey.toBase58(),
        network: authorization.network,
        keyVersion: 1,
        publicEncryptionKey,
        privateKey: keypair.privateKey,
        createdAt: Date.now(),
      });
      await api.inboxRegister(authorization);
      setHandle(normalized);
      setState("done");
    } catch (reason) {
      setState("idle");
      setError(reason instanceof Error ? reason.message : "Inbox creation failed");
    }
  }

  async function downloadRecovery() {
    const passphrase = window.prompt("Choose a recovery passphrase (at least 10 characters):");
    if (!passphrase) return;
    try {
      const contents = await inboxRecoveryExport(passphrase);
      const href = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = href;
      link.download = `looter-inbox-${handle}-recovery.json`;
      link.click();
      URL.revokeObjectURL(href);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Recovery export failed");
    }
  }

  return (
    <PageContainer width="narrow">
      <PageHeader title="Create a Looter Inbox" description="Generate a separate local encryption identity and bind its public key to a handle with your wallet signature." />
      <FlowStatusBanner />
      {state === "done" ? (
        <div className="flex flex-col gap-4 rounded-lg border border-accent/30 bg-surface p-4">
          <h2 className="text-lg font-semibold">https://looter.lol/{handle}</h2>
          <p className="text-sm text-text-secondary">Registration and encrypted local key storage both succeeded in this browser.</p>
          <button type="button" onClick={downloadRecovery} className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground">Download encrypted recovery file</button>
          <InlineAlert tone="warning" title="The service cannot recover this key">
            Losing the browser key and every recovery export prevents you from reading both future
            and historical announcements encrypted to it.
          </InlineAlert>
        </div>
      ) : (
        <div className="flex flex-col gap-4 surface-raise rounded-lg border border-border bg-surface p-4">
          <label className="flex flex-col gap-2 text-xs font-medium text-text-secondary">
            Handle
            <div className="flex rounded-md border border-border bg-surface-raised focus-within:border-accent">
              <span className="px-3 py-2.5 text-text-muted">looter.lol/</span>
              <input value={handle} onChange={(event) => setHandle(event.target.value)} maxLength={24} autoComplete="off" className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm text-foreground outline-none" placeholder="alice" />
            </div>
          </label>
          <p className="text-xs leading-relaxed text-text-muted">3–24 lowercase ASCII letters, numbers, or single hyphens. You will review and sign a versioned message bound to the network, looter.lol origin, handle, wallet, public key, nonce, and expiry.</p>
          <InlineAlert tone="warning" title="Separate encryption key">
            The Inbox key is generated locally and is not derived from your Solana wallet. Its
            private half is never sent to the registration API or rendered by the server.
          </InlineAlert>
          {error ? <InlineAlert tone="danger" title="Could not create Inbox">{error}</InlineAlert> : null}
          <button type="button" onClick={createInbox} disabled={state !== "idle" || !handle} className="h-11 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-50">
            {!wallet.connected ? "Connect wallet" : state === "idle" ? "Review and sign registration" : state === "signing" ? "Confirm in wallet…" : "Creating encrypted Inbox…"}
          </button>
        </div>
      )}
    </PageContainer>
  );
}
