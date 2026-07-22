import { cn } from '@/lib/utils'
import type { Network } from '@/lib/ghost-links/types'

const networkConfig: Record<Network, { label: string; className: string; dot: string }> = {
  localnet: {
    label: 'Localnet',
    className: 'border-dashed border-border-strong text-text-secondary bg-transparent',
    dot: 'bg-text-muted',
  },
  devnet: {
    label: 'Devnet',
    className: 'border-warning/40 text-warning bg-warning/10',
    dot: 'bg-warning',
  },
  mainnet: {
    label: 'Mainnet',
    className: 'border-success/30 text-success bg-success/10',
    dot: 'bg-success',
  },
}

type NetworkBadgeProps = {
  network: Network
  className?: string
}

export function NetworkBadge({ network, className }: NetworkBadgeProps) {
  const config = networkConfig[network]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] uppercase tracking-wider',
        config.className,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', config.dot)} aria-hidden="true" />
      {config.label}
    </span>
  )
}
