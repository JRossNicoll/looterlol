'use client'

import { cn } from '@/lib/utils'
import {
  formatCountdown,
  formatDate,
  truncateAddress,
  truncateSignature,
} from '@/lib/ghost-links/formatting'
import type { GhostClaimDisplay } from '@/lib/ghost-links/types'
import { Download, ExternalLink, Eye, Link2, RotateCcw } from 'lucide-react'
import { CopyButton } from './copy-button'
import { StatusBadge } from './status-badge'

export type ClaimCardProps = {
  claim: GhostClaimDisplay
  /** Explorer URL for the funding/claim transaction, when available. */
  explorerHref?: string
  onView: (claim: GhostClaimDisplay) => void
  onCopyLink: (claim: GhostClaimDisplay) => void
  onRefund?: (claim: GhostClaimDisplay) => void
  onExportRecovery?: (claim: GhostClaimDisplay) => void
  className?: string
}

function CardField({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[10px] uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className={cn('truncate text-xs text-text-secondary', mono && 'font-mono')}>{value}</dd>
    </div>
  )
}

/**
 * Dashboard claim card. Purely presentational — every value and action
 * arrives through typed props.
 */
export function ClaimCard({
  claim,
  explorerHref,
  onView,
  onCopyLink,
  onRefund,
  onExportRecovery,
  className,
}: ClaimCardProps) {
  const isActive = claim.status === 'active'
  const isRefundable = claim.status === 'refundable'

  return (
    <article
      aria-label={`Looter Link for ${claim.amountFormatted} ${claim.symbol}`}
      className={cn(
        'flex flex-col gap-4 surface-raise rounded-lg border border-border bg-surface transition-colors hover:border-border-strong p-4 transition-colors hover:border-border-strong',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-mono text-lg font-semibold tracking-tight">
          {claim.amountFormatted}{' '}
          <span className="text-sm font-medium text-text-secondary">{claim.symbol}</span>
        </p>
        <StatusBadge status={claim.status} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <CardField label="Created" value={formatDate(claim.createdAt)} />
        <CardField
          label={isActive ? 'Expires in' : 'Expiry'}
          value={
            isActive ? (
              <span className="font-mono text-warning">{formatCountdown(claim.expiresAt)}</span>
            ) : (
              formatDate(claim.expiresAt)
            )
          }
        />
        <CardField
          label="Recovery"
          value={
            claim.recoveryAvailable ? (
              <span className="text-success">In this browser</span>
            ) : (
              <span className="text-text-muted">Not available</span>
            )
          }
        />
        <CardField label="Claim address" value={truncateAddress(claim.claimAddress)} mono />
        <CardField
          label="Transaction"
          value={
            claim.transactionSignature ? (
              explorerHref ? (
                <a
                  href={explorerHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-text-secondary transition-colors hover:text-accent"
                >
                  {truncateSignature(claim.transactionSignature)}
                  <ExternalLink className="size-3" aria-hidden="true" />
                  <span className="sr-only">View transaction on explorer</span>
                </a>
              ) : (
                truncateSignature(claim.transactionSignature)
              )
            ) : (
              '—'
            )
          }
          mono
        />
      </dl>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => onView(claim)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <Eye className="size-3.5" aria-hidden="true" />
          View
        </button>

        {isActive ? (
          <CopyButton onCopy={() => onCopyLink(claim)} label="Copy Link" />
        ) : null}

        {isRefundable && onRefund ? (
          <button
            type="button"
            onClick={() => onRefund(claim)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 text-xs font-medium text-warning transition-colors hover:bg-warning/20"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Refund
          </button>
        ) : null}

        {claim.recoveryAvailable && onExportRecovery ? (
          <button
            type="button"
            onClick={() => onExportRecovery(claim)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export Recovery
          </button>
        ) : null}

        {!isActive && !isRefundable && !claim.recoveryAvailable ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] text-text-muted">
            <Link2 className="size-3" aria-hidden="true" />
            One-time link — no further actions
          </span>
        ) : null}
      </div>
    </article>
  )
}
