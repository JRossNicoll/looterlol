import { cn } from '@/lib/utils'
import { truncateAddress } from '@/lib/ghost-links/formatting'
import { CopyButton } from './copy-button'
import { ExternalLink } from 'lucide-react'

type AddressDisplayProps = {
  address: string
  /** Number of characters shown on each side when truncated. */
  chars?: number
  copyable?: boolean
  className?: string
}

export function AddressDisplay({ address, chars = 4, copyable = false, className }: AddressDisplayProps) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <span className="truncate font-mono text-xs text-foreground" title={address}>
        {truncateAddress(address, chars)}
      </span>
      {copyable ? <CopyButton value={address} label="Copy" /> : null}
    </span>
  )
}

type ExplorerLinkProps = {
  /** Fully-formed explorer URL provided by the integrating application. */
  href?: string
  label?: string
  className?: string
}

/**
 * Visual explorer action. The real application supplies the explorer URL;
 * without one, the control renders as a disabled placeholder.
 */
export function ExplorerLink({ href, label = 'View on explorer', className }: ExplorerLinkProps) {
  const base =
    'inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs transition-colors'
  if (!href) {
    return (
      <span className={cn(base, 'cursor-not-allowed text-text-muted opacity-70', className)}>
        {label}
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </span>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(base, 'text-text-secondary hover:bg-surface-hover hover:text-foreground', className)}
    >
      {label}
      <ExternalLink className="size-3.5" aria-hidden="true" />
    </a>
  )
}
