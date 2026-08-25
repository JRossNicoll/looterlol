'use client'

/**
 * Design preview gallery. Renders every major Ghost Links visual state
 * side by side using isolated demo data and inert no-op handlers.
 * Nothing here is interactive in a meaningful way — it exists purely to
 * review the design system.
 */

import { AmountInput } from '@/components/ghost-links/amount-input'
import { ClaimPanel } from '@/components/ghost-links/claim-panel'
import { CreateSuccessPanel } from '@/components/ghost-links/create-success-panel'
import { DashboardView } from '@/components/ghost-links/dashboard-view'
import { ExpirySelector } from '@/components/ghost-links/expiry-selector'
import { InlineAlert } from '@/components/ghost-links/inline-alert'
import { PrimaryActionButton } from '@/components/ghost-links/primary-action-button'
import { PrivateNoteField } from '@/components/ghost-links/private-note-field'
import { StepIndicator } from '@/components/ghost-links/step-indicator'
import { TokenSelector } from '@/components/ghost-links/token-selector'
import { TransactionProgress } from '@/components/ghost-links/transaction-progress'
import { TransactionSummary } from '@/components/ghost-links/transaction-summary'
import {
  DEMO_CLAIMS,
  DEMO_INCOMING_CLAIM,
  DEMO_MASKED_LINK,
  DEMO_PRIVATE_NOTE,
  DEMO_SUMMARY,
  DEMO_TOKENS,
  DEMO_TX_SIGNATURE,
  DEMO_WALLET_ADDRESS,
} from '@/lib/ghost-links/demo-data'
import type { ReactNode } from 'react'

const noop = () => {}

function PreviewSection({
  id,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  id: string
  title: string
  description?: string
  children: ReactNode
  maxWidth?: string
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20">
      <div className="mb-4 flex flex-col gap-1">
        <h2 id={`${id}-heading`} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        {description ? <p className="text-xs text-text-muted">{description}</p> : null}
      </div>
      <div className={maxWidth}>{children}</div>
    </section>
  )
}

const SECTIONS = [
  { id: 'create-form', label: 'Create form' },
  { id: 'create-processing', label: 'Create processing' },
  { id: 'create-success', label: 'Create success' },
  { id: 'claim-valid', label: 'Valid claim' },
  { id: 'claim-expired', label: 'Expired claim' },
  { id: 'claim-success', label: 'Successful claim' },
  { id: 'dashboard-populated', label: 'Dashboard populated' },
  { id: 'dashboard-empty', label: 'Dashboard empty' },
  { id: 'refund-dialog', label: 'Refund dialog' },
]

export function PreviewGallery() {
  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
      <nav aria-label="Preview sections" className="lg:w-52 lg:shrink-0">
        <div className="lg:sticky lg:top-20">
          <p className="mb-2 hidden text-[10px] font-medium uppercase tracking-wider text-text-muted lg:block">
            States
          </p>
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:pb-0">
            {SECTIONS.map((s) => (
              <li key={s.id} className="shrink-0">
                <a
                  href={`#${s.id}`}
                  className="flex h-8 items-center whitespace-nowrap rounded-md px-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-12">
        <PreviewSection
          id="create-form"
          title="Create form"
          description="Configure step with wallet connected and a valid amount entered."
        >
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
            <StepIndicator steps={['Configure', 'Review', 'Share']} current={0} />
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">Asset</span>
              <TokenSelector tokens={DEMO_TOKENS} selectedMint={DEMO_TOKENS[0]!.mint} onSelectToken={noop} />
            </div>
            <AmountInput
              value="2.5"
              onChange={noop}
              symbol="SOL"
              balanceFormatted="12.48"
              onMax={noop}
            />
            <ExpirySelector value="24h" onChangeExpiry={noop} />
            <PrivateNoteField value={DEMO_PRIVATE_NOTE} onChange={noop} />
            <PrimaryActionButton state="review-transfer" onClick={noop} />
          </div>
        </PreviewSection>

        <PreviewSection
          id="create-processing"
          title="Create processing"
          description="Review step mid-transaction: summary, progress timeline, and busy action button."
        >
          <div className="flex flex-col gap-4">
            <TransactionSummary data={DEMO_SUMMARY} />
            <TransactionProgress stage="confirming" />
            <PrimaryActionButton state="confirming" />
          </div>
        </PreviewSection>

        <PreviewSection
          id="create-success"
          title="Create success"
          description="Share step after confirmation, with the masked claim link and QR code."
        >
          <CreateSuccessPanel
            amountFormatted="2.5"
            symbol="SOL"
            expiresAtLabel={DEMO_SUMMARY.expiresAtLabel}
            transactionSignature={DEMO_TX_SIGNATURE}
            explorerHref={`https://explorer.solana.com/tx/${DEMO_TX_SIGNATURE}?cluster=devnet`}
            qrValue={DEMO_MASKED_LINK}
            claimLink={{
              maskedLink: DEMO_MASKED_LINK,
              isRevealed: false,
              isCopied: false,
              onReveal: noop,
              onHide: noop,
              onCopy: noop,
            }}
            onExportRecovery={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="claim-valid"
          title="Valid claim"
          description="Recipient view with a connected wallet destination and private note."
        >
          <ClaimPanel
            state="valid"
            claim={DEMO_INCOMING_CLAIM}
            privateNote={DEMO_PRIVATE_NOTE}
            walletStatus="connected"
            walletAddress={DEMO_WALLET_ADDRESS}
            destinationMode="connected"
            manualAddress=""
            stage="idle"
            onConnectWallet={noop}
            onChangeDestinationMode={noop}
            onChangeManualAddress={noop}
            onClaim={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="claim-expired"
          title="Expired claim"
          description="Terminal state after the claim window has closed."
        >
          <ClaimPanel
            state="expired"
            claim={{
              ...DEMO_INCOMING_CLAIM,
              status: 'expired',
              expiresAt: new Date(Date.now() - 8 * 3_600_000).toISOString(),
            }}
            walletStatus="disconnected"
            destinationMode="connected"
            manualAddress=""
            stage="idle"
            onConnectWallet={noop}
            onChangeDestinationMode={noop}
            onChangeManualAddress={noop}
            onClaim={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="claim-success"
          title="Successful claim"
          description="Confirmation state after the funds landed in the destination wallet."
        >
          <ClaimPanel
            state="valid"
            claim={{ ...DEMO_INCOMING_CLAIM, transactionSignature: DEMO_TX_SIGNATURE }}
            walletStatus="connected"
            walletAddress={DEMO_WALLET_ADDRESS}
            destinationMode="connected"
            manualAddress=""
            stage="confirmed"
            explorerHref={`https://explorer.solana.com/tx/${DEMO_TX_SIGNATURE}?cluster=devnet`}
            onConnectWallet={noop}
            onChangeDestinationMode={noop}
            onChangeManualAddress={noop}
            onClaim={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="dashboard-populated"
          title="Dashboard populated"
          description="Active tab with demo claims and full card actions."
          maxWidth="max-w-4xl"
        >
          <DashboardView
            walletStatus="connected"
            walletAddress={DEMO_WALLET_ADDRESS}
            claims={DEMO_CLAIMS}
            tab="active"
            onChangeTab={noop}
            onConnectWallet={noop}
            onView={noop}
            onCopyLink={noop}
            onRefund={noop}
            onExportRecovery={noop}
            refundTarget={null}
            refundStage="idle"
            onConfirmRefund={noop}
            onCloseRefund={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="dashboard-empty"
          title="Dashboard empty"
          description="Refunded tab with no matching claims."
          maxWidth="max-w-4xl"
        >
          <DashboardView
            walletStatus="connected"
            walletAddress={DEMO_WALLET_ADDRESS}
            claims={[]}
            tab="refunded"
            onChangeTab={noop}
            onConnectWallet={noop}
            onView={noop}
            onCopyLink={noop}
            onRefund={noop}
            onExportRecovery={noop}
            refundTarget={null}
            refundStage="idle"
            onConfirmRefund={noop}
            onCloseRefund={noop}
          />
        </PreviewSection>

        <PreviewSection
          id="refund-dialog"
          title="Refund dialog"
          description="The refund confirmation content, rendered inline instead of as a modal."
        >
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface-raised p-4">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-sm font-semibold">Refund this link?</h3>
              <p className="text-xs text-text-muted">
                The escrowed funds return to your wallet and the link becomes permanently unusable.
              </p>
            </div>
            <dl className="flex flex-col rounded-md border border-border bg-surface px-3 py-1.5">
              <div className="flex items-center justify-between gap-4 py-1.5 text-xs">
                <dt className="text-text-muted">You reclaim</dt>
                <dd className="font-mono font-medium text-foreground">10 SOL</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border py-1.5 text-xs">
                <dt className="text-text-muted">Claim address</dt>
                <dd className="font-mono text-text-secondary">CLmA…4444</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border py-1.5 text-xs">
                <dt className="text-text-muted">Refund to</dt>
                <dd className="font-mono text-text-secondary">7JxK…Qp4</dd>
              </div>
            </dl>
            <InlineAlert tone="warning" title="This cannot be undone">
              After refunding, the shared link stops working immediately.
            </InlineAlert>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-md bg-warning px-3 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
              >
                Refund funds
              </button>
            </div>
          </div>
        </PreviewSection>
      </div>
    </div>
  )
}
