import { cn } from '@/lib/utils'
import type { ClaimStatus } from '@/lib/ghost-links/types'

const statusConfig: Record<ClaimStatus, { label: string; className: string; dot: string }> = {
  active: {
    label: 'Active',
    className: 'text-success border-success/30 bg-success/10',
    dot: 'bg-success',
  },
  claimed: {
    label: 'Claimed',
    className: 'text-info border-info/30 bg-info/10',
    dot: 'bg-info',
  },
  expired: {
    label: 'Expired',
    className: 'text-warning border-warning/30 bg-warning/10',
    dot: 'bg-warning',
  },
  refundable: {
    label: 'Refundable',
    className: 'text-warning border-warning/30 bg-warning/10',
    dot: 'bg-warning',
  },
  refunded: {
    label: 'Refunded',
    className: 'text-text-secondary border-border bg-surface-raised',
    dot: 'bg-text-muted',
  },
  invalid: {
    label: 'Invalid',
    className: 'text-danger border-danger/30 bg-danger/10',
    dot: 'bg-danger',
  },
}

type StatusBadgeProps = {
  status: ClaimStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = statusConfig[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        config.className,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', config.dot)} aria-hidden="true" />
      {config.label}
    </span>
  )
}
