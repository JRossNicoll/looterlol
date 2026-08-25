"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams, type ReadonlyURLSearchParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import {
  EXPIRATION_OPTIONS,
  NATIVE_SOL_SENTINEL,
  protocolFee,
  rawToUi,
  uiToRaw,
} from "@ghost-links/shared";
import type { ClaimSecret } from "@ghost-links/shared";
import { GhostLinksClient } from "@ghost-links/sdk";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { StepIndicator } from "@/components/ghost-links/step-indicator";
import { TokenSelector } from "@/components/ghost-links/token-selector";
import { AmountInput } from "@/components/ghost-links/amount-input";
import { ExpirySelector } from "@/components/ghost-links/expiry-selector";
import { PrivateNoteField } from "@/components/ghost-links/private-note-field";
import { TransactionSummary } from "@/components/ghost-links/transaction-summary";
import { TransactionProgress } from "@/components/ghost-links/transaction-progress";
import { InlineAlert } from "@/components/ghost-links/inline-alert";
import { CreateSuccessPanel } from "@/components/ghost-links/create-success-panel";
import {
  PrimaryActionButton,
  type PrimaryActionState,
} from "@/components/ghost-links/primary-action-button";
import { api, type TokenInfoDto } from "@/lib/client-api";
import { displayNetwork, explorerTxHref, programAddress } from "@/lib/ghost-links/app-config";
import { expiryOptionDate } from "@/lib/ghost-links/formatting";
import type { ExpiryOption, TokenOption, TransactionStage } from "@/lib/ghost-links/types";
import {
  NETWORK_FEE_LAMPORTS,
  RENT_CLAIM_ACCOUNT_LAMPORTS,
  RENT_ESCROW_ATA_LAMPORTS,
  normalizeTxError,
} from "@/lib/ghost-links/tx-errors";
import { vaultStore } from "@/lib/vault";
import { BRANDING } from "@ghost-links/shared";
import { assertCluster, confirmTransaction, submitTransaction } from "@/lib/ghost-links/submit";

const STEPS = ["Configure", "Review", "Share"];
const NETWORK_FEE_SOL = rawToUi(NETWORK_FEE_LAMPORTS, 9);

type CreatedLink = {
  claimUrl: string;
  publicId: string;
  signature: string;
  qrPngHref: string;
  amountFormatted: string;
  symbol: string;
  expiresAtLabel: string;
};


/**
 * Prefill from the home-page quick start (/create?asset=&amount=&expiry=).
 * Every value is re-validated here — a query string is untrusted input, and
 * these only seed the form; the real amount/fee/expiry checks still run below.
 */
function prefillMint(params: ReadonlyURLSearchParams): string {
  const asset = params.get("asset");
  if (!asset || asset === "SOL") return NATIVE_SOL_SENTINEL;
  try {
    return new PublicKey(asset).toBase58();
  } catch {
    return NATIVE_SOL_SENTINEL;
  }
}

function prefillAmount(params: ReadonlyURLSearchParams): string {
  const amount = params.get("amount") ?? "";
  return /^\d+(\.\d+)?$/.test(amount) ? amount : "";
}

function prefillExpiry(params: ReadonlyURLSearchParams): ExpiryOption {
  const expiry = params.get("expiry");
  return EXPIRATION_OPTIONS.some((o) => o.id === expiry) ? (expiry as ExpiryOption) : "24h";
}

export default function CreatePage() {
  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Create a Looter Link"
        description="Escrow SOL or a supported token behind a one-time claim link. The link expires automatically and unclaimed funds return to you."
      />
      <FlowStatusBanner />
      <Suspense fallback={null}>
        <CreateFlow />
      </Suspense>
    </PageContainer>
  );
}

function CreateFlow() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();

  const searchParams = useSearchParams();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [mint, setMint] = useState<string>(() => prefillMint(searchParams));
  const [amount, setAmount] = useState(() => prefillAmount(searchParams));
  const [expiry, setExpiry] = useState<ExpiryOption>(() => prefillExpiry(searchParams));
  const [note, setNote] = useState("");
  const [saveLocally, setSaveLocally] = useState(true);
  const [stage, setStage] = useState<TransactionStage>("idle");
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);
  const [errorAction, setErrorAction] = useState<PrimaryActionState | null>(null);
  const [created, setCreated] = useState<CreatedLink | null>(null);
  const [linkRevealed, setLinkRevealed] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const tokensQuery = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });
  const config = configQuery.data;
  const apiTokens = useMemo(() => tokensQuery.data?.tokens ?? [], [tokensQuery.data]);

  // Real balances for the connected wallet (SOL via getBalance, SPL via ATA).
  const balancesQuery = useQuery({
    queryKey: ["balances", wallet.publicKey?.toBase58(), apiTokens.map((t) => t.mint).join(",")],
    enabled: Boolean(wallet.publicKey) && apiTokens.length > 0,
    queryFn: async () => {
      const owner = wallet.publicKey!;
      const entries = await Promise.all(
        apiTokens.map(async (t): Promise<[string, bigint]> => {
          try {
            if (t.mint === NATIVE_SOL_SENTINEL) {
              return [t.mint, BigInt(await connection.getBalance(owner, "confirmed"))];
            }
            const ata = getAssociatedTokenAddressSync(new PublicKey(t.mint), owner);
            const acct = await getAccount(connection, ata);
            return [t.mint, acct.amount];
          } catch {
            return [t.mint, 0n];
          }
        }),
      );
      return Object.fromEntries(entries) as Record<string, bigint>;
    },
  });
  const balances = balancesQuery.data;

  const tokens: TokenOption[] = useMemo(
    () =>
      apiTokens.map((t: TokenInfoDto): TokenOption => {
        const raw = balances?.[t.mint];
        return {
          mint: t.mint,
          symbol: t.symbol,
          name: t.name,
          decimals: t.decimals,
          enabled: t.enabled,
          ...(raw !== undefined
            ? { balanceRaw: raw.toString(), balanceFormatted: rawToUi(raw, t.decimals) }
            : {}),
        };
      }),
    [apiTokens, balances],
  );
  const selected = tokens.find((t) => t.mint === mint) ?? tokens[0];
  const isSol = mint === NATIVE_SOL_SENTINEL;

  // ── Amount validation — string/bigint only, never floating point ───────────
  const parsed = useMemo(() => {
    if (!selected || amount === "") return { raw: null as bigint | null, error: undefined as string | undefined };
    let raw: bigint;
    try {
      raw = uiToRaw(amount, selected.decimals);
    } catch {
      return { raw: null, error: `Enter a valid ${selected.symbol} amount.` };
    }
    if (raw <= 0n) return { raw: null, error: "Enter an amount greater than zero." };
    if (config && isSol) {
      if (raw < BigInt(config.minSolLamports))
        return { raw: null, error: `Minimum is ${rawToUi(BigInt(config.minSolLamports), 9)} SOL.` };
      if (raw > BigInt(config.maxSolLamports))
        return { raw: null, error: `Maximum is ${rawToUi(BigInt(config.maxSolLamports), 9)} SOL.` };
    }
    const bal = selected.balanceRaw !== undefined ? BigInt(selected.balanceRaw) : undefined;
    if (bal !== undefined && raw > bal)
      return { raw: null, error: `Amount exceeds your ${selected.symbol} balance.` };
    return { raw, error: undefined };
  }, [amount, selected, config, isSol]);

  const feeRaw = useMemo(
    () => (parsed.raw !== null && config ? protocolFee(parsed.raw, config.protocolFeeBps) : null),
    [parsed.raw, config],
  );

  const expiresAtDate = expiryOptionDate(expiry);
  const expiresAtLabel = expiresAtDate.toLocaleString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const summary = useMemo(() => {
    if (!selected || parsed.raw === null || feeRaw === null || !config) return null;
    const dec = selected.decimals;
    const rentLamports = isSol
      ? RENT_CLAIM_ACCOUNT_LAMPORTS
      : RENT_CLAIM_ACCOUNT_LAMPORTS + RENT_ESCROW_ATA_LAMPORTS;
    // For SOL, everything is denominated in SOL and sums cleanly. For SPL the
    // asset debit (amount+fee) is in the token; rent + network fee are in SOL.
    const totalDebit = isSol
      ? `${rawToUi(parsed.raw + feeRaw + rentLamports + NETWORK_FEE_LAMPORTS, 9)} SOL`
      : `${rawToUi(parsed.raw + feeRaw, dec)} ${selected.symbol} + ~${rawToUi(rentLamports + NETWORK_FEE_LAMPORTS, 9)} SOL`;
    return {
      recipientReceives: rawToUi(parsed.raw, dec),
      symbol: selected.symbol,
      protocolFee: `${rawToUi(feeRaw, dec)} ${selected.symbol}`,
      networkFee: `~${NETWORK_FEE_SOL} SOL`,
      accountRent: `~${rawToUi(rentLamports, 9)} SOL`,
      totalDebit,
      expiresAtLabel: `Expires ${expiresAtLabel}`,
      refundAddress: wallet.publicKey?.toBase58() ?? "your wallet",
      network: displayNetwork(),
      programAddress: programAddress(),
    };
  }, [selected, parsed.raw, feeRaw, config, isSol, expiresAtLabel, wallet.publicKey]);

  // The app config could not be loaded, or the server reported that its RPC is
  // unreachable. Surface this instead of a silently dead button (or a
  // misleading "insufficient balance" caused by unreadable balances).
  const configUnavailable = configQuery.isError || config?.rpcHealthy === false;

  // ── Primary action state on the configure step ─────────────────────────────
  const configureState: PrimaryActionState = configUnavailable
    ? "rpc-unavailable"
    : !wallet.connected
      ? "connect-wallet"
      : !config
        ? "enter-amount"
        : parsed.raw === null
          ? "enter-amount"
          : "review-transfer";

  const busy =
    stage === "preparing" ||
    stage === "awaiting-signature" ||
    stage === "submitted" ||
    stage === "confirming";

  const reviewState: PrimaryActionState =
    stage === "preparing"
      ? "preparing"
      : stage === "awaiting-signature"
        ? "awaiting-signature"
        : stage === "submitted"
          ? "submitted"
          : stage === "confirming"
            ? "confirming"
            : stage === "confirmed"
              ? "confirmed"
              : errorAction ?? "review-transfer";

  const runCreate = useCallback(async () => {
    if (!wallet.publicKey || !wallet.sendTransaction) return;
    if (!config || !selected || parsed.raw === null) return;
    setErrorMessage(undefined);
    setErrorAction(null);
    try {
      setStage("preparing");
      const client = new GhostLinksClient({
        connection,
        programId: new PublicKey(config.programId),
        network: config.network,
        appOrigin: window.location.origin,
      });
      const option = EXPIRATION_OPTIONS.find((o) => o.id === expiry)!;
      const expiresAt = BigInt(Math.floor(Date.now() / 1000) + option.seconds);

      const prepared = isSol
        ? await client.createSolClaim({
            amountLamports: parsed.raw,
            expiresAt,
            creator: wallet.publicKey,
          })
        : await client.createSplClaim({
            mint: new PublicKey(mint),
            amountRaw: parsed.raw,
            expiresAt,
            creator: wallet.publicKey,
          });

      // Advisory server quote (public bearer key only — never the seed).
      await api
        .prepare({
          network: config.network,
          asset: isSol ? "SOL" : mint,
          amountRaw: parsed.raw.toString(),
          expiration: expiry,
          creator: wallet.publicKey.toBase58(),
          bearerPubkey: prepared.bearerPubkey.toBase58(),
        })
        .catch(() => null);

      await assertCluster(connection, config.genesisHash);
      setStage("awaiting-signature");
      const signature = await submitTransaction(wallet, connection, prepared.transaction);
      setStage("submitted");

      setStage("confirming");
      await confirmTransaction(connection, signature, prepared.transaction);

      // A wallet signature alone is not success — verify the account exists.
      const onChain = await client.getClaim(prepared.claimPda);
      if (!onChain) throw new Error("claim account was not created; funds were not moved");

      await api
        .register({
          network: config.network,
          publicId: prepared.publicClaimId,
          bearerPubkey: prepared.bearerPubkey.toBase58(),
          creator: wallet.publicKey.toBase58(),
          assetMint: isSol ? NATIVE_SOL_SENTINEL : mint,
          amountRaw: parsed.raw.toString(),
          expiresAt: Number(expiresAt),
          creationSignature: signature,
        })
        .catch(() => null);

      if (saveLocally) {
        await vaultStore(
          {
            publicId: prepared.publicClaimId,
            createdAt: Date.now(),
            network: config.network,
            memo: note || undefined,
          },
          prepared.secret as ClaimSecret,
        );
      }

      const qrPngHref = await QRCode.toDataURL(prepared.claimUrl!, {
        margin: 1,
        width: 240,
        color: { dark: "#0b0d0c", light: "#ffffff" },
      });

      setCreated({
        claimUrl: prepared.claimUrl!,
        publicId: prepared.publicClaimId,
        signature,
        qrPngHref,
        amountFormatted: rawToUi(parsed.raw, selected.decimals),
        symbol: selected.symbol,
        expiresAtLabel,
      });
      setStage("confirmed");
      setStep(2);
    } catch (error) {
      const normalized = normalizeTxError(error);
      setErrorAction(normalized.action);
      setErrorMessage(normalized.message);
      setStage("failed");
    }
  }, [
    wallet,
    config,
    selected,
    parsed.raw,
    connection,
    expiry,
    isSol,
    mint,
    saveLocally,
    note,
    expiresAtLabel,
  ]);

  const handleCopy = useCallback(async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created.claimUrl);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 1800);
  }, [created]);

  const exportRecovery = useCallback(async () => {
    const { vaultExport } = await import("@/lib/vault");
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
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Export failed");
    }
  }, []);

  const resetFlow = useCallback(() => {
    setStep(0);
    setStage("idle");
    setAmount("");
    setNote("");
    setCreated(null);
    setLinkRevealed(false);
    setLinkCopied(false);
    setAcknowledged(false);
    setErrorMessage(undefined);
    setErrorAction(null);
  }, []);

  // ── Success step ───────────────────────────────────────────────────────────
  if (step === 2 && created) {
    return (
      <div className="flex flex-col gap-4">
        <StepIndicator steps={STEPS} current={2} />
        <CreateSuccessPanel
          amountFormatted={created.amountFormatted}
          symbol={created.symbol}
          expiresAtLabel={created.expiresAtLabel}
          transactionSignature={created.signature}
          explorerHref={explorerTxHref(created.signature)}
          qrValue={created.claimUrl}
          qrDownloadHref={created.qrPngHref}
          claimLink={{
            maskedLink: maskClaimUrl(created.claimUrl),
            revealedLink: created.claimUrl,
            isRevealed: linkRevealed,
            isCopied: linkCopied,
            onReveal: () => setLinkRevealed(true),
            onHide: () => setLinkRevealed(false),
            onCopy: handleCopy,
          }}
          onExportRecovery={exportRecovery}
        />
        <label className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/5 p-3 text-[12px] leading-relaxed text-text-secondary">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="mt-0.5 size-3.5 accent-[var(--accent)]"
          />
          I understand that if this link is lost and I have no recovery copy, the funds are
          locked until it expires, after which I can refund them from the dashboard.
        </label>
        <button
          type="button"
          onClick={resetFlow}
          disabled={!acknowledged}
          className="inline-flex h-8 items-center self-center rounded-md px-3 text-xs text-text-secondary transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          Create another {BRANDING.linksProductName}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <StepIndicator steps={STEPS} current={step} />

      {step === 0 ? (
        <div className="flex flex-col gap-4 surface-raise rounded-lg border border-border bg-surface p-4">
          {configUnavailable ? (
            <InlineAlert tone="warning" title="Service temporarily unavailable">
              The app could not reach its Solana network. Creating a link is disabled until the
              connection is restored — please try again shortly.
            </InlineAlert>
          ) : !wallet.connected ? (
            <InlineAlert tone="info" title="Wallet not connected">
              Connect a Solana wallet to fund a Looter Link. You can configure the transfer first.
            </InlineAlert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-secondary">Asset</span>
            <TokenSelector tokens={tokens} selectedMint={mint} onSelectToken={setMint} />
          </div>

          <AmountInput
            value={amount}
            onChange={setAmount}
            symbol={selected?.symbol ?? ""}
            balanceFormatted={wallet.connected ? selected?.balanceFormatted : undefined}
            onMax={
              wallet.connected && selected?.balanceFormatted
                ? () => setAmount(selected.balanceFormatted ?? "")
                : undefined
            }
            error={parsed.error}
          />

          <ExpirySelector value={expiry} onChangeExpiry={setExpiry} />

          <PrivateNoteField value={note} onChange={setNote} />

          <label className="flex items-start gap-2.5 text-[12px] leading-relaxed text-text-muted">
            <input
              type="checkbox"
              checked={saveLocally}
              onChange={(e) => setSaveLocally(e.target.checked)}
              className="mt-0.5 size-3.5 accent-[var(--accent)]"
            />
            Keep an encrypted recovery copy of this link in this browser so the dashboard can
            re-show it. Clearing browser data removes it.
          </label>

          <PrimaryActionButton
            state={configureState}
            onClick={
              configureState === "connect-wallet"
                ? () => setVisible(true)
                : configureState === "rpc-unavailable"
                  ? () => void configQuery.refetch()
                  : configureState === "review-transfer"
                    ? () => setStep(1)
                    : undefined
            }
          />
        </div>
      ) : null}

      {step === 1 && summary ? (
        <div className="flex flex-col gap-4">
          <TransactionSummary data={summary} />

          <TransactionProgress stage={stage} errorMessage={stage === "failed" ? errorMessage : undefined} />

          <PrimaryActionButton
            state={reviewState}
            onClick={stage === "idle" || stage === "failed" ? () => void runCreate() : undefined}
          />

          <button
            type="button"
            onClick={() => {
              setStage("idle");
              setErrorAction(null);
              setErrorMessage(undefined);
              setStep(0);
            }}
            disabled={busy}
            className="inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2.5 text-xs text-text-secondary transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to configure
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Public claim id kept visible; the fragment (bearer seed) masked. */
function maskClaimUrl(url: string): string {
  const [base, fragment] = url.split("#");
  if (!fragment) return url;
  return `${base}#${"•".repeat(12)}`;
}
