"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { NATIVE_SOL_SENTINEL, encodeSecret } from "@ghost-links/shared";
import type { Commitment } from "@ghost-links/shared";
import {
  refundSolInstruction,
  refundSplInstruction,
  decodeGhostClaim,
} from "@ghost-links/sdk";
import { Transaction } from "@solana/web3.js";
import { api, type WalletClaimDto } from "@/lib/client-api";
import { vaultExport, vaultGet, vaultImport } from "@/lib/vault";
import { explorerTx, formatAmount, formatUnix, relativeExpiry, shortAddress } from "@/lib/format";

export default function DashboardPage() {
  const wallet = useWallet();
  const { setVisible } = useWalletModal();

  if (!wallet.connected || !wallet.publicKey) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mx-auto mt-2 max-w-md text-[13px] text-ink-dim">
          Connect the wallet you used to create Ghost Links to see their status and
          refund expired ones.
        </p>
        <button
          onClick={() => setVisible(true)}
          className="mt-6 rounded-lg bg-accent px-5 py-2.5 text-[13px] font-semibold text-bg"
        >
          Connect wallet
        </button>
      </div>
    );
  }
  return <DashboardBody address={wallet.publicKey.toBase58()} />;
}

function DashboardBody({ address }: { address: string }) {
  const queryClient = useQueryClient();
  const claimsQuery = useQuery({
    queryKey: ["wallet-claims", address],
    queryFn: () => api.walletClaims(address),
  });
  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const config = configQuery.data;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Your Ghost Links</h1>
          <p className="mt-1 text-[12.5px] text-ink-dim">
            Created by <span className="font-mono">{shortAddress(address, 6)}</span>
          </p>
        </div>
        <RecoveryControls
          onImported={() => queryClient.invalidateQueries({ queryKey: ["wallet-claims"] })}
        />
      </div>

      {claimsQuery.isLoading ? (
        <p className="mt-8 text-[13px] text-ink-dim">Loading…</p>
      ) : claimsQuery.data?.degraded ? (
        <p className="mt-8 rounded-xl border border-border bg-surface p-4 text-[13px] text-ink-dim">
          The claim index is unavailable (no database configured). On-chain claims still
          work; history cannot be listed right now.
        </p>
      ) : !claimsQuery.data?.claims.length ? (
        <p className="mt-8 rounded-xl border border-border bg-surface p-4 text-[13px] text-ink-dim">
          No Ghost Links yet. <a href="/create" className="text-ink underline underline-offset-2">Create one</a>.
        </p>
      ) : (
        <ul className="mt-8 space-y-3">
          {claimsQuery.data.claims.map((c) => (
            <ClaimRow
              key={c.publicId}
              claim={c}
              explorerUrl={config?.explorerUrl ?? "https://explorer.solana.com"}
              network={config?.network ?? "localnet"}
              programId={config?.programId ?? ""}
              onChanged={() => claimsQuery.refetch()}
            />
          ))}
        </ul>
      )}

      <p className="mt-8 text-[11.5px] leading-relaxed text-ink-faint">
        Claim secrets exist only in your browser (encrypted, if you opted in). Neither
        the blockchain nor our servers store them, so a lost link cannot be
        reconstructed here — only refunded after expiry. Clearing browser data removes
        locally recoverable links; export a recovery file to keep them.
      </p>
    </div>
  );
}

function ClaimRow({
  claim,
  explorerUrl,
  network,
  programId,
  onChanged,
}: {
  claim: WalletClaimDto;
  explorerUrl: string;
  network: string;
  programId: string;
  onChanged: () => void;
}) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [copied, setCopied] = useState<"link" | "none" | "missing">("none");

  const expired = claim.expiresAt !== 0 && claim.expiresAt * 1000 < Date.now();
  const refundable = claim.status === "created" && expired;
  const symbol = claim.assetMint === NATIVE_SOL_SENTINEL ? "SOL" : "tokens";

  const copyLink = async () => {
    const secret = await vaultGet(claim.publicId);
    if (!secret) {
      setCopied("missing");
      setTimeout(() => setCopied("none"), 2500);
      return;
    }
    const url = `${window.location.origin}/claim/${claim.publicId}#${encodeSecret(secret)}`;
    await navigator.clipboard.writeText(url);
    setCopied("link");
    setTimeout(() => setCopied("none"), 2000);
  };

  const refund = useMutation({
    mutationFn: async () => {
      if (!wallet.publicKey || !wallet.sendTransaction) throw new Error("wallet unavailable");
      const pid = new PublicKey(programId);
      const claimPda = new PublicKey(claim.publicId);
      const info = await connection.getAccountInfo(claimPda);
      if (!info) throw new Error("claim account not found on chain");
      const account = decodeGhostClaim(info.data);
      const commitment = account.commitment as Commitment;

      const tx = new Transaction();
      if (claim.assetMint === NATIVE_SOL_SENTINEL) {
        tx.add(refundSolInstruction({ programId: pid, commitment, creator: wallet.publicKey }));
      } else {
        const mint = new PublicKey(claim.assetMint);
        tx.add(
          refundSplInstruction({
            programId: pid,
            commitment,
            mint,
            creator: wallet.publicKey,
            creatorTokenAccount: getAssociatedTokenAddressSync(mint, wallet.publicKey),
          }),
        );
      }
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      tx.feePayer = wallet.publicKey;
      const signature = await wallet.sendTransaction(tx, connection);
      const conf = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (conf.value.err) throw new Error("refund transaction failed");
      await api
        .confirm({ network, signature, publicId: claim.publicId, kind: "refund" })
        .catch(() => null);
      return signature;
    },
    onSuccess: onChanged,
  });

  const statusBadge = {
    created: expired ? ["Expired", "text-warn"] : ["Active", "text-accent"],
    claimed: ["Claimed", "text-ink-dim"],
    refunded: ["Refunded", "text-ink-dim"],
    cancelled: ["Cancelled", "text-ink-dim"],
  }[claim.status] ?? ["Unknown", "text-ink-dim"];

  return (
    <li className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <span className="text-sm font-semibold">
            {formatAmount(claim.amountRaw, claim.tokenDecimals, symbol)}
          </span>
          <span className={`text-[12px] font-medium ${statusBadge[1]}`}>{statusBadge[0]}</span>
        </div>
        <div className="flex items-center gap-2">
          {claim.status === "created" ? (
            <button
              onClick={copyLink}
              className="rounded-md border border-border-strong px-3 py-1.5 text-[12px] text-ink-dim hover:text-ink"
            >
              {copied === "link" ? "Copied" : copied === "missing" ? "No local copy" : "Copy link"}
            </button>
          ) : null}
          {refundable ? (
            <button
              onClick={() => refund.mutate()}
              disabled={refund.isPending}
              className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-semibold text-bg disabled:opacity-40"
            >
              {refund.isPending ? "Refunding…" : "Refund"}
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-3 grid gap-x-6 gap-y-1 text-[12px] text-ink-faint sm:grid-cols-2">
        <span>Created {formatUnix(claim.createdAt)}</span>
        <span>{claim.expiresAt ? relativeExpiry(claim.expiresAt) : "Never expires"}</span>
        <a
          className="truncate font-mono underline decoration-border underline-offset-2 hover:text-ink-dim"
          href={explorerTx(explorerUrl, network, claim.creationSignature)}
          target="_blank"
          rel="noopener noreferrer"
        >
          deposit {shortAddress(claim.creationSignature, 8)}
        </a>
        {claim.claimSignature ? (
          <a
            className="truncate font-mono underline decoration-border underline-offset-2 hover:text-ink-dim"
            href={explorerTx(explorerUrl, network, claim.claimSignature)}
            target="_blank"
            rel="noopener noreferrer"
          >
            claim {shortAddress(claim.claimSignature, 8)}
          </a>
        ) : null}
        {claim.refundSignature ? (
          <a
            className="truncate font-mono underline decoration-border underline-offset-2 hover:text-ink-dim"
            href={explorerTx(explorerUrl, network, claim.refundSignature)}
            target="_blank"
            rel="noopener noreferrer"
          >
            refund {shortAddress(claim.refundSignature, 8)}
          </a>
        ) : null}
      </div>
      {refund.isError ? (
        <p className="mt-2 text-[12px] text-danger">
          {refund.error instanceof Error ? refund.error.message : "refund failed"}
        </p>
      ) : null}
    </li>
  );
}

function RecoveryControls({ onImported }: { onImported: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const doExport = async () => {
    const passphrase = window.prompt(
      "Choose a passphrase (min 8 characters) to encrypt the recovery file:",
    );
    if (!passphrase) return;
    setBusy(true);
    try {
      const contents = await vaultExport(passphrase);
      const blob = new Blob([contents], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `ghost-links-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      setMessage("Recovery file exported.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "export failed");
    } finally {
      setBusy(false);
    }
  };

  const doImport = async (file: File) => {
    const passphrase = window.prompt("Enter the recovery file passphrase:");
    if (!passphrase) return;
    setBusy(true);
    try {
      const n = await vaultImport(await file.text(), passphrase);
      setMessage(`Imported ${n} link${n === 1 ? "" : "s"}.`);
      onImported();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={doExport}
        disabled={busy}
        className="rounded-md border border-border-strong px-3 py-1.5 text-[12px] text-ink-dim hover:text-ink disabled:opacity-40"
      >
        Export recovery file
      </button>
      <button
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className="rounded-md border border-border-strong px-3 py-1.5 text-[12px] text-ink-dim hover:text-ink disabled:opacity-40"
      >
        Import recovery file
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void doImport(f);
          e.target.value = "";
        }}
      />
      {message ? <span className="text-[11.5px] text-ink-faint">{message}</span> : null}
    </div>
  );
}
