"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import {
  EXPIRATION_OPTIONS,
  NATIVE_SOL_SENTINEL,
  encodeSecret,
  fromBase64Url,
  rawToUi,
  uiToRaw,
} from "@ghost-links/shared";
import type { ClaimSecret, ExpirationOptionId } from "@ghost-links/shared";
import { GhostLinksClient } from "@ghost-links/sdk";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { InlineAlert } from "@/components/ghost-links/inline-alert";
import { api, type TokenInfoDto } from "@/lib/client-api";
import { encryptInboxPayload } from "@/lib/inbox/crypto";
import type { InboxAnnouncementInput } from "@/lib/inbox/types";
import { vaultExport, vaultStore } from "@/lib/vault";

interface FundedDelivery {
  claimUrl: string;
  signature: string;
  announcement: InboxAnnouncementInput;
}

export default function InboxSendPage() {
  const params = useParams<{ handle: string }>();
  const handle = params.handle;
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const profileQuery = useQuery({ queryKey: ["inbox-profile", handle], queryFn: () => api.inboxResolve(handle) });
  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const tokensQuery = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });
  const tokens = useMemo(() => tokensQuery.data?.tokens ?? [], [tokensQuery.data]);
  const [mint, setMint] = useState(NATIVE_SOL_SENTINEL);
  const [amount, setAmount] = useState("");
  const [expiry, setExpiry] = useState<ExpirationOptionId>("24h");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "funding" | "delivering" | "delivered">("idle");
  const [error, setError] = useState<string | null>(null);
  const [funded, setFunded] = useState<FundedDelivery | null>(null);
  const selected = tokens.find((token) => token.mint === mint) ?? tokens[0];

  async function send() {
    if (!wallet.publicKey || !wallet.sendTransaction) return setVisible(true);
    const profile = profileQuery.data;
    const config = configQuery.data;
    if (!profile || !config || !selected) return;
    setError(null);
    setStatus("funding");
    let fundedDelivery: FundedDelivery | null = null;
    try {
      const amountRaw = uiToRaw(amount, selected.decimals);
      if (amountRaw <= 0n) throw new Error("Enter an amount greater than zero.");
      const expiresAt = BigInt(
        Math.floor(Date.now() / 1000) + EXPIRATION_OPTIONS.find((item) => item.id === expiry)!.seconds,
      );
      const client = new GhostLinksClient({
        connection,
        programId: new PublicKey(config.programId),
        network: config.network,
        appOrigin: window.location.origin,
      });
      const prepared =
        mint === NATIVE_SOL_SENTINEL
          ? await client.createSolClaim({ amountLamports: amountRaw, expiresAt, creator: wallet.publicKey })
          : await client.createSplClaim({ mint: new PublicKey(mint), amountRaw, expiresAt, creator: wallet.publicKey });
      const signature = await wallet.sendTransaction(prepared.transaction, connection);
      const latest = await connection.getLatestBlockhash("confirmed");
      const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
      if (confirmation.value.err) throw new Error("The Looter Link transaction failed on-chain.");
      const onChain = await client.getClaim(prepared.claimPda);
      if (!onChain) throw new Error("The funded claim could not be verified on Solana.");

      // Save the ordinary claim before delivery. A feed outage cannot strand the sender.
      await vaultStore(
        { publicId: prepared.publicClaimId, createdAt: Date.now(), network: config.network, memo: note || undefined },
        prepared.secret as ClaimSecret,
      );
      await api.register({
        network: config.network,
        publicId: prepared.publicClaimId,
        bearerPubkey: prepared.bearerPubkey.toBase58(),
        creator: wallet.publicKey.toBase58(),
        assetMint: mint,
        amountRaw: amountRaw.toString(),
        expiresAt: Number(expiresAt),
        creationSignature: signature,
      }).catch(() => null);

      setStatus("delivering");
      const announcement = encryptInboxPayload(
        {
          version: 1,
          network: config.network,
          programId: config.programId,
          claimPda: prepared.publicClaimId,
          creationSignature: signature,
          bearerSeed: encodeSecret(prepared.secret as ClaimSecret),
          assetMint: mint,
          amountRaw: amountRaw.toString(),
          tokenDecimals: selected.decimals,
          expiresAt: Number(expiresAt),
          privateNote: note || undefined,
          createdAt: Number(onChain.createdAt),
        },
        fromBase64Url(profile.publicEncryptionKey),
        {
          genesisHash: await connection.getGenesisHash(),
          network: config.network,
          programId: config.programId,
          claimPda: prepared.publicClaimId,
          creationSignature: signature,
          keyVersion: profile.keyVersion,
        },
      );
      fundedDelivery = { claimUrl: prepared.claimUrl!, signature, announcement };
      setFunded(fundedDelivery);
      await api.inboxPostAnnouncement(announcement);
      setStatus("delivered");
    } catch (reason) {
      setStatus("idle");
      setError(
        fundedDelivery || funded
          ? `The Looter Link is funded, but encrypted delivery failed: ${reason instanceof Error ? reason.message : "unknown error"}`
          : reason instanceof Error
            ? reason.message
            : "Payment failed",
      );
    }
  }

  async function retryDelivery() {
    if (!funded) return;
    setStatus("delivering");
    setError(null);
    try {
      await api.inboxPostAnnouncement(funded.announcement);
      setStatus("delivered");
    } catch (reason) {
      setStatus("idle");
      setError(reason instanceof Error ? reason.message : "Delivery retry failed");
    }
  }

  async function exportRecovery() {
    const passphrase = window.prompt("Choose a recovery passphrase (at least 8 characters):");
    if (!passphrase) return;
    const contents = await vaultExport(passphrase);
    const href = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `looter-link-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(href);
  }

  if (profileQuery.isLoading) return <PageContainer width="narrow"><p>Resolving Inbox…</p></PageContainer>;
  if (profileQuery.error || !profileQuery.data) {
    return <PageContainer width="narrow"><InlineAlert tone="danger" title="Looter Inbox not found">{profileQuery.error instanceof Error ? profileQuery.error.message : "This handle is unavailable."}</InlineAlert></PageContainer>;
  }
  const profile = profileQuery.data;

  return (
    <PageContainer width="narrow">
      <PageHeader title={`Send to @${profile.handle}`} description="Create a fresh one-time Looter Link and deliver its encrypted claim package to this Inbox." />
      <FlowStatusBanner />
      <div className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5">
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <dt className="text-text-muted">Verified owner</dt><dd className="text-right font-mono">{profile.ownerWallet.slice(0, 5)}…{profile.ownerWallet.slice(-5)}</dd>
          <dt className="text-text-muted">Network</dt><dd className="text-right font-mono">{profile.network}</dd>
          <dt className="text-text-muted">Inbox key version</dt><dd className="text-right font-mono">{profile.keyVersion}</dd>
        </dl>
        <label className="flex flex-col gap-2 text-xs text-text-secondary">Asset
          <select value={mint} onChange={(event) => setMint(event.target.value)} className="h-10 rounded-md border border-border bg-surface-raised px-3 text-sm text-foreground">
            {tokens.map((token: TokenInfoDto) => <option key={token.mint} value={token.mint}>{token.symbol} — {token.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-xs text-text-secondary">Amount
          <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.0" className="h-10 rounded-md border border-border bg-surface-raised px-3 font-mono text-sm text-foreground outline-none focus:border-accent" />
          {selected && amount ? <span className="text-text-muted">Raw amount is calculated with {selected.decimals} decimals.</span> : null}
        </label>
        <label className="flex flex-col gap-2 text-xs text-text-secondary">Expiry
          <select value={expiry} onChange={(event) => setExpiry(event.target.value as ExpirationOptionId)} className="h-10 rounded-md border border-border bg-surface-raised px-3 text-sm text-foreground">
            {EXPIRATION_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-xs text-text-secondary">Private note (optional)
          <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className="min-h-20 rounded-md border border-border bg-surface-raised p-3 text-sm text-foreground outline-none focus:border-accent" />
          <span className="text-text-muted">Encrypted inside the claim package; never posted in plaintext.</span>
        </label>
        {selected && amount ? <div className="rounded-md border border-border bg-background p-3 text-xs text-text-secondary">Transaction summary: {amount} {selected.symbol}, expires {EXPIRATION_OPTIONS.find((item) => item.id === expiry)?.label} after creation. Final settlement remains visible on Solana.</div> : null}
        {error ? <InlineAlert tone="danger" title={funded ? "Funded link needs delivery" : "Send failed"}>{error}</InlineAlert> : null}
        {status === "delivered" ? <InlineAlert tone="info" title="Encrypted delivery posted">The recipient can discover and decrypt this Looter Link by scanning the global feed.</InlineAlert> : null}
        {funded && status !== "delivered" ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={retryDelivery} className="h-10 rounded-md bg-accent px-4 text-sm text-accent-foreground">Retry encrypted delivery</button>
            <button type="button" onClick={exportRecovery} className="h-10 rounded-md border border-border px-4 text-sm text-text-secondary">Export recovery</button>
            <button type="button" onClick={() => navigator.clipboard.writeText(funded.claimUrl)} className="h-10 rounded-md border border-border px-4 text-sm text-text-secondary">Copy ordinary claim link</button>
          </div>
        ) : (
          <button type="button" onClick={send} disabled={!amount || status !== "idle" || !selected} className="h-11 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-50">
            {!wallet.connected ? "Connect wallet" : status === "funding" ? "Confirm funding…" : status === "delivering" ? "Posting encrypted delivery…" : "Send to a Looter Inbox"}
          </button>
        )}
        <p className="text-[11px] leading-relaxed text-text-muted">The sender never needs the recipient&apos;s ordinary wallet address. The server receives only the public funded-claim reference and opaque authenticated ciphertext.</p>
      </div>
    </PageContainer>
  );
}
