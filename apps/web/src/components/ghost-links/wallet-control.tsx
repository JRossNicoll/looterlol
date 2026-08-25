'use client'

import { cn } from '@/lib/utils'
import { truncateAddress } from '@/lib/ghost-links/formatting'
import type { WalletControlProps } from '@/lib/ghost-links/types'
import { AlertTriangle, Loader2, LogOut, Wallet } from 'lucide-react'

/**
 * Visual wallet control. All behavior is delegated to the integrating
 * application through onConnect / onDisconnect callbacks.
 */
export function WalletControl({
  status,
  address,
  balanceLabel,
  onConnect,
  onDisconnect,
}: WalletControlProps) {
  if (status === 'connected' && address) {
    return (
      <div className="flex items-center gap-2">
        {balanceLabel ? (
          <span className="hidden font-mono text-xs text-text-secondary sm:inline">
            {balanceLabel}
          </span>
        ) : null}
        <div className="flex items-center overflow-hidden rounded-md border border-border bg-surface-raised">
          <span className="flex h-8 items-center gap-2 px-2.5">
            <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
            <span className="font-mono text-xs text-foreground">{truncateAddress(address)}</span>
          </span>
          <button
            type="button"
            onClick={onDisconnect}
            className="flex h-8 items-center border-l border-border px-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Disconnect wallet</span>
          </button>
        </div>
      </div>
    )
  }

  if (status === 'connecting') {
    return (
      <button
        type="button"
        disabled
        className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-surface-raised px-3 text-xs text-text-secondary"
      >
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Connecting…
      </button>
    )
  }

  if (status === 'wrong-network') {
    return (
      <button
        type="button"
        onClick={onConnect}
        className="inline-flex h-8 items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 text-xs font-medium text-warning transition-colors hover:bg-warning/15"
      >
        <AlertTriangle className="size-3.5" aria-hidden="true" />
        Wrong network
      </button>
    )
  }

  if (status === 'unsupported') {
    return (
      <span className="inline-flex h-8 cursor-not-allowed items-center gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 text-xs font-medium text-danger">
        <AlertTriangle className="size-3.5" aria-hidden="true" />
        Unsupported wallet
      </span>
    )
  }

  // disconnected (also used after a rejected connection attempt)
  return (
    <button
      type="button"
      onClick={onConnect}
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-md bg-accent px-3 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-strong',
      )}
    >
      <Wallet className="size-3.5" aria-hidden="true" />
      Connect wallet
    </button>
  )
}
