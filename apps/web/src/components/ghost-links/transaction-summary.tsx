import { cn } from '@/lib/utils'
import { truncateAddress } from '@/lib/ghost-links/formatting'
import type { TransferSummaryData } from '@/lib/ghost-links/types'
import { NetworkBadge } from './network-badge'

type SummaryRowProps = {
  label: string
  value: React.ReactNode
  emphasized?: boolean
  mono?: boolean
}

export function SummaryRow({ label, value, emphasized, mono }: SummaryRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-xs text-text-muted">{label}</dt>
      <dd
        className={cn(
          'min-w-0 truncate text-right text-xs',
          emphasized ? 'font-semibold text-foreground' : 'text-text-secondary',
          mono && 'font-mono',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

type TransactionSummaryProps = {
  data: TransferSummaryData
  className?: string
  title?: string
}

export function TransactionSummary({ data, className, title = 'Transfer summary' }: TransactionSummaryProps) {
  return (
    <section
      aria-label={title}
      className={cn('surface-raise rounded-lg border border-border bg-surface p-4', className)}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-text-muted">{title}</h2>
        <NetworkBadge network={data.network} />
      </div>

      <dl className="flex flex-col">
        <div className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
          <dt className="text-xs text-text-muted">Recipient receives</dt>
          <dd className="text-right">
            <span className="font-mono text-lg font-semibold text-foreground">
              {data.recipientReceives}
            </span>{' '}
            <span className="text-sm text-text-secondary">{data.symbol}</span>
          </dd>
        </div>

        <div className="flex flex-col border-b border-border py-2">
          <SummaryRow label="Protocol fee" value={data.protocolFee} mono />
          <SummaryRow label="Est. network fee" value={data.networkFee} mono />
          <SummaryRow label="Account rent" value={data.accountRent} mono />
        </div>

        <div className="flex flex-col border-b border-border py-2">
          <SummaryRow label="Total wallet debit" value={data.totalDebit} emphasized mono />
        </div>

        <div className="flex flex-col pt-2">
          <SummaryRow label="Expiration" value={data.expiresAtLabel} />
          <SummaryRow label="Refund address" value={truncateAddress(data.refundAddress)} mono />
          <SummaryRow label="Program" value={truncateAddress(data.programAddress)} mono />
        </div>
      </dl>
    </section>
  )
}
