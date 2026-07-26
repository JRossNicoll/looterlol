"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useRouter } from "next/navigation";
import { PublicKey, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Download, Upload } from "lucide-react";
import { NATIVE_SOL_SENTINEL, encodeSecret, rawToUi } from "@ghost-links/shared";
import {
  decodeGhostClaim,
  refundSolInstruction,
  refundSplInstruction,
} from "@ghost-links/sdk";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { DashboardView, type DashboardTab } from "@/components/ghost-links/dashboard-view";
import { InlineAlert } from "@/components/ghost-links/inline-alert";
import { api, type WalletClaimDto } from "@/lib/client-api";
import { explorerTxHref, programAddress, protocolNetwork } from "@/lib/ghost-links/app-config";
import type { GhostClaimDisplay, TransactionStage } from "@/lib/ghost-links/types";
import { normalizeTxError } from "@/lib/ghost-links/tx-errors";
import { vaultExport, vaultGet, vaultImport, vaultList } from "@/lib/vault";

export default function DashboardPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Your Looter Links"
        description="Every link your wallet has created — watch claims land, reclaim expired funds, and export browser recovery data."
      />
      <FlowStatusBanner />
      <DashboardController />
    </PageContainer>
  );
}

function DashboardController() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const router = useRouter();
  const address = wallet.publicKey?.toBase58();

  const [tab, setTab] = useState<DashboardTab>("active");
  const [refundTarget, setRefundTarget] = useState<GhostClaimDisplay | null>(null);
  const [refundStage, setRefundStage] = useState<TransactionStage>("idle");
  const [recoveryIds, setRecoveryIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const claimsQuery = useQuery({
    queryKey: ["wallet-claims", address],
    queryFn: () => api.walletClaims(address!),
    enabled: Boolean(address),
  });

  // Which claims have a locally recoverable (encrypted) bearer key.
  useEffect(() => {
    let active = true;
    void vaultList()
      .then((records) => {
        if (active) setRecoveryIds(new Set(records.map((r) => r.publicId)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [claimsQuery.data]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  }, []);

  const claims: GhostClaimDisplay[] = useMemo(
    () => (claimsQuery.data?.claims ?? []).map((c) => toDisplay(c, recoveryIds)),
    [claimsQuery.data, recoveryIds],
  );

  const copyLink = useCallback(
    async (claim: GhostClaimDisplay) => {
      const secret = await vaultGet(claim.claimAddress);
      if (!secret) {
        flash("No local recovery copy of this link in this browser.");
        return;
      }
      const url = `${window.location.origin}/claim/${claim.claimAddress}#${encodeSecret(secret)}`;
      await navigator.clipboard.writeText(url);
      flash("Claim link copied to clipboard.");
    },
    [flash],
  );

  const runRefund = useCallback(async () => {
    if (!refundTarget || !wallet.publicKey || !wallet.sendTransaction) return;
    try {
      setRefundStage("preparing");
      const pid = new PublicKey(programAddress());
      const claimPda = new PublicKey(refundTarget.claimAddress);
      const info = await connection.getAccountInfo(claimPda);
      if (!info) throw new Error("claim account not found on chain (already settled?)");
      const account = decodeGhostClaim(info.data);
      const bearerPubkey = account.bearerPubkey;

      const tx = new Transaction();
      if (refundTarget.assetMint === undefined || refundTarget.assetMint === NATIVE_SOL_SENTINEL) {
        tx.add(refundSolInstruction({ programId: pid, bearerPubkey, creator: wallet.publicKey }));
      } else {
        const mint = new PublicKey(refundTarget.assetMint);
        tx.add(
          refundSplInstruction({
            programId: pid,
            bearerPubkey,
            mint,
            creator: wallet.publicKey,
            creatorTokenAccount: getAssociatedTokenAddressSync(mint, wallet.publicKey),
          }),
        );
      }
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      tx.feePayer = wallet.publicKey;
      setRefundStage("awaiting-signature");
      const signature = await wallet.sendTransaction(tx, connection);
      setRefundStage("confirming");
      const conf = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (conf.value.err) throw new Error("refund transaction failed");
      await api
        .confirm({ network: protocolNetwork(), signature, publicId: refundTarget.claimAddress, kind: "refund" })
        .catch(() => null);
      setRefundStage("confirmed");
      void claimsQuery.refetch();
    } catch (error) {
      setRefundStage("idle");
      flash(normalizeTxError(error).message);
    }
  }, [refundTarget, wallet, connection, claimsQuery, flash]);

  const exportRecovery = useCallback(async () => {
    const passphrase = window.prompt(
      "Choose a passphrase (min 8 characters) to encrypt the recovery file:",
    );
    if (!passphrase) return;
    try {
      const contents = await vaultExport(passphrase);
      const blob = new Blob([contents], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `looter-links-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      flash("Recovery file exported.");
    } catch (e) {
      flash(e instanceof Error ? e.message : "Export failed.");
    }
  }, [flash]);

  const fileRef = useRef<HTMLInputElement>(null);
  const importRecovery = useCallback(
    async (file: File) => {
      const passphrase = window.prompt("Enter the recovery file passphrase:");
      if (!passphrase) return;
      try {
        const n = await vaultImport(await file.text(), passphrase);
        const records = await vaultList();
        setRecoveryIds(new Set(records.map((r) => r.publicId)));
        flash(`Imported ${n} link${n === 1 ? "" : "s"}.`);
      } catch (e) {
        flash(e instanceof Error ? e.message : "Import failed.");
      }
    },
    [flash],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Recovery toolbar + public/private distinction */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-relaxed text-text-muted">
            <span className="text-text-secondary">Public on-chain claim records</span> are read
            from the chain and the indexer.{" "}
            <span className="text-text-secondary">Private recovery data</span> (the bearer key) is
            encrypted in this browser only — neither the chain nor our servers can reconstruct a
            lost link.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={exportRecovery}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export recovery
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Upload className="size-3.5" aria-hidden="true" />
              Import recovery
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importRecovery(f);
                e.target.value = "";
              }}
            />
          </div>
        </div>
        {notice ? <p className="text-[11px] text-accent">{notice}</p> : null}
      </div>

      {claimsQuery.data?.degraded ? (
        <InlineAlert tone="info" title="Claim index unavailable">
          No database is configured, so link history cannot be listed. On-chain claims and refunds
          still work.
        </InlineAlert>
      ) : null}

      <DashboardView
        walletStatus={wallet.connected ? "connected" : wallet.connecting ? "connecting" : "disconnected"}
        walletAddress={address}
        claims={claims}
        tab={tab}
        onChangeTab={setTab}
        getExplorerHref={(c) => (c.transactionSignature ? explorerTxHref(c.transactionSignature) : undefined)}
        onConnectWallet={() => setVisible(true)}
        onView={(c) => router.push(`/claim/${c.claimAddress}`)}
        onCopyLink={(c) => void copyLink(c)}
        onRefund={(c) => {
          setRefundStage("idle");
          setRefundTarget(c);
        }}
        onExportRecovery={() => void exportRecovery()}
        refundTarget={refundTarget}
        refundStage={refundStage}
        onConfirmRefund={() => void runRefund()}
        onCloseRefund={() => {
          setRefundTarget(null);
          setRefundStage("idle");
        }}
      />
    </div>
  );
}

function toDisplay(c: WalletClaimDto, recoveryIds: Set<string>): GhostClaimDisplay {
  const expired = c.expiresAt !== 0 && c.expiresAt * 1000 < Date.now();
  const status =
    c.status === "claimed"
      ? "claimed"
      : c.status === "refunded"
        ? "refunded"
        : c.status === "unknown"
          ? "claimed"
          : expired
            ? "refundable"
            : "active";
  return {
    id: c.publicId,
    claimAddress: c.publicId,
    creatorAddress: "",
    assetMint: c.assetMint === NATIVE_SOL_SENTINEL ? undefined : c.assetMint,
    symbol: c.assetMint === NATIVE_SOL_SENTINEL ? "SOL" : "tokens",
    amountRaw: c.amountRaw,
    amountFormatted: rawToUi(BigInt(c.amountRaw), c.tokenDecimals),
    createdAt: new Date(c.createdAt * 1000).toISOString(),
    expiresAt: new Date(c.expiresAt * 1000).toISOString(),
    status,
    transactionSignature: c.claimSignature ?? c.refundSignature ?? c.creationSignature,
    recoveryAvailable: recoveryIds.has(c.publicId),
  };
}
