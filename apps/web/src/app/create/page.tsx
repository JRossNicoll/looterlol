"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import QRCode from "qrcode";
import {
  EXPIRATION_OPTIONS,
  NATIVE_SOL_SENTINEL,
  protocolFee,
  rawToUi,
  toHex,
  uiToRaw,
} from "@ghost-links/shared";
import type { ClaimSecret } from "@ghost-links/shared";
import { GhostLinksClient } from "@ghost-links/sdk";
import { api } from "@/lib/client-api";
import { vaultStore } from "@/lib/vault";
import { formatUnix } from "@/lib/format";

const formSchema = z.object({
  asset: z.string().min(1),
  amount: z.string().regex(/^\d+(\.\d+)?$/, "Enter a positive number"),
  expiration: z.enum(["1h", "24h", "7d", "30d", "never"]),
  memo: z.string().max(120).optional(),
  saveLocally: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

type Stage =
  | { name: "form" }
  | { name: "signing" }
  | { name: "confirming"; signature: string }
  | {
      name: "success";
      claimUrl: string;
      publicId: string;
      signature: string;
      qrDataUrl: string;
    }
  | { name: "error"; message: string };

export default function CreatePage() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [stage, setStage] = useState<Stage>({ name: "form" });
  const [acknowledged, setAcknowledged] = useState(false);

  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const tokensQuery = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { asset: "SOL", amount: "", expiration: "24h", memo: "", saveLocally: true },
  });
  const values = form.watch();

  const config = configQuery.data;
  const tokens = tokensQuery.data?.tokens ?? [];
  const selectedToken = tokens.find((t) =>
    values.asset === "SOL" ? t.mint === NATIVE_SOL_SENTINEL : t.mint === values.asset,
  );

  const quote = useMemo(() => {
    if (!config || !selectedToken || !values.amount || !/^\d+(\.\d+)?$/.test(values.amount)) {
      return null;
    }
    try {
      const raw = uiToRaw(values.amount, selectedToken.decimals);
      if (raw <= 0n) return null;
      const fee = protocolFee(raw, config.protocolFeeBps);
      return { raw, fee, total: raw + fee };
    } catch {
      return null;
    }
  }, [config, selectedToken, values.amount]);

  const create = useMutation({
    mutationFn: async (v: FormValues) => {
      if (!wallet.publicKey || !wallet.sendTransaction) throw new Error("connect a wallet first");
      if (!config || !selectedToken || !quote) throw new Error("form is incomplete");

      const client = new GhostLinksClient({
        connection,
        programId: new PublicKey(config.programId),
        network: config.network,
        appOrigin: window.location.origin,
      });

      const option = EXPIRATION_OPTIONS.find((o) => o.id === v.expiration)!;
      const expiresAt =
        option.seconds === null ? 0n : BigInt(Math.floor(Date.now() / 1000) + option.seconds);

      setStage({ name: "signing" });
      const prepared =
        v.asset === "SOL"
          ? await client.createSolClaim({
              amountLamports: quote.raw,
              expiresAt,
              creator: wallet.publicKey,
            })
          : await client.createSplClaim({
              mint: new PublicKey(v.asset),
              amountRaw: quote.raw,
              expiresAt,
              creator: wallet.publicKey,
            });

      // Server-side quote for parity (commitment only — never the secret).
      await api
        .prepare({
          network: config.network,
          asset: v.asset,
          amountRaw: quote.raw.toString(),
          expiration: v.expiration,
          creator: wallet.publicKey.toBase58(),
          commitment: toHex(prepared.commitment),
        })
        .catch(() => null); // advisory only

      const signature = await wallet.sendTransaction(prepared.transaction, connection);
      setStage({ name: "confirming", signature });
      const latest = await connection.getLatestBlockhash("confirmed");
      const conf = await connection.confirmTransaction(
        { signature, ...latest },
        "confirmed",
      );
      if (conf.value.err) throw new Error("transaction failed on-chain");

      // A wallet signature alone is not success: verify the account exists.
      const onChain = await client.getClaim(prepared.claimPda);
      if (!onChain) throw new Error("claim account was not created; funds were not moved");

      await api
        .register({
          network: config.network,
          publicId: prepared.publicClaimId,
          commitment: toHex(prepared.commitment),
          creator: wallet.publicKey.toBase58(),
          assetMint: v.asset === "SOL" ? NATIVE_SOL_SENTINEL : v.asset,
          amountRaw: quote.raw.toString(),
          expiresAt: Number(expiresAt),
          creationSignature: signature,
        })
        .catch(() => null); // indexer will backfill if this fails

      if (v.saveLocally) {
        await vaultStore(
          {
            publicId: prepared.publicClaimId,
            createdAt: Date.now(),
            network: config.network,
            memo: v.memo || undefined,
          },
          prepared.secret as ClaimSecret,
        );
      }

      const qrDataUrl = await QRCode.toDataURL(prepared.claimUrl!, {
        margin: 1,
        width: 220,
        color: { dark: "#0c0e11", light: "#e8eaed" },
      });
      return { claimUrl: prepared.claimUrl!, publicId: prepared.publicClaimId, signature, qrDataUrl };
    },
    onSuccess: (r) => setStage({ name: "success", ...r }),
    onError: (e) => setStage({ name: "error", message: e instanceof Error ? e.message : "failed" }),
  });

  if (stage.name === "success") {
    return (
      <SuccessView
        {...stage}
        acknowledged={acknowledged}
        setAcknowledged={setAcknowledged}
        onReset={() => {
          setAcknowledged(false);
          form.reset();
          setStage({ name: "form" });
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">Create a Ghost Link</h1>
      <p className="mt-1.5 text-[13px] text-ink-dim">
        Funds go into a non-custodial on-chain escrow. Anyone holding the resulting link
        can claim them.
      </p>

      <form
        className="mt-8 space-y-5"
        onSubmit={form.handleSubmit((v) => create.mutate(v))}
      >
        <Field label="Asset">
          <select
            {...form.register("asset")}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent-dim"
          >
            {tokens.map((t) => (
              <option key={t.mint} value={t.mint === NATIVE_SOL_SENTINEL ? "SOL" : t.mint}>
                {t.symbol}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Amount" error={form.formState.errors.amount?.message}>
          <input
            {...form.register("amount")}
            inputMode="decimal"
            placeholder={values.asset === "SOL" ? "0.5" : "25"}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-sm outline-none focus:border-accent-dim"
          />
          {config && values.asset === "SOL" ? (
            <p className="mt-1 text-[11.5px] text-ink-faint">
              Min {rawToUi(BigInt(config.minSolLamports), 9)} SOL · Max{" "}
              {rawToUi(BigInt(config.maxSolLamports), 9)} SOL
            </p>
          ) : null}
        </Field>

        <Field label="Expiration">
          <div className="grid grid-cols-5 gap-1.5">
            {EXPIRATION_OPTIONS.map((o) => (
              <label
                key={o.id}
                className={`cursor-pointer rounded-lg border px-2 py-2 text-center text-[12px] transition-colors ${
                  values.expiration === o.id
                    ? "border-accent-dim bg-surface-2 text-ink"
                    : "border-border bg-surface text-ink-dim hover:text-ink"
                }`}
              >
                <input type="radio" value={o.id} {...form.register("expiration")} className="sr-only" />
                {o.label.replace("No expiration", "Never")}
              </label>
            ))}
          </div>
          {values.expiration === "never" ? (
            <p className="mt-2 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-[12px] leading-relaxed text-warn">
              A link without expiration can never be refunded. If the link is lost, the
              funds are permanently locked. Choose this only if you are certain.
            </p>
          ) : null}
        </Field>

        <Field label="Private memo (optional)">
          <input
            {...form.register("memo")}
            maxLength={120}
            placeholder="Stored only in your browser — never uploaded"
            className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent-dim"
          />
        </Field>

        <label className="flex items-start gap-2.5 text-[13px] text-ink-dim">
          <input type="checkbox" {...form.register("saveLocally")} className="mt-0.5 accent-[#34d3a6]" />
          Keep an encrypted copy of this link in this browser so the dashboard can
          re-show it. Clearing browser data will remove it.
        </label>

        {quote && selectedToken && config ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-[13px]">
            <Row k="Deposit (recipient receives)" v={`${rawToUi(quote.raw, selectedToken.decimals)} ${selectedToken.symbol}`} />
            <Row
              k={`Protocol fee (${(config.protocolFeeBps / 100).toFixed(2)}%)`}
              v={`${rawToUi(quote.fee, selectedToken.decimals)} ${selectedToken.symbol}`}
            />
            <Row k="Network fee" v="≈ 0.000005 SOL + one-time rent ≈ 0.0021 SOL" />
            <Row k="Total debit" v={`${rawToUi(quote.total, selectedToken.decimals)} ${selectedToken.symbol}`} />
            <Row
              k="Expires"
              v={
                values.expiration === "never"
                  ? "Never (not refundable)"
                  : formatUnix(
                      Math.floor(Date.now() / 1000) +
                        (EXPIRATION_OPTIONS.find((o) => o.id === values.expiration)?.seconds ?? 0),
                    )
              }
            />
            <Row k="Refund policy" v="Creator only, after expiry" />
            <Row k="Revocability" v="Cannot be cancelled before expiry" />
            <Row k="Network" v={config.network} />
            <Row k="Program" v={<span className="font-mono text-[11.5px]">{config.programId}</span>} />
          </div>
        ) : null}

        {stage.name === "error" ? (
          <p className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-[12.5px] text-danger">
            {stage.message}
          </p>
        ) : null}

        {wallet.connected ? (
          <button
            type="submit"
            disabled={!quote || create.isPending}
            className="w-full rounded-lg bg-accent py-3 text-[13.5px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {stage.name === "signing"
              ? "Waiting for wallet…"
              : stage.name === "confirming"
                ? "Confirming on-chain…"
                : "Review in wallet & deposit"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setVisible(true)}
            className="w-full rounded-lg border border-border-strong py-3 text-[13.5px] font-semibold text-ink hover:border-accent-dim"
          >
            Connect a wallet to continue
          </button>
        )}
      </form>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-[12.5px] font-medium text-ink-dim">{label}</label>
      {children}
      {error ? <p className="mt-1 text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-ink-faint">{k}</span>
      <span className="text-right text-ink-dim">{v}</span>
    </div>
  );
}

function SuccessView({
  claimUrl,
  publicId,
  signature,
  qrDataUrl,
  acknowledged,
  setAcknowledged,
  onReset,
}: {
  claimUrl: string;
  publicId: string;
  signature: string;
  qrDataUrl: string;
  acknowledged: boolean;
  setAcknowledged: (v: boolean) => void;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">Ghost Link created</h1>
      <p className="mt-1.5 text-[13px] text-ink-dim">
        Deposit confirmed on-chain. Share this link with the recipient — anyone who has
        it can claim the funds.
      </p>

      <div className="mt-6 space-y-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="mb-2 text-[12px] font-medium text-ink-faint">Claim link</p>
          <p className="break-all rounded-lg bg-surface-2 p-3 font-mono text-[12px] leading-relaxed">
            {claimUrl}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(claimUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="rounded-lg bg-accent px-4 py-2 text-[12.5px] font-semibold text-bg"
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              href={qrDataUrl}
              download={`ghost-link-${publicId.slice(0, 8)}.png`}
              className="rounded-lg border border-border-strong px-4 py-2 text-[12.5px] font-medium text-ink-dim hover:text-ink"
            >
              Download QR card
            </a>
          </div>
        </div>

        <div className="flex items-start gap-4 rounded-xl border border-border bg-surface p-4">
          {/* QR contains the full link incl. secret — treat like cash */}
          <img src={qrDataUrl} alt="Claim link QR code" className="size-[110px] rounded-md" />
          <p className="text-[12.5px] leading-relaxed text-ink-dim">
            The QR encodes the complete link, including the secret. Anyone who scans or
            screenshots it can claim the funds. Treat it like cash.
          </p>
        </div>

        <p className="text-[12px] text-ink-faint">
          Deposit transaction: <span className="select-all font-mono">{signature}</span>
        </p>

        <label className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/5 p-4 text-[12.5px] leading-relaxed text-ink-dim">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="mt-0.5 accent-[#d9a441]"
          />
          I understand that if this link is lost and I have no recovery copy, the funds
          are inaccessible until the link expires (and permanently if it never expires).
        </label>

        <button
          onClick={onReset}
          disabled={!acknowledged}
          className="w-full rounded-lg border border-border-strong py-3 text-[13.5px] font-semibold text-ink transition-colors hover:border-accent-dim disabled:opacity-40"
        >
          Done — create another
        </button>
      </div>
    </div>
  );
}
