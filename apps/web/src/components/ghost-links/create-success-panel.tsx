'use client'

import { cn } from '@/lib/utils'
import { truncateSignature } from '@/lib/ghost-links/formatting'
import type { ClaimLinkDisplayProps } from '@/lib/ghost-links/types'
import { Check, Download, QrCode } from 'lucide-react'
import { ExplorerLink } from './address-display'
import { ClaimLinkDisplay } from './claim-link-display'
import { InlineAlert } from './inline-alert'
import { QRCodePanel } from './qr-code-panel'
import { SummaryRow } from './transaction-summary'

export type CreateSuccessPanelProps = {
  amountFormatted: string
  symbol: string
  expiresAtLabel: string
  transactionSignature: string
  /** Fully-formed explorer URL supplied by the integrating application. */
  explorerHref?: string
  /** Value encoded in the QR code — the integrating app decides what is safe. */
  qrValue: string
  /** Optional PNG data URL for downloading the QR as a claim card. */
  qrDownloadHref?: string
  claimLink: ClaimLinkDisplayProps
  onExportRecovery: () => void
  className?: string
}

/**
 * Success state shown after a Ghost Link is created and confirmed on-chain.
 * All values and actions arrive through typed props — nothing is generated,
 * stored, or fetched here.
 */
export function CreateSuccessPanel({
  amountFormatted,
  symbol,
  expiresAtLabel,
  transactionSignature,
  explorerHref,
  qrValue,
  qrDownloadHref,
  claimLink,
  onExportRecovery,
  className,
}: CreateSuccessPanelProps) {
  return (
    <section
      aria-label="Looter Link created"
      className={cn('flex flex-col gap-5 rounded-lg border border-border bg-surface p-5', className)}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-11 items-center justify-center rounded-full border border-success/40 bg-success/10">
          <Check className="size-5 text-success" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">Looter Link created</h2>
        <p className="text-sm text-text-secondary">
          <span className="font-mono font-semibold text-foreground">{amountFormatted}</span>{' '}
          {symbol} is escrowed and ready to claim.
        </p>
      </div>

      <dl className="flex flex-col rounded-md border border-border bg-surface-raised px-3 py-1.5">
        <SummaryRow label="Amount" value={`${amountFormatted} ${symbol}`} emphasized mono />
        <SummaryRow label="Expiry" value={expiresAtLabel} />
        <div className="flex items-center justify-between gap-4 py-1.5">
          <dt className="shrink-0 text-xs text-text-muted">Transaction</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-xs text-text-secondary" title={transactionSignature}>
              {truncateSignature(transactionSignature)}
            </span>
            <ExplorerLink href={explorerHref} label="Explorer" />
          </dd>
        </div>
      </dl>

      <ClaimLinkDisplay {...claimLink} />

      <div className="flex flex-col items-center gap-4 border-t border-border pt-4 sm:flex-row sm:items-start sm:justify-between">
        <QRCodePanel value={qrValue} />
        <div className="flex w-full flex-col gap-3 sm:max-w-[15rem]">
          {qrDownloadHref ? (
            <a
              href={qrDownloadHref}
              download="looter-link-qr.png"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-surface-raised px-4 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <QrCode className="size-4" aria-hidden="true" />
              Download QR card
            </a>
          ) : null}
          <button
            type="button"
            onClick={onExportRecovery}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-surface-raised px-4 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <Download className="size-4" aria-hidden="true" />
            Export recovery file
          </button>
          <p className="text-[11px] leading-relaxed text-text-muted">
            The recovery file lets you restore this link if you clear your browser data. Store it
            somewhere private.
          </p>
        </div>
      </div>

      <InlineAlert tone="security" title="Anyone with the full link can claim these funds">
        Treat the claim link like cash. Share it only through a private channel, and never post it
        publicly.
      </InlineAlert>
    </section>
  )
}
