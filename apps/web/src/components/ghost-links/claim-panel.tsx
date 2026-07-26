'use client'

import { cn } from '@/lib/utils'
import {
  formatCountdown,
  formatDateTime,
  truncateAddress,
  truncateSignature,
} from '@/lib/ghost-links/formatting'
import type {
  ClaimPageState,
  GhostClaimDisplay,
  Network,
  TransactionStage,
  WalletStatus,
} from '@/lib/ghost-links/types'
import {
  Check,
  CircleAlert,
  Clock,
  Link2Off,
  Loader2,
  MessageSquare,
  RotateCcw,
  Timer,
  Wallet,
} from 'lucide-react'
import { useId } from 'react'
import { ExplorerLink } from './address-display'
import { GhostLinksLogo } from './ghost-links-logo'
import { InlineAlert } from './inline-alert'
import { NetworkBadge } from './network-badge'
import { PrimaryActionButton, type PrimaryActionState } from './primary-action-button'
import { SummaryRow } from './transaction-summary'
import { TransactionProgress } from './transaction-progress'

export type ClaimDestinationMode = 'connected' | 'manual'

export type ClaimPanelProps = {
  state: ClaimPageState
  claim: GhostClaimDisplay
  privateNote?: string
  network?: Network
  walletStatus: WalletStatus
  walletAddress?: string
  destinationMode: ClaimDestinationMode
  manualAddress: string
  manualAddressError?: string
  stage: TransactionStage
  networkFeeLabel?: string
  /** Normalized, specific error message shown when stage is "failed". */
  claimErrorMessage?: string
  /** Explorer URL for the successful claim transaction. */
  explorerHref?: string
  onConnectWallet: () => void
  onChangeDestinationMode: (mode: ClaimDestinationMode) => void
  onChangeManualAddress: (value: string) => void
  onClaim: () => void
  className?: string
}

function TerminalState({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: typeof Clock
  tone: 'warning' | 'danger' | 'info' | 'muted' | 'success'
  title: string
  children: React.ReactNode
}) {
  const toneClasses: Record<typeof tone, string> = {
    warning: 'border-warning/40 bg-warning/10 text-warning',
    danger: 'border-danger/40 bg-danger/10 text-danger',
    info: 'border-info/40 bg-info/10 text-info',
    muted: 'border-border bg-surface-raised text-text-secondary',
    success: 'border-success/40 bg-success/10 text-success',
  }
  return (
    <div className="flex flex-col items-center gap-3 px-2 py-6 text-center">
      <span className={cn('flex size-11 items-center justify-center rounded-full border', toneClasses[tone])}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <div className="max-w-xs text-xs leading-relaxed text-text-secondary">{children}</div>
    </div>
  )
}

/**
 * Focused, Tornado-inspired claim panel. Every value and action arrives
 * through typed props — no bearer seed, RPC, or wallet logic exists here.
 */
export function ClaimPanel({
  state,
  claim,
  privateNote,
  network = 'devnet',
  walletStatus,
  walletAddress,
  destinationMode,
  manualAddress,
  manualAddressError,
  stage,
  networkFeeLabel = '~0.000005 SOL',
  claimErrorMessage,
  explorerHref,
  onConnectWallet,
  onChangeDestinationMode,
  onChangeManualAddress,
  onClaim,
  className,
}: ClaimPanelProps) {
  const manualInputId = useId()
  const manualErrorId = useId()

  const isSuccess = stage === 'confirmed'
  const isBusy =
    stage === 'preparing' || stage === 'awaiting-signature' || stage === 'submitted' || stage === 'confirming'

  const destinationAddress =
    destinationMode === 'connected' ? walletAddress : manualAddress || undefined

  const claimButtonState: PrimaryActionState =
    stage === 'preparing'
      ? 'preparing'
      : stage === 'awaiting-signature'
        ? 'awaiting-signature'
        : stage === 'submitted'
          ? 'submitted'
          : stage === 'confirming'
            ? 'confirming'
            : stage === 'confirmed'
              ? 'confirmed'
              : stage === 'failed'
                ? 'failed'
                : destinationMode === 'connected' && walletStatus !== 'connected'
                  ? 'connect-wallet'
                  : destinationMode === 'manual' && (!manualAddress || manualAddressError)
                    ? 'enter-amount'
                    : 'review-transfer'

  const claimButtonLabelOverride =
    claimButtonState === 'review-transfer' || claimButtonState === 'enter-amount'

  return (
    <section
      aria-label="Claim a Looter Link"
      className={cn('overflow-hidden rounded-lg border border-border bg-surface', className)}
    >
      {/* Panel header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <GhostLinksLogo size={16} />
          <span className="text-xs font-medium">You received a Looter Link</span>
        </div>
        <NetworkBadge network={network} />
      </div>

      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {state === 'loading' ? (
          <div className="flex flex-col items-center gap-3 py-10" role="status" aria-live="polite">
            <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
            <p className="text-xs text-text-muted">Checking the claim on-chain…</p>
          </div>
        ) : null}

        {state === 'missing-fragment' ? (
          <TerminalState icon={Link2Off} tone="warning" title="Private link portion missing">
            <p>
              This link is incomplete. The private portion after the{' '}
              <span className="font-mono text-foreground">#</span> is required to claim, and it
              never reaches any server. Ask the sender to re-share the full link through a private
              channel.
            </p>
          </TerminalState>
        ) : null}

        {state === 'invalid' ? (
          <TerminalState icon={CircleAlert} tone="danger" title="This link is not valid">
            <p>
              No claim matches this link. It may have been mistyped or corrupted in transit. Ask
              the sender to verify the link.
            </p>
          </TerminalState>
        ) : null}

        {state === 'already-claimed' ? (
          <TerminalState icon={Check} tone="info" title="Already claimed">
            <p>
              This Looter Link was a one-time transfer of{' '}
              <span className="font-mono font-medium text-foreground">
                {claim.amountFormatted} {claim.symbol}
              </span>{' '}
              and it has already been claimed. Each link can only be used once.
            </p>
          </TerminalState>
        ) : null}

        {state === 'expired' ? (
          <TerminalState icon={Timer} tone="warning" title="This link has expired">
            <p>
              The claim window for{' '}
              <span className="font-mono font-medium text-foreground">
                {claim.amountFormatted} {claim.symbol}
              </span>{' '}
              ended {formatDateTime(claim.expiresAt)}. The funds are now refundable to the
              original sender.
            </p>
          </TerminalState>
        ) : null}

        {state === 'refunded' ? (
          <TerminalState icon={RotateCcw} tone="muted" title="Funds were refunded">
            <p>
              The sender reclaimed{' '}
              <span className="font-mono font-medium text-foreground">
                {claim.amountFormatted} {claim.symbol}
              </span>{' '}
              after the link expired. Nothing is left to claim.
            </p>
          </TerminalState>
        ) : null}

        {state === 'valid' && isSuccess ? (
          <>
            <TerminalState icon={Check} tone="success" title="Claim confirmed">
              <p>
                <span className="font-mono font-medium text-foreground">
                  {claim.amountFormatted} {claim.symbol}
                </span>{' '}
                was sent to{' '}
                <span className="font-mono text-foreground">
                  {destinationAddress ? truncateAddress(destinationAddress) : 'your wallet'}
                </span>
                . The transfer is final and this link can no longer be used.
              </p>
            </TerminalState>
            <div className="flex items-center justify-center gap-3">
              {claim.transactionSignature ? (
                <span className="font-mono text-[11px] text-text-muted">
                  {truncateSignature(claim.transactionSignature)}
                </span>
              ) : null}
              <ExplorerLink href={explorerHref} />
            </div>
          </>
        ) : null}

        {state === 'valid' && !isSuccess ? (
          <>
            {/* Amount */}
            <div className="flex flex-col items-center gap-1 border-b border-border pb-4 text-center">
              <p className="font-mono text-3xl font-semibold tracking-tight">
                {claim.amountFormatted}{' '}
                <span className="text-lg font-medium text-text-secondary">{claim.symbol}</span>
              </p>
              <p className="flex items-center gap-1.5 text-xs text-text-muted">
                <Clock className="size-3.5" aria-hidden="true" />
                Expires in{' '}
                <span className="font-mono text-warning">{formatCountdown(claim.expiresAt)}</span>
              </p>
            </div>

            {/* Private note */}
            {privateNote ? (
              <div className="flex gap-2.5 rounded-md border border-border bg-surface-raised p-3">
                <MessageSquare className="mt-0.5 size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] uppercase tracking-wider text-text-muted">
                    Private note from the sender
                  </span>
                  <p className="text-xs leading-relaxed text-text-secondary">{privateNote}</p>
                </div>
              </div>
            ) : null}

            {/* Destination */}
            <fieldset className="flex flex-col gap-2" disabled={isBusy}>
              <legend className="mb-1.5 text-xs font-medium text-text-secondary">
                Receive to
              </legend>
              <div role="radiogroup" aria-label="Destination" className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={destinationMode === 'connected'}
                  onClick={() => onChangeDestinationMode('connected')}
                  className={cn(
                    'h-9 rounded-md border text-xs transition-colors',
                    destinationMode === 'connected'
                      ? 'border-accent/60 bg-accent-muted font-medium text-accent'
                      : 'border-border bg-surface-raised text-text-secondary hover:border-border-strong hover:text-foreground',
                  )}
                >
                  Connected wallet
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={destinationMode === 'manual'}
                  onClick={() => onChangeDestinationMode('manual')}
                  className={cn(
                    'h-9 rounded-md border text-xs transition-colors',
                    destinationMode === 'manual'
                      ? 'border-accent/60 bg-accent-muted font-medium text-accent'
                      : 'border-border bg-surface-raised text-text-secondary hover:border-border-strong hover:text-foreground',
                  )}
                >
                  Enter an address
                </button>
              </div>

              {destinationMode === 'connected' ? (
                walletStatus === 'connected' && walletAddress ? (
                  <div className="flex items-center gap-2.5 rounded-md border border-border bg-surface-raised px-3 py-2.5">
                    <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                    <span className="min-w-0 truncate font-mono text-xs text-foreground">
                      {walletAddress}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-md border border-dashed border-border bg-surface-raised px-3 py-2.5">
                    <Wallet className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                    <span className="text-xs text-text-muted">
                      {walletStatus === 'connecting'
                        ? 'Connecting wallet…'
                        : 'No wallet connected — connect below or enter an address.'}
                    </span>
                  </div>
                )
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={manualInputId} className="sr-only">
                    Destination address
                  </label>
                  <input
                    id={manualInputId}
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={manualAddress}
                    onChange={(e) => onChangeManualAddress(e.target.value)}
                    placeholder="Solana address that will receive the funds"
                    aria-invalid={Boolean(manualAddressError)}
                    aria-describedby={manualAddressError ? manualErrorId : undefined}
                    className={cn(
                      'h-10 w-full rounded-md border bg-surface-raised px-3 font-mono text-xs text-foreground outline-none transition-colors placeholder:font-sans placeholder:text-text-muted focus:border-accent/60',
                      manualAddressError ? 'border-danger/60' : 'border-border',
                    )}
                  />
                  {manualAddressError ? (
                    <p id={manualErrorId} role="alert" className="text-xs text-danger">
                      {manualAddressError}
                    </p>
                  ) : null}
                </div>
              )}
            </fieldset>

            {/* Transaction summary */}
            <dl className="flex flex-col rounded-md border border-border bg-surface-raised px-3 py-1.5">
              <SummaryRow
                label="You receive"
                value={`${claim.amountFormatted} ${claim.symbol}`}
                emphasized
                mono
              />
              <SummaryRow label="Network fee" value={networkFeeLabel} mono />
              <SummaryRow
                label="Destination"
                value={destinationAddress ? truncateAddress(destinationAddress) : '—'}
                mono
              />
              <SummaryRow label="From" value={truncateAddress(claim.creatorAddress)} mono />
            </dl>

            <TransactionProgress
              stage={stage}
              errorMessage={
                stage === 'failed'
                  ? (claimErrorMessage ??
                    'The claim could not be confirmed. The funds remain escrowed — you can try again.')
                  : undefined
              }
            />

            <PrimaryActionButton
              state={claimButtonState}
              onClick={
                claimButtonState === 'connect-wallet'
                  ? onConnectWallet
                  : claimButtonState === 'review-transfer' || claimButtonState === 'failed'
                    ? onClaim
                    : undefined
              }
              className={claimButtonLabelOverride ? undefined : undefined}
            />
            {claimButtonState === 'review-transfer' ? (
              <p className="-mt-2 text-center text-[11px] text-text-muted">
                Claiming binds the funds to the destination above. This cannot be undone.
              </p>
            ) : null}
            {claimButtonState === 'enter-amount' ? (
              <p className="-mt-2 text-center text-[11px] text-text-muted">
                Enter a valid destination address to claim.
              </p>
            ) : null}
          </>
        ) : null}

        {state === 'wrong-network' ? (
          <InlineAlert tone="warning" title="Wrong network">
            This claim lives on {network}. Switch your wallet to the correct network to continue.
          </InlineAlert>
        ) : null}

        {state === 'rpc-unavailable' ? (
          <InlineAlert tone="warning" title="Network unavailable">
            The Solana RPC endpoint is not responding. Your link is still valid — try again in a
            moment.
          </InlineAlert>
        ) : null}
      </div>
    </section>
  )
}
