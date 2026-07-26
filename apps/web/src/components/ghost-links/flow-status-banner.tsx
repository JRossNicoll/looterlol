"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlert, WifiOff } from "lucide-react";
import { api } from "@/lib/client-api";
import { displayNetwork } from "@/lib/ghost-links/app-config";

/**
 * Persistent status strip for the primary flows (create / claim / dashboard /
 * inbox). Renders two independent, honest signals:
 *
 *  1. A DEVNET BETA notice whenever the app is configured for devnet — the
 *     public beta. It is intentionally hidden on localnet so local development
 *     and automated screenshots stay clean unless a test explicitly configures
 *     devnet (NEXT_PUBLIC_SOLANA_NETWORK=devnet).
 *  2. A network-unavailable notice when the server could not reach its Solana
 *     RPC (config failed to load, or reported `rpcHealthy: false`).
 */
export function FlowStatusBanner() {
  const network = displayNetwork();
  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config, retry: 1 });
  const degraded = configQuery.isError || configQuery.data?.rpcHealthy === false;

  const showDevnet = network === "devnet";
  if (!showDevnet && !degraded) return null;

  return (
    <div className="mb-6 flex flex-col gap-2">
      {showDevnet ? (
        <div
          role="note"
          className="flex items-center gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs"
        >
          <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
          <p className="text-text-secondary">
            <span className="font-semibold uppercase tracking-wider text-warning">Devnet beta</span>
            <span className="mx-1.5 text-text-muted">·</span>
            Test assets only
            <span className="mx-1.5 text-text-muted">·</span>
            Independent audit pending — do not use with real funds
          </p>
        </div>
      ) : null}

      {degraded ? (
        <div
          role="alert"
          aria-live="assertive"
          aria-label="Solana network unavailable"
          className="flex items-start gap-2.5 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs"
        >
          <WifiOff className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium text-danger">Solana network unavailable</p>
            <p className="leading-relaxed text-text-secondary">
              The app can’t reach its Solana network right now. Creating, claiming, and refunds
              are paused until the connection is restored.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
