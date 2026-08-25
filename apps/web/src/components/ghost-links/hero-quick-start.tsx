"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { EXPIRATION_OPTIONS, NATIVE_SOL_SENTINEL } from "@ghost-links/shared";
import { api } from "@/lib/client-api";
import { displayNetwork } from "@/lib/ghost-links/app-config";
import { GhostLinksLogo } from "./ghost-links-logo";
import { NetworkBadge } from "./network-badge";
import type { ExpiryOption } from "@/lib/ghost-links/types";

/**
 * Home-page quick start. This is a real form, not an illustration: the asset
 * list comes from /api/v1/tokens and the values the visitor picks here are
 * carried into /create as query parameters, so what they see is what the
 * create page opens with.
 *
 * It deliberately does NOT duplicate the create page's wallet, balance, fee or
 * transaction logic — that lives in one place. This only collects intent and
 * hands off.
 */
export function HeroQuickStart() {
  const router = useRouter();
  const network = displayNetwork();

  const tokensQuery = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });
  const tokens = useMemo(() => tokensQuery.data?.tokens ?? [], [tokensQuery.data]);

  const [mint, setMint] = useState<string>(NATIVE_SOL_SENTINEL);
  const [amount, setAmount] = useState("2.5");
  const [expiry, setExpiry] = useState<ExpiryOption>("24h");

  const selected = tokens.find((t) => t.mint === mint) ?? tokens[0];
  const symbol = selected?.symbol ?? "SOL";
  // The recipient receives exactly the deposit; the protocol fee is charged on
  // top at creation, so this mirrors the entered amount rather than deducting.
  const receives = /^\d+(\.\d+)?$/.test(amount) && Number(amount) > 0 ? amount : "—";

  const go = () => {
    const params = new URLSearchParams({
      asset: mint === NATIVE_SOL_SENTINEL ? "SOL" : mint,
      expiry,
    });
    if (/^\d+(\.\d+)?$/.test(amount)) params.set("amount", amount);
    router.push(`/create?${params.toString()}`);
  };

  return (
    <div className="w-full max-w-md lg:ml-auto">
      <div className="surface-raise rounded-lg border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <GhostLinksLogo size={16} />
            <span className="text-xs font-medium">New Looter Link</span>
          </div>
          <NetworkBadge network={network} />
        </div>

        <div className="flex flex-col gap-3 p-4">
          {/* Asset */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-raised px-3 py-2.5 focus-within:border-accent/60">
            <label htmlFor="hero-asset" className="text-xs text-text-muted">
              Asset
            </label>
            {tokens.length > 1 ? (
              <select
                id="hero-asset"
                value={mint}
                onChange={(e) => setMint(e.target.value)}
                className="cursor-pointer bg-transparent text-right font-mono text-sm font-medium text-foreground outline-none"
              >
                {tokens.map((t) => (
                  <option key={t.mint} value={t.mint} className="bg-surface-raised">
                    {t.symbol}
                  </option>
                ))}
              </select>
            ) : (
              <span id="hero-asset" className="font-mono text-sm font-medium">
                {symbol}
              </span>
            )}
          </div>

          {/* Amount */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-raised px-3 py-2.5 focus-within:border-accent/60">
            <label htmlFor="hero-amount" className="shrink-0 text-xs text-text-muted">
              Amount
            </label>
            <div className="flex min-w-0 items-baseline gap-1.5">
              <input
                id="hero-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(e) => {
                  const next = e.target.value;
                  if (/^\d*\.?\d*$/.test(next)) setAmount(next);
                }}
                placeholder="0.0"
                aria-label={`Amount in ${symbol}`}
                className="w-24 min-w-0 bg-transparent text-right font-mono text-sm font-medium text-foreground outline-none placeholder:text-text-muted"
              />
              <span className="font-mono text-sm font-medium text-text-secondary">{symbol}</span>
            </div>
          </div>

          {/* Expiry */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-raised px-3 py-2.5 focus-within:border-accent/60">
            <label htmlFor="hero-expiry" className="text-xs text-text-muted">
              Expires
            </label>
            <select
              id="hero-expiry"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
              className="cursor-pointer bg-transparent text-right text-sm text-foreground outline-none"
            >
              {EXPIRATION_OPTIONS.map((o) => (
                <option key={o.id} value={o.id} className="bg-surface-raised">
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-border pt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-text-muted">Recipient receives</span>
              <span className="font-mono text-sm font-semibold">
                {receives === "—" ? "—" : `${receives} ${symbol}`}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={go}
            className="mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-accent text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-strong"
          >
            Review transfer
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <p className="text-center text-[10px] text-text-muted">
            Continues on the create page, where you connect a wallet and sign.
          </p>
        </div>
      </div>
    </div>
  );
}
