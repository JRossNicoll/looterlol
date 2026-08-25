'use client'

import { cn } from '@/lib/utils'
import { truncateAddress } from '@/lib/ghost-links/formatting'
import type { ClaimStatus, GhostClaimDisplay, TransactionStage, WalletStatus } from '@/lib/ghost-links/types'
import { Check, Ghost, Loader2, RotateCcw, Wallet } from 'lucide-react'
import Link from 'next/link'
import { ClaimCard } from './claim-card'
import { ConfirmDialog } from './confirm-dialog'
import { EmptyState } from './empty-state'
import { SummaryRow } from './transaction-summary'

export type DashboardTab = 'active' | 'claimed' | 'refundable' | 'refunded'

const TABS: { id: DashboardTab; label: string; statuses: ClaimStatus[] }[] = [
  { id: 'active', label: 'Active', statuses: ['active'] },
  { id: 'claimed', label: 'Claimed', statuses: ['claimed'] },
  { id: 'refundable', label: 'Refundable', statuses: ['refundable', 'expired'] },
  { id: 'refunded', label: 'Refunded', statuses: ['refunded'] },
]

const EMPTY_COPY: Record<DashboardTab, { title: string; description: string }> = {
  active: {
    title: 'No active links',
    description:
      'Links you create appear here until they are claimed, expire, or are refunded.',
  },
  claimed: {
    title: 'Nothing claimed yet',
    description: 'Once a recipient claims one of your links, it moves here.',
  },
  refundable: {
    title: 'Nothing to refund',
    description:
      'When a link expires unclaimed, the escrowed funds become refundable to you here.',
  },
  refunded: {
    title: 'No refunds yet',
    description: 'Links whose funds you have reclaimed after expiry appear here.',
  },
}

export type DashboardViewProps = {
  walletStatus: WalletStatus
  walletAddress?: string
  claims: GhostClaimDisplay[]
  tab: DashboardTab
  onChangeTab: (tab: DashboardTab) => void
  /** Explorer URL builder for a claim's transaction signature. */
  getExplorerHref?: (claim: GhostClaimDisplay) => string | undefined
  onConnectWallet: () => void
  onView: (claim: GhostClaimDisplay) => void
  onCopyLink: (claim: GhostClaimDisplay) => void
  onRefund: (claim: GhostClaimDisplay) => void
  onExportRecovery: (claim: GhostClaimDisplay) => void
  /** Refund dialog state — owned by the host. */
  refundTarget: GhostClaimDisplay | null
  refundStage: TransactionStage
  onConfirmRefund: () => void
  onCloseRefund: () => void
  className?: string
}

/**
 * Dashboard for links the connected wallet has created. Purely
 * presentational — filtering, wallet state, and the refund lifecycle are
 * owned by the host through typed props.
 */
export function DashboardView({
  walletStatus,
  walletAddress,
  claims,
  tab,
  onChangeTab,
  getExplorerHref,
  onConnectWallet,
  onView,
  onCopyLink,
  onRefund,
  onExportRecovery,
  refundTarget,
  refundStage,
  onConfirmRefund,
  onCloseRefund,
  className,
}: DashboardViewProps) {
  const activeTab = TABS.find((t) => t.id === tab) ?? TABS[0]!
  const visible = claims.filter((c) => activeTab.statuses.includes(c.status))

  const counts = Object.fromEntries(
    TABS.map((t) => [t.id, claims.filter((c) => t.statuses.includes(c.status)).length]),
  ) as Record<DashboardTab, number>

  const refundBusy =
    refundStage === 'preparing' ||
    refundStage === 'awaiting-signature' ||
    refundStage === 'submitted' ||
    refundStage === 'confirming'

  if (walletStatus !== 'connected') {
    return (
      <EmptyState
        icon={Wallet}
        title="Connect a wallet to see your links"
        description="The dashboard shows Looter Links created by your connected wallet — their status, expiry, and refund options."
        action={
          <button
            type="button"
            onClick={onConnectWallet}
            className="rounded-md bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90"
          >
            {walletStatus === 'connecting' ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Connecting…
              </span>
            ) : (
              'Connect wallet'
            )}
          </button>
        }
        className={className}
      />
    )
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Filter links by status"
        className="flex w-full gap-1 overflow-x-auto surface-raise rounded-lg border border-border bg-surface p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => onChangeTab(t.id)}
            className={cn(
              'flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs transition-colors',
              tab === t.id
                ? 'bg-surface-raised font-medium text-foreground'
                : 'text-text-secondary hover:text-foreground',
            )}
          >
            {t.label}
            <span
              className={cn(
                'rounded-full px-1.5 py-px font-mono text-[10px]',
                tab === t.id ? 'bg-accent-muted text-accent' : 'bg-surface-raised text-text-muted',
              )}
            >
              {counts[t.id]}
            </span>
          </button>
        ))}
      </div>

      {/* Cards */}
      <div role="tabpanel" aria-label={`${activeTab.label} links`}>
        {visible.length === 0 ? (
          <EmptyState
            icon={Ghost}
            title={EMPTY_COPY[tab].title}
            description={EMPTY_COPY[tab].description}
            action={
              tab === 'active' ? (
                <Link
                  href="/create"
                  className="rounded-md bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90"
                >
                  Create a Looter Link
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {visible.map((claim) => (
              <li key={claim.id}>
                <ClaimCard
                  claim={claim}
                  explorerHref={getExplorerHref?.(claim)}
                  onView={onView}
                  onCopyLink={onCopyLink}
                  onRefund={onRefund}
                  onExportRecovery={claim.recoveryAvailable ? onExportRecovery : undefined}
                  className="h-full"
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Refund confirmation dialog */}
      <ConfirmDialog
        open={refundTarget !== null}
        onClose={refundBusy ? () => {} : onCloseRefund}
        title={refundStage === 'confirmed' ? 'Refund complete' : 'Refund this link?'}
        description={
          refundStage === 'confirmed'
            ? undefined
            : 'The escrowed funds return to your wallet and the link becomes permanently unusable.'
        }
        footer={
          refundStage === 'confirmed' ? (
            <button
              type="button"
              onClick={onCloseRefund}
              className="rounded-md bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onCloseRefund}
                disabled={refundBusy}
                className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmRefund}
                disabled={refundBusy}
                className="inline-flex items-center gap-1.5 rounded-md bg-warning px-3 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {refundBusy ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    {refundStage === 'awaiting-signature'
                      ? 'Approve in wallet…'
                      : refundStage === 'confirming' || refundStage === 'submitted'
                        ? 'Confirming…'
                        : 'Preparing…'}
                  </>
                ) : (
                  <>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Refund funds
                  </>
                )}
              </button>
            </>
          )
        }
      >
        {refundTarget ? (
          refundStage === 'confirmed' ? (
            <div className="flex flex-col items-center gap-3 py-2 text-center" role="status">
              <span className="flex size-10 items-center justify-center rounded-full border border-success/40 bg-success/10 text-success">
                <Check className="size-5" aria-hidden="true" />
              </span>
              <p className="text-xs leading-relaxed text-text-secondary">
                <span className="font-mono font-medium text-foreground">
                  {refundTarget.amountFormatted} {refundTarget.symbol}
                </span>{' '}
                was returned to{' '}
                <span className="font-mono text-foreground">
                  {walletAddress ? truncateAddress(walletAddress) : 'your wallet'}
                </span>
                .
              </p>
            </div>
          ) : (
            <dl className="flex flex-col rounded-md border border-border bg-surface px-3 py-1.5">
              <SummaryRow
                label="You reclaim"
                value={`${refundTarget.amountFormatted} ${refundTarget.symbol}`}
                emphasized
                mono
              />
              <SummaryRow
                label="Claim address"
                value={truncateAddress(refundTarget.claimAddress)}
                mono
              />
              <SummaryRow
                label="Refund to"
                value={walletAddress ? truncateAddress(walletAddress) : '—'}
                mono
              />
              <SummaryRow label="Network fee" value="~0.000005 SOL" mono />
            </dl>
          )
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
