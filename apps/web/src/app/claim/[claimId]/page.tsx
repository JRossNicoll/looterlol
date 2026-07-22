"use client";

import { use, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { decodeSecret } from "@ghost-links/shared";
import type { ClaimSecret } from "@ghost-links/shared";
import {
  GhostLinksClient,
  claimSplInstruction,
  deriveBearerPubkey,
  deriveClaimPda,
  ed25519VerifyInstruction,
  buildClaimMessage,
  signClaimMessage,
} from "@ghost-links/sdk";
import { api, type ClaimStatusDto } from "@/lib/client-api";
import { explorerTx, formatAmount, formatUnix, relativeExpiry, shortAddress } from "@/lib/format";

/**
 * The claim page.
 *
 * SECRET HANDLING: the fragment (the bearer private seed) is read once on
 * mount, decoded into memory, and immediately removed from the address bar
 * and browser history via history.replaceState. Refreshing afterwards loses
 * the seed from this tab — the visitor must reopen the original link. The
 * seed never enters any transaction or request: claiming publishes only an
 * Ed25519 SIGNATURE over a message that pins this claim and the chosen
 * recipient, so observers (including RPCs) cannot redirect the claim.
 */
export default function ClaimPage({ params }: { params: Promise<{ claimId: string }> }) {
  const { claimId } = use(params);
  const [secret, setSecret] = useState<ClaimSecret | null>(null);
  const [fragmentState, setFragmentState] = useState<"pending" | "present" | "missing" | "malformed">(
    "pending",
  );

  useEffect(() => {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) {
      setFragmentState("missing");
      return;
    }
    try {
      const decoded = decodeSecret(raw);
      setSecret(decoded);
      setFragmentState("present");
    } catch {
      setFragmentState("malformed");
    } finally {
      // Strip the secret from the URL bar and this tab's history entry.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const statusQuery = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => api.claim(claimId),
    retry: 1,
  });

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">Claim funds</h1>
      {statusQuery.isLoading ? (
        <p className="mt-6 text-[13px] text-ink-dim">Loading escrow status…</p>
      ) : statusQuery.isError || !statusQuery.data ? (
        <Notice tone="danger">
          This claim could not be found. The link may be malformed, or the escrow may be
          on a different network.
        </Notice>
      ) : (
        <ClaimBody
          claimId={claimId}
          status={statusQuery.data}
          secret={secret}
          fragmentState={fragmentState}
          refetch={() => statusQuery.refetch()}
        />
      )}
    </div>
  );
}

function ClaimBody({
  claimId,
  status,
  secret,
  fragmentState,
  refetch,
}: {
  claimId: string;
  status: ClaimStatusDto;
  secret: ClaimSecret | null;
  fragmentState: "pending" | "present" | "missing" | "malformed";
  refetch: () => void;
}) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const config = configQuery.data;

  const [pastedAddress, setPastedAddress] = useState("");
  const [result, setResult] = useState<{ signature: string } | null>(null);

  const expired = status.expiresAt !== 0 && status.expiresAt * 1000 < Date.now();

  // Local integrity check: does this seed actually belong to this claim id?
  const secretMatches = useMemo(() => {
    if (!secret || !config) return null;
    try {
      const bearer = deriveBearerPubkey(secret);
      const [pda] = deriveClaimPda(bearer, new PublicKey(config.programId));
      return pda.toBase58() === claimId;
    } catch {
      return false;
    }
  }, [secret, config, claimId]);

  const destination = useMemo(() => {
    if (wallet.publicKey) return wallet.publicKey;
    if (!pastedAddress) return null;
    try {
      return new PublicKey(pastedAddress.trim());
    } catch {
      return null;
    }
  }, [wallet.publicKey, pastedAddress]);

  const claim = useMutation({
    mutationFn: async () => {
      if (!secret || !config || !destination) throw new Error("not ready");
      const programId = new PublicKey(config.programId);
      const client = new GhostLinksClient({
        connection,
        programId,
        network: config.network,
      });

      let tx: Transaction;
      if (status.isNativeSol) {
        tx = await client.buildClaimSolTransaction({
          secret,
          recipient: destination,
          feePayer: wallet.publicKey ?? undefined,
        });
      } else {
        if (!wallet.publicKey) {
          throw new Error("token claims require a connected wallet in this version");
        }
        const mint = new PublicKey(status.assetMint);
        const ata = getAssociatedTokenAddressSync(mint, destination, true);
        const bearer = deriveBearerPubkey(secret);
        const [claimPda] = deriveClaimPda(bearer, programId);
        const [onChain, chainConfig] = await Promise.all([
          client.getClaim(claimPda),
          client.getConfig(),
        ]);
        if (!onChain) throw new Error("claim is no longer live on chain");
        // The signed message binds the OWNER of the destination token account.
        const message = buildClaimMessage({
          genesisHash: chainConfig.genesisHash,
          programId,
          claimPda,
          recipient: destination,
          nonce: onChain.nonce,
          expiresAt: onChain.expiresAt,
        });
        const signature = signClaimMessage(secret, message);
        tx = new Transaction().add(
          createAssociatedTokenAccountIdempotentInstruction(
            wallet.publicKey,
            ata,
            destination,
            mint,
          ),
          ed25519VerifyInstruction({ bearerPubkey: bearer, message, signature }),
          claimSplInstruction({
            programId,
            bearerPubkey: bearer,
            mint,
            recipientTokenAccount: ata,
            creator: onChain.creator,
          }),
        );
      }

      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;

      let signature: string;
      if (wallet.publicKey && wallet.sendTransaction) {
        tx.feePayer = wallet.publicKey;
        signature = await wallet.sendTransaction(tx, connection);
      } else if (config.sponsoredClaimsEnabled && config.relayerPubkey && status.isNativeSol) {
        // Walletless claim: the relayer pays the network fee only. The
        // transaction carries a signature, never the bearer seed.
        tx.feePayer = new PublicKey(config.relayerPubkey);
        const serialized = tx
          .serialize({ requireAllSignatures: false, verifySignatures: false })
          .toString("base64");
        const res = await api.sponsor({ publicId: claimId, transaction: serialized });
        signature = res.signature;
      } else {
        throw new Error("connect a wallet to pay the network fee for this claim");
      }

      const conf = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (conf.value.err) throw new Error("claim transaction failed");
      await api
        .confirm({ network: config.network, signature, publicId: claimId, kind: "claim" })
        .catch(() => null);
      return { signature };
    },
    onSuccess: (r) => {
      setResult(r);
      refetch();
    },
  });

  // ── Terminal states ──────────────────────────────────────────────────────
  if (result && config) {
    return (
      <div className="mt-6 space-y-4">
        <Notice tone="success">
          Funds claimed successfully to{" "}
          <span className="font-mono">{shortAddress(destination?.toBase58() ?? "")}</span>.
        </Notice>
        <a
          href={explorerTx(config.explorerUrl, config.network, result.signature)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-lg border border-border-strong px-4 py-2 text-[12.5px] font-medium text-ink-dim hover:text-ink"
        >
          View transaction in explorer ↗
        </a>
      </div>
    );
  }
  if (status.status === "claimed") {
    return <Notice tone="info">This Ghost Link has already been claimed.</Notice>;
  }
  if (status.status === "refunded") {
    return <Notice tone="info">This Ghost Link was refunded to its creator after expiry.</Notice>;
  }
  if (status.status === "unknown") {
    return (
      <Notice tone="info">
        This Ghost Link has been settled (claimed or refunded) and its escrow account is
        closed. Check the transaction history of the escrow address in an explorer for
        details.
      </Notice>
    );
  }
  if (expired) {
    return (
      <Notice tone="warn">
        This Ghost Link has expired and can now be refunded by its creator.
      </Notice>
    );
  }
  if (fragmentState === "missing" || fragmentState === "malformed") {
    return (
      <Notice tone="warn">
        This claim link is incomplete. The secret portion may have been removed when the
        link was copied. Ask the sender to share the full link again — everything after
        the “#” matters.
      </Notice>
    );
  }
  if (secretMatches === false) {
    return (
      <Notice tone="danger">
        This link’s secret does not belong to this claim. Ask the sender for the exact
        original link.
      </Notice>
    );
  }

  // ── Active claim ─────────────────────────────────────────────────────────
  return (
    <div className="mt-6 space-y-5">
      <div className="rounded-xl border border-border bg-surface p-4 text-[13px]">
        <SummaryRow k="Amount" v={formatAmount(status.amountRaw, status.tokenDecimals, status.tokenSymbol)} strong />
        <SummaryRow k="Asset" v={status.isNativeSol ? "Native SOL" : `SPL token · ${shortAddress(status.assetMint)}`} />
        <SummaryRow k="Created" v={formatUnix(status.createdAt)} />
        <SummaryRow k="Expiration" v={`${formatUnix(status.expiresAt)} (${relativeExpiry(status.expiresAt)})`} />
        <SummaryRow k="Network" v={status.network} />
      </div>

      <div>
        <p className="mb-2 text-[12.5px] font-medium text-ink-dim">Deliver funds to</p>
        {wallet.connected && wallet.publicKey ? (
          <p className="rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[12.5px]">
            {wallet.publicKey.toBase58()}
          </p>
        ) : (
          <div className="space-y-2">
            <button
              onClick={() => setVisible(true)}
              className="w-full rounded-lg border border-border-strong py-2.5 text-[13px] font-medium hover:border-accent-dim"
            >
              Connect a wallet
            </button>
            <p className="text-center text-[11.5px] text-ink-faint">or paste a Solana address</p>
            <input
              value={pastedAddress}
              onChange={(e) => setPastedAddress(e.target.value)}
              placeholder="Destination address"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[12.5px] outline-none focus:border-accent-dim"
            />
            {pastedAddress && !destination ? (
              <p className="text-[12px] text-danger">That is not a valid Solana address.</p>
            ) : null}
            {!status.isNativeSol && !wallet.connected ? (
              <p className="text-[12px] text-warn">
                Token claims currently require a connected wallet (it pays the network fee).
              </p>
            ) : null}
          </div>
        )}
      </div>

      {destination && config ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-[12.5px] text-ink-dim">
          <p className="mb-1 font-medium text-ink">Transaction to be submitted</p>
          <p>
            Ed25519 authorization (signed locally by this link’s bearer key, bound to{" "}
            <span className="font-mono">{shortAddress(destination.toBase58())}</span>) +
            ghost_links::{status.isNativeSol ? "claim_sol" : "claim_spl"} → sends{" "}
            {formatAmount(status.amountRaw, status.tokenDecimals, status.tokenSymbol)} from escrow{" "}
            <span className="font-mono">{shortAddress(claimId)}</span>.
            {wallet.connected
              ? " Your wallet pays the network fee (≈ 0.000005 SOL)."
              : " Network fee sponsored by the service relayer."}
          </p>
        </div>
      ) : null}

      {claim.isError ? (
        <Notice tone="danger">
          {claim.error instanceof Error ? claim.error.message : "The claim failed. Try again."}
        </Notice>
      ) : null}

      <button
        onClick={() => claim.mutate()}
        disabled={!destination || !secret || secretMatches !== true || claim.isPending}
        className="w-full rounded-lg bg-accent py-3 text-[13.5px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {claim.isPending ? "Claiming…" : "Claim funds"}
      </button>
      <p className="text-center text-[11.5px] leading-relaxed text-ink-faint">
        Don’t refresh this page — the secret was removed from the address bar and lives
        only in this tab. If you navigate away, reopen the original link.
      </p>
    </div>
  );
}

function SummaryRow({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-ink-faint">{k}</span>
      <span className={strong ? "font-semibold text-ink" : "text-ink-dim"}>{v}</span>
    </div>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: "info" | "warn" | "danger" | "success";
  children: React.ReactNode;
}) {
  const styles = {
    info: "border-border bg-surface text-ink-dim",
    warn: "border-warn/30 bg-warn/5 text-warn",
    danger: "border-danger/30 bg-danger/5 text-danger",
    success: "border-accent-dim/40 bg-accent/5 text-accent",
  }[tone];
  return (
    <div className={`mt-6 rounded-xl border p-4 text-[13.5px] leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}
