"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { decodeSecret, rawToUi } from "@ghost-links/shared";
import type { ClaimSecret } from "@ghost-links/shared";
import {
  GhostLinksClient,
  buildClaimMessage,
  claimSplInstruction,
  deriveBearerPubkey,
  deriveClaimPda,
  ed25519VerifyInstruction,
  signClaimMessage,
} from "@ghost-links/sdk";
import { PageContainer } from "@/components/ghost-links/page-container";
import { ClaimPanel, type ClaimDestinationMode } from "@/components/ghost-links/claim-panel";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { api, type ClaimStatusDto } from "@/lib/client-api";
import { displayNetwork, explorerTxHref } from "@/lib/ghost-links/app-config";
import type {
  ClaimPageState,
  GhostClaimDisplay,
  TransactionStage,
} from "@/lib/ghost-links/types";
import { normalizeTxError } from "@/lib/ghost-links/tx-errors";

/**
 * The claim page.
 *
 * SECURITY: the bearer seed lives in the URL fragment. It is read once on
 * mount, decoded into local component state, and immediately removed from the
 * address bar and this tab's history via history.replaceState. It is NEVER
 * passed to the presentational ClaimPanel (which receives only display state),
 * never server-rendered, never sent to any API, never logged. Claiming uses it
 * locally to produce a recipient-bound Ed25519 signature; only the signature —
 * not the seed — enters the transaction.
 */
export default function ClaimPage({ params }: { params: Promise<{ claimId: string }> }) {
  const { claimId } = use(params);
  return (
    <PageContainer width="narrow">
      <FlowStatusBanner />
      <ClaimController claimId={claimId} />
    </PageContainer>
  );
}

function ClaimController({ claimId }: { claimId: string }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();

  const [secret, setSecret] = useState<ClaimSecret | null>(null);
  const [fragment, setFragment] = useState<"pending" | "present" | "missing" | "malformed">(
    "pending",
  );
  const [destinationMode, setDestinationMode] = useState<ClaimDestinationMode>("connected");
  const [manualAddress, setManualAddress] = useState("");
  const [stage, setStage] = useState<TransactionStage>("idle");
  const [claimSig, setClaimSig] = useState<string | null>(null);
  const [claimErr, setClaimErr] = useState<string | undefined>(undefined);

  // Read the fragment once, then strip it from history (see security note).
  useEffect(() => {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) {
      setFragment("missing");
      return;
    }
    try {
      setSecret(decodeSecret(raw));
      setFragment("present");
    } catch {
      setFragment("malformed");
    } finally {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const statusQuery = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => api.claim(claimId),
    retry: 1,
  });
  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const status = statusQuery.data;
  const config = configQuery.data;

  const expired = useMemo(
    () => Boolean(status && status.expiresAt !== 0 && status.expiresAt * 1000 < Date.now()),
    [status],
  );

  // Local integrity check — does the seed belong to this claim id? No oracle
  // beyond pass/fail; identical to the working implementation.
  const secretMatches = useMemo(() => {
    if (!secret || !config) return null;
    try {
      const [pda] = deriveClaimPda(deriveBearerPubkey(secret), new PublicKey(config.programId));
      return pda.toBase58() === claimId;
    } catch {
      return false;
    }
  }, [secret, config, claimId]);

  const destination = useMemo(() => {
    if (destinationMode === "connected") return wallet.publicKey ?? null;
    if (!manualAddress.trim()) return null;
    try {
      return new PublicKey(manualAddress.trim());
    } catch {
      return null;
    }
  }, [destinationMode, wallet.publicKey, manualAddress]);

  const manualAddressError =
    destinationMode === "manual" && manualAddress.trim().length > 0 && destination === null
      ? "This does not look like a valid Solana address."
      : undefined;

  // Map the real status + local checks to the v0 ClaimPageState.
  const pageState: ClaimPageState = useMemo(() => {
    if (statusQuery.isLoading || fragment === "pending") return "loading";
    if (statusQuery.isError || !status) return "invalid";
    if (status.status === "claimed") return "already-claimed";
    if (status.status === "refunded") return "refunded";
    if (status.status === "unknown") return "already-claimed";
    if (expired) return "expired";
    if (fragment === "missing" || fragment === "malformed") return "missing-fragment";
    if (secretMatches === false) return "invalid";
    return "valid";
  }, [statusQuery.isLoading, statusQuery.isError, status, fragment, expired, secretMatches]);

  const claim: GhostClaimDisplay | null = useMemo(() => {
    if (!status) return null;
    return statusToDisplay(status);
  }, [status]);

  const runClaim = useCallback(async () => {
    if (!secret || !config || !status || !destination) return;
    setClaimErr(undefined);
    try {
      setStage("preparing");
      const programId = new PublicKey(config.programId);
      const client = new GhostLinksClient({ connection, programId, network: config.network });

      let tx: Transaction;
      if (status.isNativeSol) {
        tx = await client.buildClaimSolTransaction({
          secret,
          recipient: destination,
          feePayer: wallet.publicKey ?? undefined,
        });
      } else {
        if (!wallet.publicKey) throw new Error("token claims require a connected wallet");
        const mintPk = new PublicKey(status.assetMint);
        const ata = getAssociatedTokenAddressSync(mintPk, destination, true);
        const bearer = deriveBearerPubkey(secret);
        const [claimPda] = deriveClaimPda(bearer, programId);
        const [onChain, chainConfig] = await Promise.all([
          client.getClaim(claimPda),
          client.getConfig(),
        ]);
        if (!onChain) throw new Error("claim is no longer live on chain");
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
          createAssociatedTokenAccountIdempotentInstruction(wallet.publicKey, ata, destination, mintPk),
          ed25519VerifyInstruction({ bearerPubkey: bearer, message, signature }),
          claimSplInstruction({
            programId,
            bearerPubkey: bearer,
            mint: mintPk,
            recipientTokenAccount: ata,
            creator: onChain.creator,
          }),
        );
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;

      let signature: string;
      if (wallet.publicKey && wallet.sendTransaction) {
        tx.feePayer = wallet.publicKey;
        setStage("awaiting-signature");
        signature = await wallet.sendTransaction(tx, connection);
      } else if (config.sponsoredClaimsEnabled && config.relayerPubkey && status.isNativeSol) {
        // Walletless claim: the relayer pays the network fee. The transaction
        // carries only the bearer signature, never the seed.
        tx.feePayer = new PublicKey(config.relayerPubkey);
        setStage("submitted");
        const serialized = tx
          .serialize({ requireAllSignatures: false, verifySignatures: false })
          .toString("base64");
        signature = (await api.sponsor({ publicId: claimId, transaction: serialized })).signature;
      } else {
        throw new Error("connect a wallet to pay the network fee for this claim");
      }

      setStage("confirming");
      const conf = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (conf.value.err) throw new Error("claim transaction failed");
      await api
        .confirm({ network: config.network, signature, publicId: claimId, kind: "claim" })
        .catch(() => null);
      setClaimSig(signature);
      setStage("confirmed");
      void statusQuery.refetch();
    } catch (error) {
      setClaimErr(normalizeTxError(error).message);
      setStage("failed");
    }
  }, [secret, config, status, destination, connection, wallet, claimId, statusQuery]);

  if (!claim) {
    return (
      <ClaimPanel
        state={pageState === "valid" ? "loading" : pageState}
        claim={PLACEHOLDER_CLAIM}
        network={displayNetwork()}
        walletStatus={wallet.connected ? "connected" : "disconnected"}
        destinationMode={destinationMode}
        manualAddress={manualAddress}
        stage="idle"
        onConnectWallet={() => setVisible(true)}
        onChangeDestinationMode={setDestinationMode}
        onChangeManualAddress={setManualAddress}
        onClaim={() => {}}
      />
    );
  }

  // Reflect a successful claim in the display claim so the panel's success
  // terminal state shows the signature.
  const displayClaim: GhostClaimDisplay =
    stage === "confirmed" && claimSig ? { ...claim, transactionSignature: claimSig } : claim;

  return (
    <ClaimPanel
      state={pageState}
      claim={displayClaim}
      network={displayNetwork()}
      walletStatus={wallet.connected ? "connected" : wallet.connecting ? "connecting" : "disconnected"}
      walletAddress={wallet.publicKey?.toBase58()}
      destinationMode={destinationMode}
      manualAddress={manualAddress}
      manualAddressError={manualAddressError}
      stage={stage}
      claimErrorMessage={claimErr}
      explorerHref={claimSig ? explorerTxHref(claimSig) : undefined}
      onConnectWallet={() => setVisible(true)}
      onChangeDestinationMode={setDestinationMode}
      onChangeManualAddress={setManualAddress}
      onClaim={() => void runClaim()}
    />
  );
}

function statusToDisplay(s: ClaimStatusDto): GhostClaimDisplay {
  const expired = s.expiresAt !== 0 && s.expiresAt * 1000 < Date.now();
  const status =
    s.status === "claimed"
      ? "claimed"
      : s.status === "refunded"
        ? "refunded"
        : s.status === "unknown"
          ? "claimed"
          : expired
            ? "expired"
            : "active";
  return {
    id: s.publicId,
    claimAddress: s.publicId,
    creatorAddress: s.creator,
    assetMint: s.isNativeSol ? undefined : s.assetMint,
    symbol: s.tokenSymbol,
    amountRaw: s.amountRaw,
    amountFormatted: rawToUi(BigInt(s.amountRaw), s.tokenDecimals),
    createdAt: new Date(s.createdAt * 1000).toISOString(),
    expiresAt: new Date(s.expiresAt * 1000).toISOString(),
    status,
    transactionSignature: s.claimSignature ?? s.refundSignature ?? undefined,
    recoveryAvailable: false,
  };
}

const PLACEHOLDER_CLAIM: GhostClaimDisplay = {
  id: "",
  claimAddress: "",
  creatorAddress: "",
  symbol: "",
  amountRaw: "0",
  amountFormatted: "0",
  createdAt: new Date(0).toISOString(),
  expiresAt: new Date(0).toISOString(),
  status: "active",
  recoveryAvailable: false,
};
